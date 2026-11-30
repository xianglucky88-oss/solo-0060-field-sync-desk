// Node-side checks for the pure modules: WebM parsing, frame lookup,
// calibration, conforming, review policy (with a fake audio clock), and the
// picture-zero WAV export. Runs without a browser.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

import { parseWebm, frameAt } from '../web/core/webm.js';
import { calibrationFromValues, calibrationSummary } from '../web/core/calibration.js';
import { conformToPicture, hostTimeForPicture, pictureAudioFrames } from '../web/core/conform.js';
import { createReview } from '../web/core/review.js';
import { encodePcm16Wav, decodePcm16Wav } from '../web/core/wav-export.js';
import { decodeWav } from '../web/core/decode.js';
import { synchronize } from '../web/core/analysis.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const fixture = JSON.parse(readFileSync(join(root, 'tests', 'clip-frames.json'), 'utf8'));
let passed = 0;
const ok = (condition, text) => { assert.ok(condition, text); passed++; console.log(`  ok  ${text}`); };

// ---------------------------------------------------------------------------
console.log('picture: WebM structure');
const webmBytes = new Uint8Array(readFileSync(join(root, 'web', 'assets', 'clap-take.webm')));
const picture = parseWebm(webmBytes);
ok(picture.frames.length === fixture.frames.length, `${fixture.frames.length} frames parsed`);
ok(picture.frames[0].startMs === 0, 'picture starts at zero');
ok(picture.tracks.length === 1 && picture.tracks[0].type === 1, 'exactly one video track');
ok(picture.tracks.every((track) => track.type !== 2), 'no audio track');
ok(Math.abs(picture.duration - fixture.pictureEnd) < 1e-9, `last frame ends at ${fixture.pictureEnd} s`);
for (const [index, start, end] of fixture.frames.map((f) => [f.index, f.startMs, f.endMs])) {
  const frame = picture.frames[index];
  assert.equal(frame.startMs, start, `frame ${index} start`);
  assert.equal(frame.endMs, end, `frame ${index} end`);
}
passed++; console.log('  ok  every frame presentation start and end matches the source table');

const frameFor = (time) => frameAt(picture.frames, time);
ok(frameFor(3.25).startMs === 3200, '3.25 s lands in the 3.20 s frame');
ok(frameFor(6.19).startMs === 6120, '6.19 s lands in the 6.12 s frame');
ok(frameFor(1.0).startMs === 1000, '1.00 s is the first clap frame');

// ---------------------------------------------------------------------------
console.log('calibration: offset and whole-reel rate');
const calibration = calibrationFromValues(fixture.claps[0].start, fixture.claps[1].start, ...fixture.host.claps);
const summary = calibrationSummary(calibration);
ok(Math.abs(calibration.offset - fixture.pictureOffset) < 1e-9, `offset ${summary.offsetMs.toFixed(3)} ms matches the truth`);
ok(Math.abs(calibration.ratio - fixture.pictureRatio) < 1e-9, `rate ${summary.ratePpm.toFixed(2)} ppm matches the truth`);
ok(Math.abs(hostTimeForPicture(calibration, 1.0) - 0.48) < 1e-9, 'picture 1.00 s maps to host 0.48 s');
ok(Math.abs(hostTimeForPicture(calibration, 9.0) - 8.64) < 1e-9, 'picture 9.00 s maps to host 8.64 s');
assert.throws(() => calibrationFromValues(1.0, 1.1, 0.48, 1.0), /至少相隔/);
assert.throws(() => calibrationFromValues(1.0, 9.0, 0.48, 0.5), /至少相隔/);
passed++; console.log('  ok  bad mark pairs are rejected');

// ---------------------------------------------------------------------------
console.log('workbench: existing host-zero alignment still works');
const host = decodeWav(readFileSync(join(root, 'web', 'assets', 'host.wav')).buffer.slice(0));
const backup = decodeWav(readFileSync(join(root, 'web', 'assets', 'backup.wav')).buffer.slice(0));
const result = synchronize(host, backup, { first: 0.48, last: 8.64, radius: 0.24 });
ok(result.aligned.samples.length === host.samples.length, 'aligned backup keeps the host length');
ok(Math.abs(result.clock.offset - 0.104) < 0.01, `aligned offset ${(result.clock.offset * 1000).toFixed(1)} ms near the device offset`);
ok(result.aligned.rate === host.rate, 'aligned track rate is the host rate');

// ---------------------------------------------------------------------------
console.log('conform: picture-timeline audio');
const conformed = conformToPicture({ track: result.aligned, calibration, duration: picture.duration });
ok(conformed.rate === 48000, 'picture audio is 48 kHz');
ok(conformed.frames === 481920, `10.04 s rounds to ${conformed.frames} audio frames`);
const onsetAfter = (samples, from) => {
  for (let index = Math.round(from * 48000); index < samples.length; index++) if (Math.abs(samples[index]) > 0.15) return index / 48000;
  return null;
};
const quietBetween = (samples, from, to) => {
  for (let index = Math.round(from * 48000); index < Math.round(to * 48000); index++) if (Math.abs(samples[index]) > 1e-6) return false;
  return true;
};
ok(Math.abs(onsetAfter(conformed.samples, 0.3) - 1.0) < 0.002, `first clap at ${onsetAfter(conformed.samples, 0.3).toFixed(4)} s`);
ok(Math.abs(onsetAfter(conformed.samples, 8.3) - 9.0) < 0.002, `second clap at ${onsetAfter(conformed.samples, 8.3).toFixed(4)} s`);
ok(quietBetween(conformed.samples, 0, 0.3), 'picture head before backup coverage is silent');
ok(quietBetween(conformed.samples, 9.6, 10.04), 'picture tail after backup coverage is silent');
ok(onsetAfter(conformed.samples, 9.6) === null, 'no valid sound is pulled earlier into the tail');

// Rounding rule: length is the picture end in audio frames, rounded to nearest.
ok(pictureAudioFrames(10.04) === 481920, '10.04 s rounds to 481920 frames');
ok(pictureAudioFrames(10.0) === 480000, '10.00 s gives 480000 frames');
assert.throws(() => pictureAudioFrames(0), /无效/);
passed++; console.log('  ok  picture length rounds to the nearest audio frame');

// A gap in the middle does not move later sound.
{
  const rate = 48000;
  const samples = new Float32Array(rate * 6);
  for (let index = 0; index < rate * 0.1; index++) samples[index] = 0.5;
  for (let index = Math.round(rate * 5); index < rate * 5 + rate * 0.1; index++) samples[index] = 0.5;
  const gap = conformToPicture({ track: { samples, rate }, calibration: { offset: 0, ratio: 1 }, duration: 6 });
  ok(Math.abs(onsetAfter(gap.samples, 0) - 0) < 0.001, 'early burst stays at 0 s');
  ok(Math.abs(onsetAfter(gap.samples, 4) - 5) < 0.001, 'later valid sound stays at 5 s');
  ok(quietBetween(gap.samples, 0.2, 4.9), 'the uncovered stretch stays silent');
}

// A picture that starts before the backup coverage writes leading zeros and
// keeps later sound at its true position.
{
  const rate = 48000;
  const samples = new Float32Array(rate * 4);
  for (let index = Math.round(rate * 1); index < rate * 1 + rate * 0.1; index++) samples[index] = 0.5;
  const leading = conformToPicture({ track: { samples, rate }, calibration: { offset: 4, ratio: 1 }, duration: 6 });
  ok(quietBetween(leading.samples, 0, 4.9), 'picture before the backup coverage is zero');
  ok(Math.abs(onsetAfter(leading.samples, 4.9) - 5) < 0.001, 'the burst keeps its position after the leading gap');
}

// ---------------------------------------------------------------------------
console.log('export: picture-zero WAV');
const wav = encodePcm16Wav(conformed);
const reread = decodePcm16Wav(wav);
ok(reread.rate === 48000 && reread.samples.length === 481920, 'WAV round-trips at 481920 frames');
ok(Math.abs(onsetAfter(reread.samples, 0.3) - 1.0) < 0.002, 'exported first clap at 1.00 s');
ok(Math.abs(onsetAfter(reread.samples, 8.3) - 9.0) < 0.002, 'exported second clap at 9.00 s');
ok(quietBetween(reread.samples, 0, 0.3), 'exported head is zero');
ok(quietBetween(reread.samples, 9.6, 10.04), 'exported tail is zero');

// ---------------------------------------------------------------------------
console.log('review policy: scrub, settle, pause/resume');
function fakeAudio() {
  let time = 0, playing = false, starts = [];
  return {
    playAt(seconds) { time = seconds; playing = true; starts.push(seconds); return Promise.resolve(); },
    pause() { playing = false; return time; },
    stop() { playing = false; },
    currentTime() { return time; },
    get starts() { return starts; },
    get playing() { return playing; },
    advance(seconds) { time += seconds; },
  };
}
const timers = [];
const review = createReview({
  frames: picture.frames,
  duration: picture.duration,
  audio: fakeAudio(),
  setTimer: (fn, ms) => { const handle = { fn, ms, cancelled: false }; timers.push(handle); return handle; },
  clearTimer: (handle) => { handle.cancelled = true; },
  raf: () => 0,
  caf: () => {},
});
const audio = review.audio;
void audio;

// Two quick drops: 3.25 then 6.19 (the second before the first settles).
review.locating(3.25);
review.drop(3.25);
const first = timers.at(-1);
review.locating(6.19);
review.drop(6.19);
const second = timers.at(-1);
ok(first.cancelled, 'the first drop commit is cancelled by the second drag');
ok(!second.cancelled, 'the last drop is kept');
// Run the surviving timer.
timers.filter((timer) => !timer.cancelled).forEach((timer) => timer.fn());
await Promise.resolve();
const commits = review.log.filter((entry) => entry.kind === 'commit');
ok(commits.length === 1, 'only one commit happens');
ok(commits[0].frameStart === 6.12, 'the committed frame is the 6.12 s frame');
ok(commits[0].anchor === 6.12, 'sound starts at the frame presentation start');

// Pause then resume continues from the paused position.
const transportAudio = fakeAudio();
const transport = createReview({ frames: picture.frames, duration: picture.duration, audio: transportAudio, raf: () => 0, caf: () => {} });
await transport.audition(1.0);
transportAudio.advance(0.25);
const paused = transport.pause();
ok(Math.abs(paused - 1.25) < 1e-9, `pause reports ${paused.toFixed(3)} s`);
transportAudio.starts.length = 0;
await transport.resume();
ok(transportAudio.starts.length === 1 && Math.abs(transportAudio.starts[0] - paused) < 1e-9, 'resume starts exactly at the paused position');

// Locating is silent: no start until the settle commit runs.
const quietAudio = fakeAudio();
const quiet = createReview({ frames: picture.frames, duration: picture.duration, audio: quietAudio, raf: () => 0, caf: () => {}, setTimer: () => 1, clearTimer: () => {} });
quiet.locating(3.25);
quiet.drop(3.25);
ok(quietAudio.starts.length === 0, 'no sound starts while locating');

console.log(`\n${passed} checks passed`);
