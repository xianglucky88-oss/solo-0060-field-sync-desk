import { demoTracks } from './core/demo.js';
import { sourceFromTrack } from './core/source.js';
import { measureStreams } from './core/measure.js';
import { renderAlignedWindow } from './core/render.js';
import { alignSamples } from './core/warp.js';
import { toRate } from './core/rate-convert.js';
import { exportWavChunks, exportMemory } from './core/exporter.js';
import { readBudget } from './core/budget.js';
import { attachSources } from './ui/sources.js';
import { scanPreview, drawPlot, alignedPoints } from './ui/plot.js';
import { showMetrics } from './ui/metrics.js';
import { playback } from './ui/playback.js';
import { saveStream, blobDownload, FILENAME } from './ui/download.js';
import { readSettings, resetSettings } from './ui/settings.js';

const el=id=>document.getElementById(id);
const inputs=['first','last','radius'].map(el), sources=['reference','recording'].map(el);
const player=playback(el('player'),time=>{ el('seek-label').textContent=time==null?'':`主机 ${time.toFixed(2)} s`; });
const READ_LIMIT=8*1024*1024;
const PREVIEW_LIMIT=1024*1024;
const AUDITION_SECONDS=8;

let tracks=demoTracks(), result=null, generation=0, exporting=null;
let preview={master:null,backup:null,aligned:null,spent:0};
let budget=readBudget(READ_LIMIT);
const message=text=>{ el('status').textContent=text; };
const framesOf=track=>track.samples instanceof Float32Array ? track.samples.length : track.frames;
const sourceOf=track=>track.samples instanceof Float32Array ? sourceFromTrack(track) : track;
const inMemory=track=>track.samples instanceof Float32Array;
const isDemo=()=>inMemory(tracks.reference) && inMemory(tracks.recording);

function exportAbort() {
  if(exporting) { exporting.abort(); exporting=null; }
}

function invalidate(text) {
  generation++;
  result=null; exportAbort(); player.clear();
  budget=readBudget(READ_LIMIT);
  preview={master:null,backup:null,aligned:null,spent:0};
  message(text);
  preparePreview().then(()=>render()).catch(error=>message(error.message));
}

/** Envelope for both lanes, read within a share of the same 8 MiB measurement allowance. */
async function preparePreview() {
  const token=generation, rate=tracks.reference.rate;
  preview.master=null; preview.backup=null; preview.aligned=null;
  const master=await scanPreview(sourceOf(tracks.reference),rate,budget,{limit:PREVIEW_LIMIT});
  const backup=await scanPreview(sourceOf(tracks.recording),rate,budget,{limit:PREVIEW_LIMIT,spent:master.spent});
  if(token!==generation) return;
  preview.master=master.points; preview.backup=backup.points; preview.spent=backup.spent;
  if(result && isDemo()) updateDemoAligned();
}

function updateDemoAligned() {
  const rate=tracks.reference.rate;
  const aligned=alignSamples(toRate(tracks.recording,rate),framesOf(tracks.reference),result.clock);
  preview.aligned=alignedPoints(aligned.samples);
}

function render(extra={}) {
  if(!preview.master || !preview.backup) return;
  drawPlot(el('wave'),{
    master:preview.master, backup:preview.backup, aligned:preview.aligned,
    times:inputs.slice(0,2).map(input=>input.valueAsNumber),
    seconds:framesOf(tracks.reference)/tracks.reference.rate,
  });
  showMetrics(el('metrics'),result,extra);
  el('export').disabled=!result||!!exporting; el('listen-first').disabled=el('listen-last').disabled=!result;
  el('cancel').disabled=!exporting;
}

attachSources(sources,(id,track)=>{ tracks[id]=track; invalidate('录音已读入，请测量锚点。'); },error=>message(error.message));
for(const input of inputs) input.oninput=()=>invalidate('锚点已编辑，请重新测量。');
el('demo').onclick=()=>{ tracks=demoTracks(); sources.forEach(input=>{ input.value=''; }); resetSettings(inputs); invalidate('已恢复内置录音。'); };

el('analyze').onclick=async()=>{
  exportAbort(); player.clear(); generation++; result=null; el('export').disabled=true;
  const token=generation;
  message('正在测量两处锚点…');
  try {
    const measured=await measureStreams(sourceOf(tracks.reference),sourceOf(tracks.recording),readSettings(inputs),{budget});
    if(token!==generation) return;
    result=measured;
    message(`对齐完成，本次到测量结束累计读取 ${(budget.used/2**20).toFixed(2)} MiB 音频载荷（上限 ${(budget.limit/2**20).toFixed(0)} MiB）。`);
    if(isDemo()) updateDemoAligned();
    render();
  }
  catch(error) { if(token===generation) { message(error.message); render(); } }
};

async function audition(anchorIndex) {
  if(!result) return;
  const anchor=result.anchors[anchorIndex], rate=tracks.reference.rate, total=framesOf(tracks.reference);
  const start=Math.max(0,Math.round((anchor.time-AUDITION_SECONDS/2)*rate));
  const count=Math.min(rate*AUDITION_SECONDS,total-start);
  message('正在准备锚点附近的试听…');
  try {
    const samples=await renderAlignedWindow({recording:sourceOf(tracks.recording),rate,clock:result.clock,masterFrames:total,start,count});
    await player.play({rate,samples},start/rate);
    message(`试听主机时间轴 ${(start/rate).toFixed(2)} s 附近，该锚点在此窗口内。`);
  }
  catch(error) { message(error.message); }
}
el('listen-first').onclick=()=>audition(0);
el('listen-last').onclick=()=>audition(1);

el('export').onclick=async()=>{
  if(!result || exporting) return;
  const rate=tracks.reference.rate, frames=framesOf(tracks.reference);
  const controller=new AbortController();
  const memory=exportMemory();
  exporting=controller;
  el('export').disabled=true; el('cancel').disabled=false; el('progress').textContent='';
  message('正在从主机零点连续导出…');
  const chunks=exportWavChunks({recording:sourceOf(tracks.recording),rate,clock:result.clock,masterFrames:frames,signal:controller.signal,memory});
  try {
    const picker=window.showSaveFilePicker;
    if(picker) {
      const handle=await picker.call(window,{suggestedName:FILENAME,types:[{description:'WAV 音频',accept:{'audio/wav':['.wav']}}]});
      await saveStream(handle,chunks,{signal:controller.signal,onProgress:written=>{ el('progress').textContent=`${(written/2**20).toFixed(1)} / ${(frames*2/2**20).toFixed(1)} MiB`; }});
    } else {
      await blobDownload({recording:sourceOf(tracks.recording),rate,clock:result.clock,masterFrames:frames,signal:controller.signal,memory});
    }
    message('导出完成：起始于主机零点，终结于最后一帧。');
  }
  catch(error) {
    if(error.name==='AbortError') message('导出已取消，未保留成片。');
    else message(error.message);
  }
  finally {
    if(exporting===controller) exporting=null;
    render();
  }
};
el('cancel').onclick=()=>{ exportAbort(); message('已请求取消导出…'); };

preparePreview().then(()=>{ render(); message('内置两轨已就绪。'); }).catch(error=>message(error.message));
