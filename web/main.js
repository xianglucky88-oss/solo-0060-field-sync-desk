import { demoTracks } from './core/demo.js';
import { synchronize } from './core/analysis.js';
import { calibrateGain,differenceTrack } from './core/difference.js';
import { attachSources } from './ui/sources.js';
import { plot } from './ui/plot.js';
import { showMetrics } from './ui/metrics.js';
import { playback } from './ui/playback.js';
import { download } from './ui/download.js';
import { readSettings,resetSettings } from './ui/settings.js';
import { monitorPlayer } from './ui/monitor.js';
import { inspectInput } from './ui/inspect-input.js';
import { drawInspection } from './ui/inspect-overlay.js';
const el=id=>document.getElementById(id);
const inputs=['first','last','radius'].map(el), sources=['reference','recording'].map(el);
const player=playback(el('player'));
const wave=el('wave'), base=document.createElement('canvas');
base.width=wave.width; base.height=wave.height;
const REASONS={
  unset:'尚未圈选校准段',
  range:'校准段为空或超出主机范围',
  missing:'校准段包含备机缺录位置',
  silent:'校准段为全静音，无法确定电平差',
};
let tracks=demoTracks(), result=null, difference=null;
let region=null, calibration=null, calibrationInfo={ available:false,reason:'unset' };
let ticking=false;
const message=text=>{ el('status').textContent=text; };
const seconds=()=>tracks.reference.samples.length/tracks.reference.rate;
const monitor=monitorPlayer(()=>{ renderWave(); updateMonitorPanel(); });
function refreshDifference() {
  if(!result) {
    difference=null; calibrationInfo={ available:false,reason:'unset' };
    monitor.setTracks(null); return;
  }
  calibrationInfo=calibrateGain(tracks.reference,result.aligned,calibration);
  difference=calibrationInfo.available ? differenceTrack(tracks.reference,result.aligned,calibrationInfo.gain) : null;
  monitor.setTracks({ reference:tracks.reference,aligned:result.aligned,difference });
}
function renderBase() { plot(base,tracks,inputs.slice(0,2).map(input=>input.valueAsNumber),result?.aligned); }
function renderWave() {
  const ctx=wave.getContext('2d');
  ctx.clearRect(0,0,wave.width,wave.height);
  ctx.drawImage(base,0,0);
  drawInspection(ctx,{ region,calibration,position:monitor.ready?monitor.position():null,seconds:seconds(),aligned:result?.aligned });
}
const modeButtons=[...document.querySelectorAll('#monitor-panel [data-mode]')];
function updateMonitorPanel() {
  for(const button of modeButtons) {
    button.setAttribute('aria-pressed',String(monitor.ready && monitor.mode===button.dataset.mode));
    if(button.dataset.mode==='difference') button.disabled=!difference;
  }
  el('monitor-toggle').textContent=monitor.playing?'暂停':'播放';
  el('region-label').textContent=region ? `${region.start.toFixed(2)} – ${region.end.toFixed(2)} s` : '—';
  el('calibration-label').textContent=calibration ? `${calibration.start.toFixed(2)} – ${calibration.end.toFixed(2)} s` : '未圈选';
  el('gain-label').textContent=calibrationInfo.available ? `${(20*Math.log10(calibrationInfo.gain)).toFixed(2)} dB（×${calibrationInfo.gain.toFixed(3)}）` : '—';
  el('position-label').textContent=monitor.ready ? `${monitor.position().toFixed(3)} s` : '—';
  const state=monitor.state();
  el('position-state').textContent=state==='recorded'?'备机实录':state==='missing'?'备机缺录（静音补齐）':'—';
  el('difference-hint').textContent=difference ? '差异监听可用，已按校准段补偿固定电平差。' : `差异监听不可用：${REASONS[calibrationInfo.reason]??'未知原因'}。`;
  if(monitor.playing && !ticking) { ticking=true; requestAnimationFrame(tick); }
}
function tick() {
  renderWave(); updateMonitorPanel();
  if(monitor.playing) requestAnimationFrame(tick); else ticking=false;
}
function render() {
  renderBase(); renderWave();
  showMetrics(el('metrics'),result);
  el('export').disabled=el('listen').disabled=!result;
  el('monitor-panel').disabled=!result;
  updateMonitorPanel();
}
function invalidate(text) {
  result=null; region=null; calibration=null;
  refreshDifference(); player.clear(); render(); message(text);
}
attachSources(sources,(id,track)=>{ tracks[id]=track; invalidate('录音已读入，请测量锚点。'); },error=>message(error.message));
for(const input of inputs) input.oninput=()=>invalidate('锚点已编辑，请重新测量。');
el('demo').onclick=()=>{ tracks=demoTracks(); sources.forEach(input=>{ input.value=''; }); resetSettings(inputs); invalidate('已恢复内置录音。'); };
el('analyze').onclick=()=>{
  player.clear();
  try { result=synchronize(tracks.reference,tracks.recording,readSettings(inputs)); message('对齐完成。'); }
  catch(error) { result=null; message(error.message); }
  if(result) {
    const length=seconds();
    region=region && region.end<=length ? region : { start:0,end:length };
    calibration=calibration && calibration.end<=length ? calibration : null;
  }
  refreshDifference();
  if(result) { monitor.setRegion(region.start,region.end); monitor.seek(region.start); }
  render();
};
el('listen').onclick=()=>{ monitor.pause(); if(result) player.play(result.aligned).catch(error=>message(error.message)); };
el('export').onclick=()=>{ if(result) download(result.aligned); };
for(const button of modeButtons) button.onclick=()=>{
  const mode=button.dataset.mode;
  if(mode==='difference' && !difference) { message(`差异监听不可用：${REASONS[calibrationInfo.reason]}。`); return; }
  monitor.switchMode(mode);
};
el('monitor-toggle').onclick=()=>{
  if(!monitor.ready) return;
  el('player').pause();
  if(monitor.playing) monitor.pause(); else monitor.play();
};
inspectInput(wave,{
  seconds:()=>seconds(),
  target:()=>el('mark-target').value,
  onMark(start,end,which,final) {
    if(which==='calibration') { calibration={ start,end }; if(final) refreshDifference(); }
    else { region={ start,end }; if(final && monitor.ready) monitor.setRegion(start,end); }
    renderWave(); updateMonitorPanel();
  },
  onSeek(time) { if(monitor.ready) monitor.seek(time); },
});
render(); message('内置两轨已就绪。');
