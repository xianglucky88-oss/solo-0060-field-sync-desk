import { demoTracks, claps } from './core/demo.js';
import { synchronize } from './core/analysis.js';
import { attachSources } from './ui/sources.js';
import { plot } from './ui/plot.js';
import { showMetrics } from './ui/metrics.js';
import { showAnchorReport } from './ui/anchor-report.js';
import { playback } from './ui/playback.js';
import { download } from './ui/download.js';
import { readSettings, resetSettings } from './ui/settings.js';
import { createAnchorList } from './ui/anchor-list.js';

const el = id => document.getElementById(id);
const radiusInput = el('radius');
const sources = ['reference', 'recording'].map(el);
const player = playback(el('player'));
let tracks = demoTracks();
let verdict = null;

const anchorList = createAnchorList(el('anchor-list'), { onChange: () => invalidate('锚点已编辑，请重新测量。') });
anchorList.reset(claps);

const message = text => { el('status').textContent = text; };

// 无确定结论时不保留任何可试听/导出的对齐音频，避免误用上次成功的旧结果。
function render() {
  const decided = verdict?.status === 'decided' && verdict.aligned;
  const anchors = verdict ? verdict.anchors : anchorList.times().map((time, id) => ({ id, time, status: 'ambiguous', candidates: [] }));
  plot(el('wave'), tracks, anchors, decided ? verdict.aligned : null);
  showMetrics(el('metrics'), verdict);
  showAnchorReport(el('anchor-report'), verdict ? verdict.anchors : []);
  el('export').disabled = el('listen').disabled = !decided;
}

function invalidate(text) {
  verdict = null;
  player.clear();
  render();
  message(text);
}

attachSources(sources, (id, track) => {
  tracks[id] = track;
  invalidate('录音已读入，请测量锚点。');
}, error => message(error.message));

el('add-anchor').onclick = () => {
  if (anchorList.count < anchorList.max) {
    anchorList.addAnchor();
    invalidate('锚点已编辑，请重新测量。');
  }
};

el('demo').onclick = () => {
  tracks = demoTracks();
  sources.forEach(input => { input.value = ''; });
  resetSettings(anchorList, claps, radiusInput);
  invalidate('已恢复内置录音。');
};

el('analyze').onclick = () => {
  player.clear();
  verdict = null;
  let settings;
  try {
    settings = readSettings(anchorList, radiusInput);
  } catch (error) {
    render();
    message(error.message);
    return;
  }
  try {
    verdict = synchronize(tracks.reference, tracks.recording, settings);
  } catch (error) {
    render();
    message(error.message);
    return;
  }
  render();
  if (verdict.status === 'decided') {
    message(verdict.reason);
  } else {
    // 未决：明确提示，且试听/导出保持禁用。
    message(`测量未决：${verdict.reason}`);
  }
};

el('listen').onclick = () => {
  if (verdict?.status === 'decided' && verdict.aligned) {
    player.play(verdict.aligned).catch(error => message(error.message));
  }
};
el('export').onclick = () => {
  if (verdict?.status === 'decided' && verdict.aligned) download(verdict.aligned);
};

render();
message('内置两轨已就绪，请放置至少四处锚点后测量。');
