import { transient } from '../web/core/texture.js';
import { dateToEpochDay, parseDate } from '../web/core/calendar.js';

// Small deterministic hash so a seed changes the whole event layout, not just a
// phase shift. Overflowing multiplication is intentional here.
function hash(value) {
  let x = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

// Deterministic synthetic "scene" audio keyed to absolute epoch seconds. Two
// excerpts covering the same absolute seconds with the same seed share the same
// live sound, including across midnight; different seeds (different takes) do not
// correlate.
export function sceneSignal(absoluteTime, seed = 1) {
  if(absoluteTime < 0) return 0;
  const baseFrequency = 57 + (seed % 7) * 4;
  const base = Math.sin(2 * Math.PI * baseFrequency * absoluteTime) * .012
    + Math.sin(2 * Math.PI * (baseFrequency * 2.7 + seed) * absoluteTime + seed) * .009
    + Math.sin(2 * Math.PI * (baseFrequency * 5.1 + seed * 3) * absoluteTime + seed * 2) * .007;
  const period = .5;
  const nearest = Math.round(absoluteTime / period);
  let sound = 0;
  for(const k of [nearest - 1, nearest, nearest + 1]) {
    if(k < 0) continue;
    if(Math.floor(hash(k * 131 + seed * 977) * 3) === 0) continue;
    const center = k * period + hash(k * 71 + seed * 53) * .4;
    if(Math.abs(absoluteTime - center) > .18) continue;
    sound += transient(absoluteTime, center, 160 + Math.floor(hash(k * 199 + seed * 31) * 1600));
  }
  return Math.max(-1, Math.min(1, base + sound * .7));
}

// Build a mono track sampled over absolute epoch seconds [start, start+duration).
export function makeTrack({ rate = 8000, start, duration, seed = 1, gain = 1, noise = .004, noiseSeed = 1 }) {
  const frames = Math.round(duration * rate);
  let state = (noiseSeed * 2654435761) % 2147483647 || 1;
  const samples = Float32Array.from({ length: frames }, (_, index) => {
    const time = (index / rate) + start;
    state = (state * 1103515245 + 12345) % 2147483648;
    const jitter = ((state / 2147483648) - .5) * 2 * noise;
    return sceneSignal(time, seed) * gain + jitter;
  });
  return { rate, channels: 1, samples };
}

// Absolute epoch second of a local date + time-of-day reading.
export function absoluteStart(date, startOfDay) {
  const parsed = parseDate(date);
  return (parsed ? dateToEpochDay(parsed) * 86400 : 0) + startOfDay;
}

// Assemble a normalized recording descriptor. `startOfDay` is the BWF
// first-sample-of-local-midnight frame count; the audio is generated on the same
// absolute timeline (date + startOfDay) so overlapping excerpts share live sound.
export function makeRecording({ id, name, role, date, startOfDay, track, rate = 8000, duration = 12, seed = 1, gain = 1 }) {
  const parsed = parseDate(date);
  const source = track ?? makeTrack({ rate, start: absoluteStart(date, startOfDay), duration, seed, gain });
  const timeReference = Math.round(startOfDay * source.rate);
  return {
    id, name, role,
    rate: source.rate, channels: source.channels, frames: source.samples.length,
    duration: source.samples.length / source.rate,
    samples: source.samples,
    bext: {
      description: name,
      originatorReference: id,
      date,
      timeReference,
      version: 1
    },
    dateText: date,
    date: parsed,
    timeReference,
    startOfDay,
    timeText: null,
    timeOfDay: null,
    issues: []
  };
}
