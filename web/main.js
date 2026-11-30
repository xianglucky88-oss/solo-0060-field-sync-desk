import { demoTracks } from './core/demo.js';
import { syncSettings } from './core/settings.js';
import { MeasurementSession } from './core/session.js';
import { createWorkerRunner } from './runners/worker-runner.js';
import { attachSources } from './ui/sources.js';
import { plot } from './ui/plot.js';
import { showMetrics } from './ui/metrics.js';
import { playback } from './ui/playback.js';
import { download } from './ui/download.js';
import { readSettings,resetSettings } from './ui/settings.js';

const el=id=>document.getElementById(id);
const inputs=['first','last','radius'].map(el), sources=['reference','recording'].map(el);
const player=playback(el('player'));
let tracks=demoTracks();

// 给每份素材组合一个稳定 id，供 worker 缓存重采样结果；素材引用变化即换新 id。
const trackIds=new WeakMap();
let tracksSeq=0;
function tracksId(current) {
  let id=trackIds.get(current);
  if(!id) { id=`tracks-${++tracksSeq}`; trackIds.set(current,id); }
  return id;
}

// 浏览器适配层：注入 worker 需要的素材 id 与帧数，其余任务字段原样透传。
const baseRunner=createWorkerRunner(new URL('./runners/measurement-worker.js',import.meta.url));
const runner={
  run(job) {
    return baseRunner.run({...job, tracksId:tracksId(job.tracks), frames:job.tracks.reference.samples.length});
  },
  cancel:()=>baseRunner.cancel(),
};
const session=new MeasurementSession(runner);

const message=text=>{ el('status').textContent=text; };

function render() {
  const result=session.result;
  plot(el('wave'),tracks,inputs.slice(0,2).map(input=>input.valueAsNumber),result?.aligned);
  showMetrics(el('metrics'),result,session.headEvidence);
  el('export').disabled=el('listen').disabled=!result;
  el('analyze').disabled=false;
  el('stop').disabled=!session.running;
  el('analyze').textContent=session.running?'重新测量':'测量并对齐';
}

// 编辑只让旧证据失效；进行中的测量立即让出计算，页面无需等待旧搜索。
function applyEdit(text) {
  let settings;
  try { settings=readSettings(inputs); }
  catch(error) { message(error.message); session.edit(tracks,syncSettings(0,1,.24)); render(); return; }
  player.clear();
  session.edit(tracks,settings);
  render();
  message(text);
}

attachSources(sources,(id,track)=>{
  tracks={...tracks,[id]:track}; // 换任一份录音：素材引用变化，旧片头证据随之失效。
  applyEdit('录音已读入，请测量锚点。');
},error=>message(error.message));
for(const input of inputs) input.oninput=()=>applyEdit('锚点已编辑，请重新测量。');
el('demo').onclick=()=>{
  tracks=demoTracks(); sources.forEach(input=>{ input.value=''; }); resetSettings(inputs);
  applyEdit('已恢复内置录音。');
};

async function runMeasurement(statusText) {
  render(); message(statusText);
  try {
    const result=await session.measure();
    if(result) message('对齐完成。');
    else message('已停止，片头已确认的匹配仍可查看。');
  } catch(error) {
    if(error.name==='AbortError') message('已停止，片头已确认的匹配仍可查看。');
    else message(error.message);
  }
  render();
}

el('analyze').onclick=()=>{
  let settings;
  try { settings=readSettings(inputs); }
  catch(error) { message(error.message); return; }
  player.clear();
  session.edit(tracks,settings);
  runMeasurement(session.running?'已改用当前锚点重新测量。':'正在测量两处锚点，可随时停止。');
};
el('stop').onclick=()=>{ session.stop(); render(); message('已停止，片头已确认的匹配仍可查看。'); };
el('listen').onclick=()=>{ const result=session.result; if(result) player.play(result.aligned).catch(error=>message(error.message)); };
el('export').onclick=()=>{ const result=session.result; if(result) download(result.aligned); };

render(); message('内置两轨已就绪。');
