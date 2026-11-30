// Builds the verification clip and the two aligned recordings used by the
// audio-conform workflow and its tests.
//
// The silent picture is encoded with WebCodecs (VP8) in headless Chromium and
// muxed by tools/ebml.mjs into a variable-frame-rate WebM: each frame's
// presentation start is its block timestamp, the last frame's end is the
// Segment Duration. Only one video track is written; there is no audio track.
//
// Usage: node tools/make-media.mjs [--chromium /path/to/chrome]
//
// Picture timeline (starts at zero):
//   clap 1 frame starts at 1.00 s and holds 80 ms
//   clap 2 frame starts at 9.00 s and holds 40 ms
//   held frames start at 3.20 s and 6.12 s (80 ms each)
//   last frame ends at 10.04 s
// Host (reference) recording: claps at 0.48 s and 8.64 s, covered [0, 10) s
// Backup (recording) recording: covered [0.2, 9.2) host s (ends before the
// host does) and running on a slightly different clock.

import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { withPage } from './browser.mjs';
import { buildWebm } from './ebml.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const assetDir = join(root, 'web', 'assets');

const FPS = 25;
const GRID_MS = 1000 / FPS;
const WIDTH = 320;
const HEIGHT = 180;

export const SCENE = {
  pictureEnd: 10.04,
  claps: [
    { start: 1.0, hold: 0.08 },
    { start: 9.0, hold: 0.04 },
  ],
  held: [3.2, 6.12],
  host: { start: 0, end: 10, claps: [0.48, 8.64] },
  // Backup device time = deviceOffset + deviceScale * host time, file spans
  // [0, fileEnd) seconds, so its audio coverage is host [0.2, 9.2).
  backup: { fileEnd: 9.4, deviceOffset: 0.104, deviceScale: 1.0017, hostStart: 0.2, hostEnd: 9.2 },
};

const hostFromPicture = (picture) => (picture - SCENE.pictureOffset) / SCENE.pictureRatio;

// Frame schedule: a frame may occupy more than its 40 ms grid slot (the two
// clap frames and two "held" frames), which shifts every later start. That is
// what makes the file variable-frame-rate.
export function buildSchedule() {
  const endMs = Math.round(SCENE.pictureEnd * 1000);
  const longAt = new Map();
  for (const clap of SCENE.claps) longAt.set(Math.round(clap.start * 1000 / GRID_MS), clap.hold * 1000);
  for (const held of SCENE.held) longAt.set(Math.round(held * 1000 / GRID_MS), 80);
  const frames = [];
  let startMs = 0;
  while (startMs < endMs) {
    let duration = GRID_MS;
    const key = Math.round(startMs / GRID_MS);
    if (longAt.has(key)) duration = longAt.get(key);
    duration = Math.min(duration, endMs - startMs);
    frames.push({ index: frames.length, startMs, endMs: startMs + duration });
    startMs += duration;
  }
  return frames;
}

export const SCHEDULE = buildSchedule();

const findIndex = (time) => SCHEDULE.findIndex((frame) => Math.abs(frame.startMs - time * 1000) < 1e-6);
export const CLAP_INDICES = SCENE.claps.map((clap) => findIndex(clap.start));
export const HELD_INDICES = SCENE.held.map(findIndex);

// Calibration truth: picture = offset + ratio * host.
// Both clap pairs share one affine map because the fixture is built from it.
export const PICTURE_OFFSET = 1.0 - (8.0 / 8.16) * 0.48;
export const PICTURE_RATIO = 8.0 / 8.16;
SCENE.pictureOffset = PICTURE_OFFSET;
SCENE.pictureRatio = PICTURE_RATIO;

export const LANDMARKS = SCENE.held.map((picture) => ({ picture, host: hostFromPicture(picture) }));

function chromiumPath() {
  const flag = process.argv.indexOf('--chromium');
  if (flag > -1) return process.argv[flag + 1];
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = join(homedir(), '.cache', 'ms-playwright');
  for (const candidate of [
    join(base, 'chromium_headless_shell-1194', 'chrome-linux', 'headless_shell'),
    join(base, 'chromium-1194', 'chrome-linux', 'chrome'),
  ]) if (existsSync(candidate)) return candidate;
  return null;
}

async function encodeFrames(schedule) {
  const executablePath = chromiumPath();
  if (!executablePath) throw new Error('Chromium not found; pass --chromium /path/to/chrome');
  const result = await withPage(`(${renderFrames.toString()})(${JSON.stringify({
    schedule: schedule.map(({ startMs }) => ({ startMs })),
    width: WIDTH, height: HEIGHT,
    claps: CLAP_INDICES, held: HELD_INDICES,
  })})`, { executablePath });
  return result;
}

// Runs inside the browser. Must be self-contained.
async function renderFrames({ schedule, width, height, claps, held }) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  const clapSet = new Set(claps), heldSet = new Set(held);
  const output = [];
  let failure = null;
  const encoder = new VideoEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      output.push({ startMs: Math.round(chunk.timestamp / 1000), keyframe: chunk.type === 'key', data: Array.from(data) });
    },
    error: (error) => { failure = error; },
  });
  encoder.configure({ codec: 'vp8', width, height, bitrate: 400_000, latencyMode: 'quality' });
  for (const [position, frame] of schedule.entries()) {
    const isClap = clapSet.has(position);
    const isHeld = heldSet.has(position);
    ctx.fillStyle = isClap ? '#dff0ff' : '#1a232d';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = isClap ? '#0a1520' : '#283847';
    ctx.lineWidth = 2;
    for (let x = 0; x < width; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke(); }
    ctx.fillStyle = isClap ? '#0a1520' : isHeld ? '#e8c26a' : '#79dfc2';
    ctx.font = 'bold 88px "DejaVu Sans Mono", monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(position).padStart(4, '0'), width / 2, height / 2);
    ctx.font = 'bold 20px "DejaVu Sans", sans-serif';
    ctx.fillStyle = isClap ? '#0a1520' : '#b5c2ce';
    ctx.fillText(`${(frame.startMs / 1000).toFixed(2)}s`, width / 2, height - 26);
    if (isClap) {
      ctx.fillStyle = '#e8c26a';
      ctx.fillRect(0, 0, width, 16);
      ctx.fillRect(0, height - 16, width, 16);
      ctx.fillStyle = '#0a1520';
      ctx.font = 'bold 22px "DejaVu Sans", sans-serif';
      ctx.fillText('CLAP', width / 2, 38);
    }
    const videoFrame = new VideoFrame(canvas, { timestamp: Math.round(frame.startMs * 1000) });
    encoder.encode(videoFrame, { keyFrame: position % 25 === 0 });
    videoFrame.close();
    if (position % 20 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  return output;
}

// ---------------------------------------------------------------------------
// Audio material.
// ---------------------------------------------------------------------------
const SAMPLE_RATE = 48000;

function tone(time, at, hz, length, level) {
  const t = time - at;
  if (t < 0 || t > length) return 0;
  const fade = Math.min(1, t / 0.004, (length - t) / 0.004);
  return Math.sin(2 * Math.PI * hz * t) * level * fade;
}

function clap(time, at, level) {
  const t = time - at;
  if (t < 0 || t > 0.035) return 0;
  return Math.sin(2 * Math.PI * 1970 * t) * Math.exp(-t * 240) * level;
}

function hostSignal(time) {
  if (time < SCENE.host.start || time >= SCENE.host.end) return 0;
  return clap(time, 0.48, 0.6) + clap(time, 8.64, 0.6)
    + tone(time, 2.4, 300, 0.22, 0.16)
    + tone(time, 7.1, 440, 0.32, 0.16)
    + tone(time, LANDMARKS[0].host, 660, 0.12, 0.18)
    + tone(time, LANDMARKS[1].host, 880, 0.12, 0.18);
}

function writeWav(path, rate, count, sampleAt) {
  const buffer = new ArrayBuffer(44 + count * 2);
  const view = new DataView(buffer);
  const tag = (at, text) => { for (let i = 0; i < 4; i++) view.setUint8(at + i, text.charCodeAt(i)); };
  tag(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, 'data'); view.setUint32(40, count * 2, true);
  for (let index = 0; index < count; index++) {
    const value = Math.max(-1, Math.min(1, sampleAt(index)));
    view.setInt16(44 + index * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  }
  writeFileSync(path, Buffer.from(buffer));
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(assetDir, { recursive: true });
  const encoded = await encodeFrames(SCHEDULE);
  if (encoded.length !== SCHEDULE.length) throw new Error(`encoder produced ${encoded.length} of ${SCHEDULE.length} frames`);

  const clipPath = join(assetDir, 'clap-take.webm');
  writeFileSync(clipPath, buildWebm({
    width: WIDTH, height: HEIGHT, durationMs: Math.round(SCENE.pictureEnd * 1000),
    frames: encoded.map((frame) => ({ startMs: frame.startMs, keyframe: frame.keyframe, data: new Uint8Array(frame.data) })),
    tags: {
      FIELD_SYNC_PICTURE_END: String(SCENE.pictureEnd),
      FIELD_SYNC_CLAP_FRAMES: JSON.stringify(CLAP_INDICES),
      FIELD_SYNC_FRAME_TABLE: JSON.stringify(SCHEDULE.map((frame) => [frame.startMs, frame.endMs])),
    },
  }));

  writeWav(join(assetDir, 'host.wav'), SAMPLE_RATE, SCENE.host.end * SAMPLE_RATE,
    (index) => hostSignal(index / SAMPLE_RATE));
  writeWav(join(assetDir, 'backup.wav'), SAMPLE_RATE, Math.round(SCENE.backup.fileEnd * SAMPLE_RATE),
    (index) => {
      const hostTime = (index / SAMPLE_RATE - SCENE.backup.deviceOffset) / SCENE.backup.deviceScale;
      if (hostTime < SCENE.backup.hostStart || hostTime >= SCENE.backup.hostEnd) return 0;
      return hostSignal(hostTime);
    });

  writeFileSync(join(root, 'tests', 'clip-frames.json'), JSON.stringify({
    pictureEnd: SCENE.pictureEnd,
    fps: FPS,
    claps: SCENE.claps,
    held: SCENE.held,
    landmarks: LANDMARKS,
    host: SCENE.host,
    backup: SCENE.backup,
    pictureOffset: PICTURE_OFFSET,
    pictureRatio: PICTURE_RATIO,
    clapIndices: CLAP_INDICES,
    heldIndices: HELD_INDICES,
    frames: SCHEDULE,
  }, null, 1));

  console.log(`wrote ${clipPath}: ${encoded.length} frames, picture ends at ${SCENE.pictureEnd}s`);
  console.log(`clap frames: ${CLAP_INDICES.join(', ')}; held frames: ${HELD_INDICES.join(', ')}`);
  console.log(`landmark host times: ${LANDMARKS.map((m) => m.host.toFixed(4)).join(', ')}`);
  console.log(`wrote host.wav and backup.wav`);
}
