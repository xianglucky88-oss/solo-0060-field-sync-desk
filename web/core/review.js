// Picture review controller.
//
// Pure policy (no DOM, no real audio): it decides which frame is presented
// for a time, orders scrub commits so only the last of several quick drops is
// accepted, stays silent while locating, and continues from the paused
// position on resume.
//
// The audio object it drives has:
//   playAt(seconds) -> Promise   start at a picture-timeline position
//   pause() -> seconds           stop and report the position reached
//   stop()                       stop (stays silent)
//   currentTime() -> seconds     position currently being heard

import { frameAt } from './webm.js';

export const SETTLE_MS = 110;

const timingNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function createReview({
  frames,
  duration,
  audio,
  onFrame = () => {},
  onMode = () => {},
  onError = () => {},
  settleMs = SETTLE_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (handle) => clearTimeout(handle),
  raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16)),
  caf = (handle) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(handle) : clearTimeout(handle)),
}) {
  if (!frames || !frames.length) throw new Error('需要先载入画面。');
  const end = Number.isFinite(duration) ? duration : frames[frames.length - 1].end;

  let mode = 'idle';         // idle | locating | playing | paused
  let token = 0;             // newest pointer gesture wins
  let position = 0;
  let stoppedAt = null;      // exact picture time reached on pause
  let pending = null;
  let lastIndex = -1;
  let tickHandle = null;
  const log = [];

  const frameFor = (time) => {
    const bounded = Math.max(0, Math.min(end - 1e-9, time));
    return frameAt(frames, bounded) || frames[frames.length - 1];
  };

  function emit(kind, frame, extra = {}) {
    const entry = { kind, frameIndex: frame.index, frameStart: frame.start, frameEnd: frame.end, hold: frame.end - frame.start, token, at: timingNow(), ...extra };
    log.push(entry);
    if (log.length > 4096) log.splice(0, log.length - 4096);
    return entry;
  }

  function setMode(next) {
    if (next === mode) return;
    mode = next;
    onMode(mode);
  }

  function show(time, kind, extra = {}) {
    const frame = frameFor(time);
    position = frame.start;
    if (frame.index !== lastIndex) {
      lastIndex = frame.index;
      onFrame(frame, kind);
    }
    emit(kind, frame, extra);
    return frame;
  }

  function clearPending() {
    if (pending != null) { clearTimer(pending); pending = null; }
  }

  function stopTick() { if (tickHandle != null) { caf(tickHandle); tickHandle = null; } }
  function startTick() { stopTick(); tickHandle = raf(tick); }

  function tick() {
    tickHandle = null;
    if (mode !== 'playing') return;
    const time = audio.currentTime();
    if (time >= end) {
      audio.stop();
      position = end;
      stoppedAt = end;
      setMode('paused');
      return;
    }
    const frame = frameFor(time);
    if (frame.index !== lastIndex) {
      lastIndex = frame.index;
      position = frame.start;
      emit('play', frame, { audioTime: time });
      onFrame(frame, 'play');
    }
    tickHandle = raf(tick);
  }

  /** Pointer motion while dragging: show the frame, stay silent. */
  function locating(time) {
    token++;
    clearPending();
    audio.stop();
    setMode('locating');
    return show(time, 'locating');
  }

  /**
   * Pointer release. Keep the frame containing the drop, stay silent, and
   * commit the sound at that frame's presentation start once the pointer
   * settles. A later gesture bumps the token and cancels this commit.
   */
  function drop(time) {
    const myToken = ++token;
    clearPending();
    audio.stop();
    const frame = show(time, 'drop');
    setMode('locating');
    pending = setTimer(() => {
      pending = null;
      if (myToken !== token) return;
      commit(frame, myToken).catch(onError);
    }, settleMs);
    return { token: myToken, frame };
  }

  async function commit(frame, myToken) {
    if (myToken !== token) return null;
    await audio.playAt(frame.start);
    if (myToken !== token) { audio.stop(); return null; }
    emit('commit', frame, { anchor: frame.start });
    // If the audio engine had nothing to play (e.g. not yet calibrated), do not
    // spin the frame loop; just rest at the frame.
    if (typeof audio.isPlaying === 'function' && !audio.isPlaying()) {
      position = frame.start;
      stoppedAt = frame.start;
      setMode('paused');
      return frame;
    }
    setMode('playing');
    startTick();
    return frame;
  }

  /** Immediate audition of a picture time (buttons and tests). */
  async function audition(time) {
    clearPending();
    token++;
    const frame = show(time, 'audition');
    await audio.playAt(frame.start);
    if (typeof audio.isPlaying === 'function' && !audio.isPlaying()) {
      position = frame.start;
      stoppedAt = frame.start;
      setMode('paused');
      return frame;
    }
    setMode('playing');
    startTick();
    return frame;
  }

  async function play() {
    clearPending();
    token++;
    let from = stoppedAt != null ? stoppedAt : position;
    if (from >= end) from = 0;   // replay from the top after reaching the end
    await audio.playAt(from);
    if (typeof audio.isPlaying === 'function' && !audio.isPlaying()) {
      stoppedAt = from;
      position = from;
      setMode('paused');
      return from;
    }
    stoppedAt = null;
    setMode('playing');
    startTick();
    return from;
  }

  function pause() {
    if (mode !== 'playing') return position;
    const time = audio.pause();
    stopTick();
    stoppedAt = time;
    position = time;
    setMode('paused');
    return time;
  }

  /** Resume continues from where pause stopped, not from the last frame start. */
  const resume = () => play();

  function stop() {
    clearPending();
    token++;
    stopTick();
    audio.stop();
    stoppedAt = null;
    setMode('idle');
  }

  return {
    frames,
    duration: end,
    get mode() { return mode; },
    get position() { return position; },
    get token() { return token; },
    get log() { return log; },
    get lastIndex() { return lastIndex; },
    locating, drop, audition, play, pause, resume, stop, show,
    setPosition(time) { position = time; },
  };
}
