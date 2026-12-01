import { demoScenario, demoEdges, DEMO_EDGE_TIMES } from './core/demo.js';
import { synchronizeAll, MACHINES, MACHINE_LABELS } from './core/analysis.js';
import { toRate } from './core/rate-convert.js';
import { attachSources } from './ui/sources.js';
import { plot } from './ui/plot.js';
import { showMetrics } from './ui/metrics.js';
import { showVerification } from './ui/verification.js';
import { playback } from './ui/playback.js';
import { download } from './ui/download.js';
import { audioUrl } from './ui/audio-url.js';
import { readInputs, setEdgeEnabled, setEdgeTimes } from './ui/settings.js';

const el = (id) => document.getElementById(id);
const player = playback(el('player'));
const MASTER = 'A';

let kind = el('scenario').value;
let tracks = demoScenario(kind).tracks;
let result = null;

const message = (text) => { el('status').textContent = text; };

function normalizedTracks() {
  const rate = tracks[MASTER].rate;
  const out = {};
  for (const machine of MACHINES) {
    if (tracks[machine]) out[machine] = toRate(tracks[machine], rate);
  }
  return out;
}

function render() {
  plot(el('wave'), normalizedTracks(), result, MASTER);
  showMetrics(el('metrics'), result);
  showVerification(el('verification'), result);
  const canDeliver = Boolean(result && result.deliverable);
  el('export').disabled = !canDeliver;
  el('listen').disabled = !result;
  fillSolo();
}

function fillSolo() {
  const select = el('solo');
  const current = select.value;
  select.replaceChildren();
  if (!result) {
    const option = document.createElement('option');
    option.textContent = '（测量后可选）';
    select.append(option);
    select.disabled = true;
    return;
  }
  select.disabled = false;
  for (const channel of result.channels) {
    const option = document.createElement('option');
    option.value = channel.machine;
    option.textContent = `${MACHINE_LABELS[channel.machine]}（声道位置 ${result.channels.indexOf(channel) + 1}）`;
    select.append(option);
  }
  if ([...select.options].some((option) => option.value === current)) select.value = current;
}

function invalidate(text) {
  result = null;
  player.clear();
  render();
  message(text);
}

function applyScenario(nextKind) {
  kind = nextKind;
  const scenario = demoScenario(kind);
  tracks = scenario.tracks;
  for (const id of ['AB', 'AC', 'BC']) {
    setEdgeEnabled(document, id, demoEdges(kind).includes(id));
    setEdgeTimes(document, id, DEMO_EDGE_TIMES[id]);
  }
  for (const machine of MACHINES) el(machine).value = '';
  invalidate('已载入演示情形，请测量共响。');
}

attachSources(document, (machine, track) => {
  tracks[machine] = track;
  invalidate(`${MACHINE_LABELS[machine]}录音已读入，请测量共响。`);
}, (error) => message(error.message));

for (const id of ['AB', 'AC', 'BC']) {
  for (const suffix of ['enabled', 'first', 'last']) {
    el(`${id}-${suffix}`).addEventListener('input', () => invalidate('共响设置已编辑，请重新测量。'));
  }
}
el('radius').addEventListener('input', () => invalidate('搜索范围已编辑，请重新测量。'));
el('scenario').addEventListener('change', (event) => applyScenario(event.target.value));
el('demo').onclick = () => { el('scenario').value = 'full'; applyScenario('full'); };

el('analyze').onclick = () => {
  player.clear();
  result = null;
  try {
    const inputs = readInputs(document, el('radius').valueAsNumber);
    result = synchronizeAll(tracks, inputs);
    if (result.verified === false) {
      message('共响核对差值超过 2 毫秒，这组录音不能交付。');
    } else if (result.lost.length) {
      message(`对齐完成：${result.lost.map((m) => MACHINE_LABELS[m]).join('、')}无法对齐并已排除。`);
    } else {
      message('对齐完成，共响核对通过。');
    }
  } catch (error) {
    message(error.message);
  }
  render();
};

el('listen').onclick = () => {
  if (!result) return;
  const channel = result.channels.find((item) => item.machine === el('solo').value) ?? result.channels[0];
  player.play({ rate: channel.rate, samples: channel.samples }).catch((error) => message(error.message));
};

el('export').onclick = () => {
  if (result && result.deliverable) download(result.wav);
};

// 初始化
for (const id of ['AB', 'AC', 'BC']) {
  setEdgeEnabled(document, id, demoEdges(kind).includes(id));
}
render();
message('内置三机演示已就绪。');
