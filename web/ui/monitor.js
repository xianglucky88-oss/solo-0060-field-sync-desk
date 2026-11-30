import { createMonitor } from '../core/monitor.js';
import { recordingState } from '../core/coverage.js';
export function monitorPlayer(onUpdate=()=>{}) {
  let context=null, monitor=null, tracks=null, buffers={}, source=null, token=0, rate=0, frames=0;
  const now=()=>context ? context.currentTime : 0;
  function ensureContext() {
    if(!context) context=new (window.AudioContext??window.webkitAudioContext)();
    if(context.state==='suspended') context.resume();
    return context;
  }
  function bufferFor(mode) {
    if(!buffers[mode] && tracks?.[mode]) {
      const buffer=ensureContext().createBuffer(1,tracks[mode].samples.length,rate);
      buffer.copyToChannel(tracks[mode].samples,0);
      buffers[mode]=buffer;
    }
    return buffers[mode]??null;
  }
  function stopSource() {
    token++;
    if(source) {
      source.onended=null;
      try { source.stop(); } catch {}
      source.disconnect(); source=null;
    }
  }
  function startSource() {
    stopSource();
    const buffer=bufferFor(monitor.mode);
    if(!buffer) return;
    const position=monitor.position(now()), remaining=Math.max(0,(monitor.region.end-position)/rate);
    const current=++token;
    source=ensureContext().createBufferSource();
    source.buffer=buffer; source.connect(context.destination);
    source.onended=()=>{
      if(current!==token || !monitor?.playing) return;
      monitor.pause(now()); stopSource(); onUpdate();
    };
    source.start(0,position/rate,remaining);
  }
  const restart=()=>{ if(monitor?.playing) startSource(); };
  return {
    get ready() { return !!monitor; },
    get mode() { return monitor?.mode??'reference'; },
    get playing() { return monitor?.playing??false; },
    setTracks(next) {
      tracks=next??null; buffers={};
      if(!tracks?.reference || !tracks?.aligned) { stopSource(); monitor=null; onUpdate(); return; }
      const keep=monitor && tracks.reference.rate===rate && tracks.reference.samples.length===frames;
      rate=tracks.reference.rate; frames=tracks.reference.samples.length;
      if(!keep) { stopSource(); monitor=createMonitor({ rate,frames }); }
      else if(monitor.mode==='difference' && !tracks.difference) monitor.switchMode('reference',now());
      restart(); onUpdate();
    },
    setRegion(start,end) {
      if(!monitor) return;
      monitor.setRegion(start*rate,end*rate,now());
      restart(); onUpdate();
    },
    play() {
      if(!monitor || monitor.playing || !bufferFor(monitor.mode)) return;
      monitor.play(now()); startSource(); onUpdate();
    },
    pause() {
      if(!monitor?.playing) return;
      monitor.pause(now()); stopSource(); onUpdate();
    },
    switchMode(mode) {
      if(!monitor || mode===monitor.mode || !tracks?.[mode]) return;
      monitor.switchMode(mode,now()); restart(); onUpdate();
    },
    seek(seconds) {
      if(!monitor) return;
      monitor.seek(seconds*rate,now()); restart(); onUpdate();
    },
    position() { return monitor ? monitor.position(now())/rate : 0; },
    region() { return monitor ? { start:monitor.region.start/rate,end:monitor.region.end/rate } : null; },
    state() { return monitor && tracks?.aligned ? recordingState(tracks.aligned,Math.round(monitor.position(now()))) : null; },
  };
}
