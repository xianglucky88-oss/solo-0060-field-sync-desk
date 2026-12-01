import { demoTracks } from './core/demo.js';
import { synchronize } from './core/analysis.js';
import { attachSources } from './ui/sources.js';
import { plot } from './ui/plot.js';
import { showMetrics } from './ui/metrics.js';
import { playback } from './ui/playback.js';
import { download } from './ui/download.js';
import { readSettings,resetSettings } from './ui/settings.js';
import { readTrack } from './ui/read-file.js';
import { createLibrary } from './ui/library.js';
import { renderEntries } from './ui/library-view.js';
import { renderResults } from './ui/results-view.js';
import { planSessions } from './core/planner.js';
import { renderTake, takeFileName } from './core/deliver.js';
const el=id=>document.getElementById(id);
const inputs=['first','last','radius'].map(el), sources=['reference','recording'].map(el);
const player=playback(el('player'));
const library=createLibrary();
let tracks=demoTracks(), result=null, plan=null;
const message=text=>{ el('status').textContent=text; };
function render() {
  plot(el('wave'),tracks,inputs.slice(0,2).map(input=>input.valueAsNumber),result?.aligned);
  showMetrics(el('metrics'),result); el('export').disabled=el('listen').disabled=!result;
  el('stage-title').textContent=result?.title ?? '主机 / 备机波形';
}
function invalidate(text) { result=null; player.clear(); render(); message(text); }
attachSources(sources,(id,track)=>{ tracks[id]=track; invalidate('录音已读入，请测量锚点。'); },error=>message(error.message));

const decisionPairs=()=>({ pins: library.pins, excludes: library.excludes });
function replan() {
  const descriptors=library.descriptors(), byId=new Map(descriptors.map(item=>[item.id,item]));
  renderEntries(el('entries'),descriptors,library);
  if(!descriptors.length) {
    plan=null; el('plan-summary').textContent='';
    renderResults(el('results'),{maximum:0,confirmed:[],disputed:[],held:[],pinWarnings:[]},byId,library);
    return;
  }
  plan=planSessions(descriptors,decisionPairs());
  for(const item of [...plan.confirmed,...plan.disputed]) { item.onDeliver=deliver; item.onPreview=previewTake; }
  renderResults(el('results'),plan,byId,library);
  el('plan-summary').textContent=`最多 ${plan.maximum} 场 · 已确认 ${plan.confirmed.length} 场 · 待定 ${plan.disputed.length} 对 · 待核 ${plan.held.length} 份`;
}

// Selecting a delivered session previews it in the wave stage and the player, so the
// crew can audition the aligned backup before handing it over.
function previewTake(item) {
  const descriptors=library.descriptors();
  const primary=descriptors.find(recording=>recording.id===item.pair[0]);
  const backup=descriptors.find(recording=>recording.id===item.pair[1]);
  const take=renderTake(primary,backup,item.clock);
  result={ ...take, aligned:{ rate:take.rate, samples:take.samples, padded:take.padded }, title:`${primary.name} ／ 对齐备机` };
  tracks={ reference:primary, recording:backup };
  plot(el('wave'),tracks,[],take);
  showMetrics(el('metrics'),{ ...item, aligned:{ rate:take.rate, samples:take.samples, padded:take.padded } });
  el('export').disabled=el('listen').disabled=false;
  el('stage-title').textContent=result.title;
  message(`正在预览 ${result.title}：可直接试听或下载。`);
}

function deliver(item) {
  const items=library.items;
  const primaryItem=items.find(entry=>entry.id===item.pair[0]), backupItem=items.find(entry=>entry.id===item.pair[1]);
  if(!primaryItem || !backupItem) { message('素材已移除，无法交付。'); return; }
  const descriptors=library.descriptors();
  const primary=descriptors.find(recording=>recording.id===item.pair[0]);
  const backup=descriptors.find(recording=>recording.id===item.pair[1]);
  const take=renderTake(primary,backup,item.clock);
  download(take,takeFileName(primary,backup));
  message(`已生成 ${primary.name} 的同期声：${(take.samples.length/primary.rate).toFixed(2)} 秒，与主机等长；备机晚开录处补静音。`);
}

for(const input of inputs) input.oninput=()=>invalidate('锚点已编辑，请重新测量。');
el('demo').onclick=()=>{ tracks=demoTracks(); sources.forEach(input=>{ input.value=''; }); resetSettings(inputs); invalidate('已恢复内置录音。'); };
el('analyze').onclick=()=>{
  player.clear(); result=null;
  try { result=synchronize(tracks.reference,tracks.recording,readSettings(inputs)); result.title='手动对轨 · 主机 / 备机波形'; message('对齐完成。'); }
  catch(error) { message(error.message); }
  render();
};
el('listen').onclick=()=>{ if(result) player.play(result.aligned).catch(error=>message(error.message)); };
el('export').onclick=()=>{ if(result) download(result.aligned); };

el('batch').onchange=async event=>{
  const files=[...event.target.files];
  const errors=[];
  for(const file of files) {
    try { const track=await readTrack(file); library.add(file.name,track,{ silent:true }); }
    catch(error) { errors.push(`${file.name}：${error.message}`); }
  }
  if(errors.length) message(`部分素材未导入 — ${errors.join('；')}`);
  else if(files.length) message(`已导入 ${files.length} 份素材，正在辨识同场。`);
  library.refresh();
  event.target.value='';
};
el('plan').onclick=()=>{ replan(); message(plan ? '已按当前素材完成安排。' : '请先导入素材。'); };
el('clear').onclick=()=>{ library.reset(); replan(); message('素材已清空。'); };
library.subscribe(()=>replan());

render(); message('内置两轨已就绪；也可导入广播 WAV 批量辨识同场。');
replan();
resetSettings(inputs);
