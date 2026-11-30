import { demoTracks } from './core/demo.js';
import { synchronize } from './core/analysis.js';
import { renderExternal } from './core/external.js';
import { createDelivery } from './core/delivery.js';
import { encodeWav } from './core/encode.js';
import { attachSources } from './ui/sources.js';
import { plot } from './ui/plot.js';
import { showMetrics } from './ui/metrics.js';
import { playback } from './ui/playback.js';
import { download,downloadBuffer } from './ui/download.js';
import { readSettings,resetSettings } from './ui/settings.js';
import { attachIntervals } from './ui/intervals.js';
import { externalPlayer } from './ui/external-player.js';
const el=id=>document.getElementById(id);
const inputs=['first','last','radius'].map(el), sources=['reference','recording'].map(el);
const player=playback(el('player')), external=externalPlayer(el('external-player'));
const DEMO_PERMITS=[[1,4]], DEMO_BANS=[[2.05,2.5]];
let tracks=demoTracks(), result=null;
const message=text=>{ el('status').textContent=text; };
const toFrames=(intervals,rate)=>intervals.map(([a,b])=>[Math.round(a*rate),Math.round(b*rate)]);
function externalTrack() {
  if(!result) return null;
  return renderExternal(tracks.reference,tracks.recording,result.clock,toFrames(permits.items,tracks.reference.rate),toFrames(bans.items,tracks.recording.rate));
}
function refreshExternal() {
  const track=externalTrack();
  if(track) external.update(track); else external.clear();
  el('external-export').disabled=!result;
}
const permits=attachIntervals({ start:el('permit-start'),end:el('permit-end'),add:el('permit-add'),list:el('permit-list') },
  '撤回',()=>{ refreshExternal(); message('主机许可已更新，对外试听与下载按最新许可。'); },message);
const bans=attachIntervals({ start:el('ban-start'),end:el('ban-end'),add:el('ban-add'),list:el('ban-list') },
  '移除',()=>{ refreshExternal(); message('备机禁发已更新，对外试听与下载按最新许可。'); },message);
function render() {
  plot(el('wave'),tracks,inputs.slice(0,2).map(input=>input.valueAsNumber),result?.aligned,{ permits:permits.items,bans:bans.items });
  showMetrics(el('metrics'),result); el('export').disabled=el('listen').disabled=el('external-export').disabled=!result;
}
function invalidate(text) { result=null; player.clear(); external.clear(); render(); message(text); }
attachSources(sources,(id,track)=>{
  tracks[id]=track;
  if(id==='reference') permits.reset([]); else bans.reset([]);
  invalidate('录音已读入，请测量锚点。');
},error=>message(error.message));
for(const input of inputs) input.oninput=()=>invalidate('锚点已编辑，请重新测量。');
el('demo').onclick=()=>{
  tracks=demoTracks(); sources.forEach(input=>{ input.value=''; }); resetSettings(inputs);
  permits.reset(DEMO_PERMITS); bans.reset(DEMO_BANS); invalidate('已恢复内置录音。');
};
el('analyze').onclick=()=>{
  player.clear(); result=null;
  try { result=synchronize(tracks.reference,tracks.recording,readSettings(inputs)); message('对齐完成。'); }
  catch(error) { message(error.message); }
  refreshExternal(); render();
};
el('listen').onclick=()=>{ if(result) player.play(result.aligned).catch(error=>message(error.message)); };
el('export').onclick=()=>{ if(result) download(result.aligned); };
const delivery=createDelivery(()=>{
  const track=externalTrack();
  if(!track) throw new Error('对齐已失效，请重新测量后再交付。');
  return track;
},encodeWav,()=>new Promise(resolve=>setTimeout(resolve,800)));
el('external-export').onclick=async()=>{
  message('对外件准备中…');
  try { downloadBuffer(await delivery.prepare(),'external-release.wav'); message('对外件已交付。'); }
  catch(error) { message(error.message); }
};
permits.reset(DEMO_PERMITS); bans.reset(DEMO_BANS);
render(); message('内置两轨已就绪。');
