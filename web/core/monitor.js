export const MONITOR_MODES=['reference','aligned','difference'];
const clamp=(value,low,high)=>Math.min(high,Math.max(low,value));
export function createMonitor({ rate,frames }) {
  if(!(rate>0) || !(frames>0)) throw new Error('监听需要正的采样率和帧数。');
  let mode='reference', playing=false, clock=0, anchor=0;
  let region={ start:0,end:frames };
  const sampleAt=time=>playing ? clamp(anchor+(time-clock)*rate,region.start,region.end) : anchor;
  function reanchor(time,sample=sampleAt(time)) { clock=time; anchor=clamp(sample,0,frames); }
  return {
    get mode() { return mode; },
    get playing() { return playing; },
    get region() { return { ...region }; },
    position(time) { return sampleAt(time); },
    setRegion(start,end,time) {
      if(!(start>=0 && end>start && end<=frames)) throw new Error('检查区间需要在录音范围内且非空。');
      reanchor(time); region={ start,end }; anchor=clamp(anchor,start,end);
    },
    seek(sample,time) { reanchor(time,clamp(sample,region.start,region.end)); },
    play(time) {
      if(playing) return;
      reanchor(time);
      if(anchor>=region.end || anchor<region.start) anchor=region.start;
      playing=true;
    },
    pause(time) { if(!playing) return; reanchor(time); playing=false; },
    switchMode(next,time) {
      if(!MONITOR_MODES.includes(next)) throw new Error('未知听法。');
      reanchor(time); mode=next;
    },
  };
}
