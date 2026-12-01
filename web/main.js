import { demoTracks } from './core/demo.js';
import { synchronize } from './core/analysis.js';
import { attachSources } from './ui/sources.js';
import { plot } from './ui/plot.js';
import { showMetrics } from './ui/metrics.js';
import { playback } from './ui/playback.js';
import { download } from './ui/download.js';
import { readSettings,resetSettings } from './ui/settings.js';
const el=id=>document.getElementById(id);
const inputs=['first','last','radius'].map(el), sources=['reference','recording'].map(el);
const player=playback(el('player'));
let tracks=demoTracks(), result=null;
const message=text=>{ el('status').textContent=text; };
function render() {
  plot(el('wave'),tracks,inputs.slice(0,2).map(input=>input.valueAsNumber),result?.aligned);
  showMetrics(el('metrics'),result);
  const stereo=result?.aligned.channels.length>1;
  el('export').disabled=el('listen').disabled=!result;
  el('solo-left').disabled=el('solo-right').disabled=!(result&&stereo);
}
function invalidate(text) { result=null; player.clear(); render(); message(text); }
function solo(channel) {
  if(!result) return;
  player.play({rate:result.aligned.rate,channels:[result.aligned.channels[channel]]})
    .catch(error=>message(error.message));
}
attachSources(sources,(id,track)=>{ tracks[id]=track; invalidate('录音已读入，请测量锚点。'); },error=>message(error.message));
for(const input of inputs) input.oninput=()=>invalidate('锚点已编辑，请重新测量。');
el('demo').onclick=()=>{ tracks=demoTracks(); sources.forEach(input=>{ input.value=''; }); resetSettings(inputs); invalidate('已恢复内置录音。'); };
el('analyze').onclick=()=>{
  player.clear(); result=null;
  try { result=synchronize(tracks.reference,tracks.recording,readSettings(inputs)); message('对齐完成。'); }
  catch(error) { message(error.message); }
  render();
};
el('listen').onclick=()=>{ if(result) player.play(result.aligned).catch(error=>message(error.message)); };
el('solo-left').onclick=()=>solo(0);
el('solo-right').onclick=()=>solo(1);
el('export').onclick=()=>{ if(result) download(result.aligned); };
render(); message('内置两轨已就绪。');
