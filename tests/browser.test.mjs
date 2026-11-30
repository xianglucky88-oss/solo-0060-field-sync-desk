// End-to-end test in real headless Chromium, using the CDP helper (no
// Playwright). Loads the actual page over HTTP, decodes the real WebM with
// WebCodecs, runs the real AudioContext, and checks acceptance points against
// the fixture's known frame table.

import { readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { openBrowser } from '../tools/browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const fixture = JSON.parse(readFileSync(join(root, 'tests', 'clip-frames.json'), 'utf8'));

const PORT = 8199;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: join(root, 'web'), stdio: 'ignore' });
await new Promise((resolve) => setTimeout(resolve, 700));

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    join(homedir(), '.cache', 'ms-playwright', 'chromium_headless_shell-1194', 'chrome-linux', 'headless_shell'),
    join(homedir(), '.cache', 'ms-playwright', 'chromium-1194', 'chrome-linux', 'chrome'),
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome-stable',
  ].filter(Boolean);
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  throw new Error('no Chromium found; set CHROME_PATH');
}
const executablePath = findChrome();

let passed = 0;
const ok = (condition, text) => {
  if (!condition) throw new Error(`FAIL: ${text}`);
  passed++; console.log(`  ok  ${text}`);
};

const browser = await openBrowser({
  executablePath,
  url: `http://127.0.0.1:${PORT}/`,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});

try {
  const evaluate = browser.evaluate;
  await evaluate(`(async () => { while (!window.__desk) await new Promise(r => setTimeout(r, 20)); return true; })()`);

  console.log('load: media through the page');
  await evaluate(`window.__desk.loadUrls({ picture: '/assets/clap-take.webm', host: '/assets/host.wav', recording: '/assets/backup.wav' })`);
  // Set the workbench anchors to the fixture's two claps.
  await evaluate(`(() => {
    document.getElementById('first').value = ${fixture.host.claps[0]};
    document.getElementById('last').value = ${fixture.host.claps[1]};
    return true;
  })()`);
  const picture = await evaluate(`({ frames: window.__desk.state.picture.frames.length, duration: window.__desk.state.picture.parsed.duration })`);
  ok(picture.frames === fixture.frames.length, `picture has ${picture.frames} frames`);
  ok(Math.abs(picture.duration - fixture.pictureEnd) < 1e-6, `picture ends at ${fixture.pictureEnd} s`);

  await evaluate(`window.__desk.runAnalysis()`);
  const aligned = await evaluate(`({ length: window.__desk.state.result?.aligned.samples.length ?? 0 })`);
  ok(aligned.length === 480000, 'workbench alignment still produces the host-length track');

  console.log('calibrate + conform');
  await evaluate(`window.__desk.setCalibration(${fixture.claps[0].start}, ${fixture.claps[1].start}, ${fixture.host.claps[0]}, ${fixture.host.claps[1]})`);
  const conformed = await evaluate(`({ frames: window.__desk.state.conformed.frames, rate: window.__desk.state.conformed.rate, seconds: window.__desk.state.audio.durationOf('picture') })`);
  ok(conformed.rate === 48000 && conformed.frames === 481920, 'conformed picture sound is 481920 frames at 48 kHz');
  ok(Math.abs(conformed.seconds - 10.04) < 0.001, 'audio buffer length follows the picture end');

  // --- frame-locked presentation during playback ---------------------------
  console.log('playback: presented frames match the audio clock');
  const playback = await evaluate(`(async () => {
    const desk = window.__desk, review = desk.state.review, audio = desk.state.audio;
    const shown = [];
    const original = desk.state.view.show.bind(desk.state.view);
    desk.state.view.show = async (frame) => { shown.push(frame.index); return original(frame); };
    review.log.length = 0;
    await review.audition(0);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    review.stop();
    desk.state.view.show = original;
    return { plays: review.log.filter((e) => e.kind === 'play').map((e) => ({ index: e.frameIndex, start: e.frameStart, audio: e.audioTime })), shown };
  })()`);
  ok(playback.plays.length > 10, `played ${playback.plays.length} frames in ~1.2 s`);
  ok(playback.plays.every((entry, index, list) => index === 0 || entry.index > list[index - 1].index), 'played frame indexes advance');
  const maxDrift = Math.max(...playback.plays.map((entry) => Math.abs(entry.audio - entry.start)));
  ok(maxDrift < 0.06, `each frame was presented within ${(maxDrift * 1000).toFixed(1)} ms of its start time`);
  ok(playback.plays.every((entry) => playback.shown.includes(entry.index)), 'every presented frame was actually drawn');
  // VFR: consecutive frames have differing holds somewhere.
  const vfr = await evaluate(`(() => {
    const starts = window.__desk.state.picture.frames.map((f) => f.startMs);
    const holds = new Set();
    for (let i = 1; i < starts.length; i++) holds.add(starts[i] - starts[i - 1]);
    return holds.size;
  })()`);
  ok(vfr > 1, `frame holds vary (${vfr} distinct intervals) — the clip really is VFR`);

  // --- two quick drags ----------------------------------------------------
  console.log('scrub: two quick drags, only the last is auditioned');
  const scrub = await evaluate(`(async () => {
    const desk = window.__desk, review = desk.state.review, audio = desk.state.audio;
    const starts = [];
    const original = audio.playAt.bind(audio);
    audio.playAt = async (name, time) => { starts.push({ name, time }); return original(name, time); };
    review.log.length = 0;
    review.locating(3.25); review.drop(3.25);
    await new Promise((r) => setTimeout(r, 30));
    review.locating(6.19); review.drop(6.19);
    await new Promise((r) => setTimeout(r, 400));
    review.stop();
    audio.playAt = original;
    return {
      commits: review.log.filter((e) => e.kind === 'commit').map((e) => ({ start: e.frameStart, anchor: e.anchor })),
      tried3_20: review.log.some((e) => e.kind === 'drop' && Math.abs(e.frameStart - 3.2) < 1e-6),
      starts: starts.filter((s) => s.name === 'picture').map((s) => s.time),
    };
  })()`);
  ok(scrub.tried3_20, 'the 3.20 s frame was actually seen during the first drag');
  ok(scrub.commits.length === 1, `exactly one commit (${scrub.commits.length})`);
  ok(Math.abs(scrub.commits[0].start - 6.12) < 1e-9, 'the commit is the 6.12 s frame');
  ok(scrub.starts.length === 1 && Math.abs(scrub.starts[0] - 6.12) < 1e-9, 'sound starts at 6.12 s, not at either drop time');

  // --- locating is silent -------------------------------------------------
  console.log('locating: silent until settle');
  const silent = await evaluate(`(async () => {
    const review = window.__desk.state.review, audio = window.__desk.state.audio;
    review.locating(3.25); review.locating(4.0);
    let sounding = audio.isPlaying();
    await new Promise((r) => setTimeout(r, 50));
    sounding = sounding || audio.isPlaying();
    review.stop();
    return sounding;
  })()`);
  ok(silent === false, 'no sound while locating');

  // --- single drag: presented frame is the one under the drop --------------
  console.log('scrub: single drag presents and commits the drop frame');
  const single = await evaluate(`(async () => {
    const review = window.__desk.state.review, audio = window.__desk.state.audio;
    const starts = [];
    const original = audio.playAt.bind(audio);
    audio.playAt = async (name, time) => { starts.push(time); return original(name, time); };
    review.log.length = 0;
    review.locating(3.25); review.drop(3.25);
    await new Promise((r) => setTimeout(r, 350));
    review.stop();
    audio.playAt = original;
    return {
      located: review.log.filter((e) => e.kind === 'locating').map((e) => e.frameStart),
      commits: review.log.filter((e) => e.kind === 'commit').map((e) => e.frameStart),
      starts,
    };
  })()`);
  ok(single.located.includes(3.2), 'locating presented the 3.20 s frame for a 3.25 s drop');
  ok(single.commits.length === 1 && Math.abs(single.commits[0] - 3.2) < 1e-9, 'single drag commits the 3.20 s frame');
  ok(single.starts.length === 1 && Math.abs(single.starts[0] - 3.2) < 1e-9, 'single drag sound starts at 3.20 s');

  // --- drag to 3.25 and 6.19: distinct sounds, no bleed --------------------
  console.log('scrub: distinct landmark sounds, no bleed between positions');
  const landmarks = await evaluate(`(async () => {
    const desk = window.__desk, review = desk.state.review, audio = desk.state.audio;
    const samples = desk.state.conformed.samples;
    // Dominant frequency in a 90 ms window of the conformed sound at a picture time.
    const dominant = (time) => {
      const start = Math.round(time * 48000), size = 4096;
      let best = 0, bestPower = -1;
      for (let hz = 200; hz <= 1200; hz += 5) {
        let re = 0, im = 0;
        for (let n = 0; n < size; n++) {
          const value = samples[start + n] || 0;
          const angle = 2 * Math.PI * hz * n / 48000;
          re += value * Math.cos(angle); im -= value * Math.sin(angle);
        }
        const power = re * re + im * im;
        if (power > bestPower) { bestPower = power; best = hz; }
      }
      return best;
    };
    const at3_2 = dominant(3.2);
    const at6_12 = dominant(6.12);
    // Sort the starts each drag produced to see only one start per gesture.
    const starts = [];
    const original = audio.playAt.bind(audio);
    audio.playAt = async (name, time) => { starts.push(time); return original(name, time); };
    review.locating(3.25); review.drop(3.25);
    await new Promise((r) => setTimeout(r, 200));
    const afterFirst = starts.slice();
    review.locating(6.19); review.drop(6.19);
    await new Promise((r) => setTimeout(r, 200));
    review.stop();
    audio.playAt = original;
    return { at3_2, at6_12, afterFirst, all: starts };
  })()`);
  ok(Math.abs(landmarks.at3_2 - 660) < 30, `3.20 s frame carries the 660 Hz landmark (found ${landmarks.at3_2} Hz)`);
  ok(Math.abs(landmarks.at6_12 - 880) < 30, `6.12 s frame carries the 880 Hz landmark (found ${landmarks.at6_12} Hz)`);
  ok(landmarks.at3_2 !== landmarks.at6_12, 'the two positions have distinguishable sounds');
  ok(landmarks.afterFirst.length === 1 && Math.abs(landmarks.afterFirst[0] - 3.2) < 1e-9, 'the first drag starts only at 3.20 s');
  ok(landmarks.all.length === 2 && Math.abs(landmarks.all[1] - 6.12) < 1e-9, 'the second drag starts only at 6.12 s, replacing the first');

  // --- pause then resume --------------------------------------------------
  console.log('transport: pause then resume continues where it stopped');
  const transport = await evaluate(`(async () => {
    const review = window.__desk.state.review, audio = window.__desk.state.audio;
    const starts = [];
    const original = audio.playAt.bind(audio);
    audio.playAt = async (name, time) => { starts.push(time); return original(name, time); };
    await review.audition(1.0);
    await new Promise((r) => setTimeout(r, 260));
    const paused = review.pause();
    await new Promise((r) => setTimeout(r, 150));
    const before = starts.length;
    await review.resume();
    await new Promise((r) => setTimeout(r, 100));
    const resumed = starts.slice(before);
    review.stop();
    audio.playAt = original;
    return { paused, resumed };
  })()`);
  ok(transport.paused > 1.1, `pause stopped at ${transport.paused.toFixed(3)} s`);
  ok(transport.resumed.length === 1 && Math.abs(transport.resumed[0] - transport.paused) < 0.02, `resume continues from ${transport.paused.toFixed(3)} s`);

  // --- audible clap check -------------------------------------------------
  console.log('audible: real sound during playback');
  const audible = await evaluate(`(async () => {
    const review = window.__desk.state.review, audio = window.__desk.state.audio;
    audio.attachAnalyser();
    const an = audio.analyser, data = new Float32Array(an.fftSize);
    const samples = [];
    review.log.length = 0;
    await review.audition(0);
    const start = performance.now();
    while (performance.now() - start < 2400) {
      an.getFloatTimeDomainData(data);
      let peak = 0; for (const value of data) peak = Math.max(peak, Math.abs(value));
      samples.push({ audio: audio.currentTime(), peak });
      await new Promise((r) => setTimeout(r, 8));
    }
    review.stop();
    const plays = review.log.filter((e) => e.kind === 'play');
    return {
      maxPeak: Math.max(...samples.map((s) => s.peak)),
      loud: samples.filter((s) => s.peak > 0.08).map((s) => s.audio),
      firstClapPlay: plays.filter((e) => e.frameStart >= 0.95 && e.frameStart <= 1.05).map((e) => e.audioTime),
      secondClapPlay: plays.filter((e) => e.frameStart >= 8.95 && e.frameStart <= 9.05).map((e) => e.audioTime),
    };
  })()`);
  ok(audible.maxPeak > 0.08, `real sound peaks at ${audible.maxPeak.toFixed(3)}`);
  // The clap sound is heard within the clap frame's hold after the frame shows.
  const clap1Window = audible.loud.filter((time) => time >= 0.95 && time <= 1.2);
  ok(clap1Window.length > 0, 'clap sound heard around the first visible clap');

  // --- each visible clap is within its hold of the matching backup clap ----
  // Compare the real presented clap-frame audio time against the conformed
  // sound's clap onset (1.00 s and 9.00 s), yielding the offset that the
  // picture and sound actually have.
  console.log('audible: visible claps vs. backup claps');
  const clapMatch = await evaluate(`(async () => {
    const desk = window.__desk, review = desk.state.review, audio = desk.state.audio;
    const samples = desk.state.conformed.samples;
    const onset = (from) => { for (let i = Math.round(from * 48000); i < samples.length; i++) if (Math.abs(samples[i]) > 0.15) return i / 48000; return null; };
    const clapSound1 = onset(0.3), clapSound2 = onset(8.3);
    async function playFrom(time) {
      review.log.length = 0;
      await review.audition(time);
      await new Promise((r) => setTimeout(r, 200));
      review.stop();
      return review.log.filter((e) => e.kind === 'play').map((e) => e.frameStart);
    }
    const firstShown = await playFrom(0.9);
    const secondShown = await playFrom(8.9);
    const firstClapFrame = firstShown.find((s) => Math.abs(s - 1.0) < 1e-6);
    const secondClapFrame = secondShown.find((s) => Math.abs(s - 9.0) < 1e-6);
    return { clapSound1, clapSound2, firstClapFrame, secondClapFrame };
  })()`);
  const hold1 = fixture.claps[0].hold, hold2 = fixture.claps[1].hold;
  ok(Math.abs(clapMatch.firstClapFrame - clapMatch.clapSound1) < hold1,
    `visible clap frame ${clapMatch.firstClapFrame} within ${(hold1 * 1000).toFixed(0)} ms of backup clap ${clapMatch.clapSound1.toFixed(3)}`);
  ok(Math.abs(clapMatch.secondClapFrame - clapMatch.clapSound2) < hold2,
    `visible clap frame ${clapMatch.secondClapFrame} within ${(hold2 * 1000).toFixed(0)} ms of backup clap ${clapMatch.clapSound2.toFixed(3)}`);

  // --- export -------------------------------------------------------------
  console.log('export: picture-zero WAV');
  const exported = await evaluate(`(() => {
    const desk = window.__desk;
    const { conformToPicture } = desk.modules.conform;
    const { encodePcm16Wav, decodePcm16Wav } = desk.modules.wavExport;
    const cal = desk.modules.calibration.calibrationFromValues(1.0, 9.0, 0.48, 8.64);
    const conformed = conformToPicture({ track: desk.state.result.aligned, calibration: cal, duration: desk.state.picture.parsed.duration });
    const decoded = decodePcm16Wav(encodePcm16Wav(conformed));
    const onset = (from) => { for (let i = Math.round(from * 48000); i < decoded.samples.length; i++) if (Math.abs(decoded.samples[i]) > 0.15) return i / 48000; return null; };
    const quiet = (from, to) => { for (let i = Math.round(from * 48000); i < Math.round(to * 48000); i++) if (Math.abs(decoded.samples[i]) > 1e-6) return false; return true; };
    return { frames: decoded.samples.length, clap1: onset(0.3), clap2: onset(8.3), headQuiet: quiet(0, 0.3), tailQuiet: quiet(9.6, 10.04) };
  })()`);
  ok(exported.frames === 481920, `export has ${exported.frames} frames`);
  ok(Math.abs(exported.clap1 - 1.0) < 0.002, `first clap lands at ${exported.clap1.toFixed(4)} s`);
  ok(Math.abs(exported.clap2 - 9.0) < 0.002, `second clap lands at ${exported.clap2.toFixed(4)} s`);
  ok(exported.headQuiet, 'exported head is silent');
  ok(exported.tailQuiet, 'exported tail is silent');

  // --- UI-driven calibration: picture marks + host slider marks -----------
  console.log('ui: calibrate from two mark pairs through the controls');
  const ui = await evaluate(`(async () => {
    const desk = window.__desk;
    const { calibrationSummary } = desk.modules.calibration;
    desk.state.pictureMarks = []; desk.state.hostMarks = []; desk.state.calibration = null;
    // Picture marks: locate each clap frame, then click the mark button.
    for (const time of [1.0, 9.0]) {
      desk.state.review.show(time, 'ui-test');
      await new Promise((r) => setTimeout(r, 30));
      desk.state.drawn = desk.state.review.frames.find((f) => f.start <= time && time < f.end) ?? null;
      document.getElementById('markPicture').click();
    }
    // Host marks: position the host slider, then click the mark button.
    for (const time of [0.48, 8.64]) {
      const seek = document.getElementById('hostSeek');
      seek.value = String(time);
      seek.dispatchEvent(new Event('input'));
      await new Promise((r) => setTimeout(r, 20));
      document.getElementById('markHost').click();
    }
    document.getElementById('calibrate').click();
    const summary = desk.state.calibration ? calibrationSummary(desk.state.calibration) : null;
    return { pictureMarks: desk.state.pictureMarks, hostMarks: desk.state.hostMarks, summary };
  })()`);
  ok(ui.pictureMarks.length === 2 && Math.abs(ui.pictureMarks[0] - 1.0) < 1e-9 && Math.abs(ui.pictureMarks[1] - 9.0) < 1e-9,
    'picture marks land on the 1.00 s and 9.00 s frame starts');
  ok(ui.hostMarks.length === 2 && Math.abs(ui.hostMarks[0] - 0.48) < 1e-9 && Math.abs(ui.hostMarks[1] - 8.64) < 1e-9,
    'host marks land on 0.48 s and 8.64 s');
  ok(ui.summary && Math.abs(ui.summary.offsetMs - fixture.pictureOffset * 1000) < 0.01, `calibrated offset ${ui.summary?.offsetMs.toFixed(3)} ms`);
  ok(ui.summary && Math.abs(ui.summary.ratio - fixture.pictureRatio) < 1e-9, 'calibrated rate matches the truth');

  console.log(`\n${passed} browser checks passed`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
