import { demoTracks } from './core/demo.js';
import { synchronize } from './core/analysis.js';
import { loadWebmPicture } from './core/picture.js';
import { calibrationFromValues, calibrationSummary } from './core/calibration.js';
import { conformToPicture, hostTimeForPicture } from './core/conform.js';
import { encodePcm16Wav, decodePcm16Wav } from './core/wav-export.js';
import { createReview } from './core/review.js';
import { createAudioEngine } from './ui/audio-engine.js';
import { createPictureView } from './ui/picture-view.js';
import { decodeWav } from './core/decode.js';
import { readWavFile } from './ui/read-wav.js';
import { readSettings } from './ui/settings.js';

const $ = (id) => document.getElementById(id);
const el = {
  reference: $('reference'), recording: $('recording'),
  first: $('first'), last: $('last'), radius: $('radius'),
  analyze: $('analyze'), listen: $('listen'), export: $('export'),
  pictureFile: $('pictureFile'), alignedFile: $('alignedFile'),
  picture: $('picture'), timeline: $('timeline'),
  status: $('status'), metrics: $('metrics'), frameReadout: $('frameReadout'),
  position: $('position'), mode: $('mode'), frameLog: $('frameLog'),
  markPicture: $('markPicture'), markHost: $('markHost'), hostPlay: $('hostPlay'),
  hostPause: $('hostPause'), clearMarks: $('clearMarks'), calibrate: $('calibrate'),
  hostSeek: $('hostSeek'), hostReadout: $('hostReadout'), loadSample: $('loadSample'),
  play: $('play'), seekFirst: $('seekFirst'), seekLast: $('seekLast'),
  exportPicture: $('exportPicture'), markList: $('markList'), clapHint: $('clapHint'),
};

const say = (text) => { el.status.textContent = text; };

const state = {
  tracks: demoTracks(),
  result: null,
  host: null,
  aligned: null,
  picture: null,
  calibration: null,
  conformed: null,
  pictureMarks: [],
  hostMarks: [],
  audio: createAudioEngine(),
  review: null,
  view: null,
  hostPosition: 0,
  drawn: null,
  settleMs: 110,
};

// ---------------------------------------------------------------------------
// Workbench (unchanged use): align backup to host, audition, export host-zero.
// ---------------------------------------------------------------------------
function refreshWorkbench() {
  el.listen.disabled = el.export.disabled = !state.result;
}

function runAnalysis() {
  try {
    state.result = synchronize(state.tracks.reference, state.tracks.recording,
      readSettings([el.first, el.last, el.radius]));
    useAligned(state.result.aligned);
    say('对齐完成：可试听、按主机零点出件，或载入画面做画声核对。');
  } catch (error) {
    state.result = null;
    say(error.message);
  }
  refresh();
}

function useAligned(track) {
  state.aligned = track;
  state.audio.setBuffer('aligned', track);
  state.audio.setBuffer('host', state.host ?? state.tracks.reference);
  rebuildConformed();
}

el.analyze.addEventListener('click', runAnalysis);
el.listen.addEventListener('click', async () => {
  if (!state.result) return say('请先测量并对齐。');
  try {
    state.review?.stop();
    state.hostPosition = 0;
    await state.audio.playAt('aligned', 0);
    say('试听对齐后的备机（主机时间轴）。');
  } catch (error) { say(error.message); }
});
el.export.addEventListener('click', () => {
  if (!state.result) return say('请先测量并对齐。');
  saveBlob(encodePcm16Wav(state.result.aligned), 'field-recorder-aligned.wav');
  say('已按主机零点导出对齐 WAV。');
});

el.reference.addEventListener('change', async () => {
  const file = el.reference.files?.[0]; if (!file) return;
  try { await loadHostFromBuffer(await file.arrayBuffer()); }
  catch (error) { say(error.message); }
});
el.recording.addEventListener('change', async () => {
  const file = el.recording.files?.[0]; if (!file) return;
  try { await loadRecordingFromBuffer(await file.arrayBuffer()); }
  catch (error) { say(error.message); }
});
for (const input of [el.first, el.last, el.radius]) input.addEventListener('input', () => { state.result = null; refresh(); });

// ---------------------------------------------------------------------------
// Picture review
// ---------------------------------------------------------------------------
function setPlayLabel(mode) {
  el.play.textContent = mode === 'playing' ? '暂停' : '播放';
  el.play.setAttribute('aria-pressed', String(mode === 'playing'));
  el.mode.textContent = { idle: '待机', locating: '定位中', playing: '播放中', paused: '暂停' }[mode] || mode;
}

function renderFrame(frame, kind) {
  if (!frame) return;
  const hold = (frame.end - frame.start) * 1000;
  el.frameReadout.textContent = `第 ${frame.index} 帧 · 呈现 ${frame.start.toFixed(3)}–${frame.end.toFixed(3)} s（停留 ${hold.toFixed(0)} ms）${kind ? ` · ${kind}` : ''}`;
  el.position.textContent = `${frame.start.toFixed(3)} s`;
  state.drawn = frame;
  if (state.view) state.view.show(frame);
  const item = document.createElement('li');
  item.textContent = `${kind} · 帧 ${frame.index} · 起点 ${frame.start.toFixed(3)} s`;
  el.frameLog.prepend(item);
  while (el.frameLog.children.length > 24) el.frameLog.lastChild.remove();
}

/** (Re)build the picture-timeline sound from the aligned backup + calibration. */
function rebuildConformed() {
  state.conformed = null;
  if (!state.calibration || !state.aligned || !state.picture) { refresh(); return; }
  try {
    state.conformed = conformToPicture({
      track: state.aligned,
      calibration: state.calibration,
      duration: state.picture.parsed.duration,
    });
    state.audio.setBuffer('picture', state.conformed);
  } catch (error) { say(error.message); }
}

function buildReview() {
  if (!state.picture) return;
  state.review?.stop();
  const audio = state.audio;
  state.review = createReview({
    frames: state.picture.frames,
    duration: state.picture.parsed.duration,
    audio: {
      // Only audition once there is a calibrated picture-timeline buffer.
      playAt: (time) => (state.conformed ? audio.playAt('picture', time) : Promise.resolve()),
      pause: () => audio.pause(),
      stop: () => { audio.stop(); },
      currentTime: () => audio.currentTime(),
      isPlaying: () => audio.isPlaying(),
    },
    onFrame: (frame, kind) => renderFrame(frame, kind),
    onMode: setPlayLabel,
    onError: (error) => say(error.message),
    settleMs: state.settleMs,
  });
  state.view = createPictureView(el.picture, state.picture, {
    onScrub: (time) => state.review.locating(time),
    onDrop: (time) => state.review.drop(time),
  });
  const frame = state.review.show(0, 'ready');
  renderFrame(frame, 'ready');
}

async function loadPictureFromBuffer(buffer) {
  state.picture?.close();
  state.picture = await loadWebmPicture(buffer);
  state.pictureMarks = []; state.calibration = null; state.conformed = null;
  el.frameLog.replaceChildren();
  buildReview();
  say(`画面已载入：${state.picture.frames.length} 帧，末帧结束于 ${state.picture.parsed.duration.toFixed(3)} s。`);
  refresh();
  return state.picture;
}

async function loadHostFromBuffer(buffer) {
  state.tracks.reference = decodeWav(buffer);
  state.host = state.tracks.reference;
  state.result = null;
  state.audio.setBuffer('host', state.host);
  const seconds = state.host.samples.length / state.host.rate;
  el.hostSeek.max = String(seconds);
  setHostPosition(0);
  say('主机 WAV 已读入。');
  refresh();
  return state.host;
}

async function loadRecordingFromBuffer(buffer) {
  state.tracks.recording = decodeWav(buffer);
  state.result = null;
  say('备机 WAV 已读入。');
  refresh();
  return state.tracks.recording;
}

el.loadSample.addEventListener('click', async () => {
  try {
    say('正在载入校样素材…');
    await loadUrls({
      picture: './assets/clap-take.webm',
      host: './assets/host.wav',
      recording: './assets/backup.wav',
    });
    el.first.value = '0.48';
    el.last.value = '8.64';
    runAnalysis();
    say('校样素材已就绪：可先在画面上标首尾拍板，再在主机声上标同一对拍板。');
  } catch (error) { say(`载入校样素材失败：${error.message}`); }
});

async function loadUrls({ picture, host, recording, aligned } = {}) {
  if (picture) await loadPictureFromBuffer(await (await fetch(picture)).arrayBuffer());
  if (host) await loadHostFromBuffer(await (await fetch(host)).arrayBuffer());
  if (recording) await loadRecordingFromBuffer(await (await fetch(recording)).arrayBuffer());
  if (aligned) { useAligned(decodeWav(await (await fetch(aligned)).arrayBuffer())); refresh(); }
  return true;
}

el.pictureFile.addEventListener('change', async () => {
  const file = el.pictureFile.files?.[0]; if (!file) return;
  try { say('正在读取画面…'); await loadPictureFromBuffer(await file.arrayBuffer()); }
  catch (error) { say(error.message); }
});

el.alignedFile.addEventListener('change', async () => {
  const file = el.alignedFile.files?.[0]; if (!file) return;
  try { useAligned(await readWavFile(file)); say('已载入对齐的备机声轨。'); }
  catch (error) { say(error.message); }
});

el.markPicture.addEventListener('click', () => {
  const frame = state.drawn;
  if (!frame) return say('请先把画面定位到拍板帧。');
  state.pictureMarks.push(frame.start);
  state.pictureMarks.sort((a, b) => a - b);
  say(`已标记画面拍板：${frame.start.toFixed(3)} s（第 ${frame.index} 帧）。`);
  refresh();
});

// The mark records the positioned spot (slider or paused clock), not a clock
// that keeps running, so a clap mark lands exactly where the operator put it.
el.markHost.addEventListener('click', () => {
  const time = state.hostPosition;
  setHostPosition(time);
  state.hostMarks.push(time);
  state.hostMarks.sort((a, b) => a - b);
  say(`已标记主机拍板：${time.toFixed(3)} s。`);
  refresh();
});

el.hostPlay.addEventListener('click', async () => {
  try {
    state.review?.stop();          // share the clock safely: one source at a time
    await state.audio.playAt('host', state.hostPosition);
    say('主机声试听中；暂停后即可标记当前时刻。');
  } catch (error) { say(error.message); }
});
el.hostPause.addEventListener('click', () => {
  state.hostPosition = state.audio.pause();
  setHostPosition(state.hostPosition);
  say(`主机声暂停在 ${state.hostPosition.toFixed(3)} s。`);
});

function setHostPosition(time) {
  state.hostPosition = time;
  el.hostSeek.value = String(time);
  el.hostReadout.textContent = `${time.toFixed(3)} s`;
}

// Dragging the host slider stops the picture review (one clock at a time) and
// auditions the host recording from the chosen point, so a clap can be found by
// ear. The mark button then records that exact host time.
el.hostSeek.addEventListener('input', () => {
  const time = el.hostSeek.valueAsNumber;
  if (!(time >= 0)) return;
  state.review?.stop();
  setHostPosition(time);
  state.audio.playAt('host', time).catch((error) => say(error.message));
});

el.clearMarks.addEventListener('click', () => {
  state.pictureMarks = []; state.hostMarks = []; state.calibration = null; state.conformed = null;
  say('标记已清空。'); refresh();
});

el.calibrate.addEventListener('click', () => {
  try {
    state.calibration = calibrationFromValues(state.pictureMarks[0], state.pictureMarks[1], state.hostMarks[0], state.hostMarks[1]);
    const summary = calibrationSummary(state.calibration);
    rebuildConformed();
    say(`校准完成：起点差 ${summary.offsetMs.toFixed(1)} ms，速率差 ${summary.ratePpm.toFixed(0)} ppm。`);
    refresh();
  } catch (error) { say(error.message); }
});

el.seekFirst.addEventListener('click', () => { if (state.review && state.pictureMarks.length) state.review.audition(state.pictureMarks[0]).catch((error) => say(error.message)); });
el.seekLast.addEventListener('click', () => { if (state.review && state.pictureMarks.length > 1) state.review.audition(state.pictureMarks[1]).catch((error) => say(error.message)); });

el.play.addEventListener('click', () => {
  if (!state.review) return;
  if (state.review.mode === 'playing') { state.review.pause(); say(`暂停在 ${state.review.position.toFixed(3)} s。`); }
  else state.review.resume().catch((error) => say(error.message));
});

function saveBlob(buffer, name) {
  const url = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

el.exportPicture.addEventListener('click', () => {
  try {
    if (!state.calibration) throw new Error('请先完成拍板校准。');
    if (!state.aligned) throw new Error('请先准备备机对齐声轨。');
    if (!state.picture) throw new Error('请先载入画面。');
    const conformed = state.conformed ?? conformToPicture({ track: state.aligned, calibration: state.calibration, duration: state.picture.parsed.duration });
    saveBlob(encodePcm16Wav(conformed), 'picture-backup-48k.wav');
    say(`已导出画面零点备机 WAV：${conformed.frames} 帧（${(conformed.frames / 48000).toFixed(3)} s），静音补齐 ${conformed.silence} 帧。`);
  } catch (error) { say(error.message); }
});

// ---------------------------------------------------------------------------
// Shared chrome
// ---------------------------------------------------------------------------
function refresh() {
  el.markPicture.disabled = !state.review;
  el.calibrate.disabled = state.pictureMarks.length < 2 || state.hostMarks.length < 2;
  el.play.disabled = !state.review || !state.conformed;
  el.exportPicture.disabled = !(state.picture && state.aligned);
  el.seekFirst.disabled = !state.review || state.pictureMarks.length < 1;
  el.seekLast.disabled = !state.review || state.pictureMarks.length < 2;
  el.clearMarks.disabled = !state.pictureMarks.length && !state.hostMarks.length;

  const metrics = [];
  if (state.result) {
    metrics.push(['主机零点偏移', `${(state.result.clock.offset * 1000).toFixed(2)} ms`]);
    metrics.push(['主机零点漂移', `${(state.result.clock.drift * 1e6).toFixed(0)} ppm`]);
    metrics.push(['锚点系数', state.result.anchors.map((anchor) => anchor.score.toFixed(3)).join(' / ')]);
  }
  if (state.calibration) {
    const summary = calibrationSummary(state.calibration);
    metrics.push(['画面/主机起点差', `${summary.offsetMs >= 0 ? '+' : ''}${summary.offsetMs.toFixed(1)} ms`]);
    metrics.push(['全片速率差', `${summary.ratePpm >= 0 ? '+' : ''}${summary.ratePpm.toFixed(0)} ppm`]);
    metrics.push(['画面零点的主机时刻', `${summary.hostAtPictureZero.toFixed(3)} s`]);
  }
  if (state.picture) metrics.push(['画面', `${state.picture.frames.length} 帧 / ${state.picture.parsed.duration.toFixed(3)} s`]);
  if (state.aligned) metrics.push(['备机对齐声轨', `${state.aligned.samples.length} 帧 @ ${state.aligned.rate} Hz`]);
  if (state.conformed) metrics.push(['画面声轨', `${state.conformed.frames} 帧 @ ${state.conformed.rate} Hz`]);
  el.metrics.replaceChildren(...metrics.flatMap(([label, value]) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label; dd.textContent = value; return [dt, dd];
  }));

  el.markList.replaceChildren(...Array.from({ length: Math.max(state.pictureMarks.length, state.hostMarks.length) }, (_, index) => {
    const li = document.createElement('li');
    const picture = state.pictureMarks[index], host = state.hostMarks[index];
    li.textContent = `拍板 ${index + 1}：画面 ${picture != null ? picture.toFixed(3) : '—'} s / 主机 ${host != null ? host.toFixed(3) : '—'} s`;
    return li;
  }));

  el.clapHint.textContent = state.picture?.parsed.tags.FIELD_SYNC_CLAP_FRAMES
    ? `素材标注拍板帧：${JSON.parse(state.picture.parsed.tags.FIELD_SYNC_CLAP_FRAMES).join('、')}（下标）`
    : '';
  drawTimeline();
  refreshWorkbench();
}

function drawTimeline() {
  const canvas = el.timeline, ctx = canvas.getContext('2d');
  ctx.fillStyle = '#111820'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!state.picture) return;
  const duration = state.picture.parsed.duration;
  ctx.strokeStyle = '#364353'; ctx.fillStyle = '#8e9fb0'; ctx.font = '12px system-ui';
  for (let second = 0; second <= duration; second++) {
    const x = (second / duration) * canvas.width;
    ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, 30); ctx.stroke();
    ctx.fillText(`${second}s`, Math.min(x + 2, canvas.width - 28), 15);
  }
  const claps = state.picture.parsed.tags.FIELD_SYNC_CLAP_FRAMES;
  if (claps) for (const index of JSON.parse(claps)) {
    const frame = state.picture.frames[index];
    if (!frame) continue;
    ctx.fillStyle = '#e8c26a';
    ctx.fillRect((frame.start / duration) * canvas.width, 30, Math.max(2, ((frame.end - frame.start) / duration) * canvas.width), 8);
  }
  for (const [marks, color] of [[state.pictureMarks, '#79dfc2'], [state.hostMarks, '#8eabeb']]) {
    ctx.strokeStyle = color;
    for (const time of marks) {
      const x = (time / duration) * canvas.width;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
  }
}

state.host = state.tracks.reference;
state.audio.setBuffer('host', state.host);
el.hostSeek.max = String(state.host.samples.length / state.host.rate);
setHostPosition(0);
setPlayLabel('idle');
refresh();
say('内置两轨已就绪；可先测量对齐，再载入画面做画声核对。');

window.__desk = {
  state,
  modules: {
    calibration: { calibrationFromValues, calibrationSummary },
    conform: { conformToPicture, hostTimeForPicture },
    wavExport: { encodePcm16Wav, decodePcm16Wav },
    analysis: { synchronize },
  },
  runAnalysis,
  loadUrls,
  setCalibration(pictureFirst, pictureLast, hostFirst, hostLast) {
    state.calibration = calibrationFromValues(pictureFirst, pictureLast, hostFirst, hostLast);
    rebuildConformed();
    refresh();
    return state.calibration;
  },
};
