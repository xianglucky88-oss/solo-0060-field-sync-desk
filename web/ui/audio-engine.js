// Audio engine for the picture review and host marking.
//
// Buffers are addressable by name. The picture review plays a *conformed*
// buffer, already resampled onto the picture clock, so its timeline is the
// picture timeline. The host recording plays on its own timeline for placing
// clap marks.
//
// One AudioContext is the clock. Starting a buffer at timeline `time` maps it
// to `context.currentTime`; seeking stops the running source before starting
// the next, so two quick seeks never overlap.
//
// If the context cannot run (some headless setups), a wall-clock fallback keeps
// frame presentation advancing; the output is then silent.

export function createAudioEngine({ contextFactory } = {}) {
  const factory = contextFactory || (() => new (window.AudioContext || window.webkitAudioContext)());
  let context = null;
  const buffers = new Map();
  let source = null;
  let activeName = null;
  let origin = 0;       // context time that maps to timeline zero
  let lastTime = 0;
  let running = false;
  let wallOrigin = 0;
  let analyser = null;

  function ensureContext() {
    if (!context) context = factory();
    return context;
  }

  async function resume() {
    const ctx = ensureContext();
    if (ctx.state === 'running') return ctx;
    try { await ctx.resume(); } catch { /* fall back to wall clock */ }
    return ctx;
  }

  function setBuffer(name, track) {
    if (!track || !track.samples) { buffers.delete(name); return; }
    const ctx = ensureContext();
    const buffer = ctx.createBuffer(1, Math.max(1, track.samples.length), track.rate);
    if (track.samples.length) buffer.copyToChannel(track.samples, 0);
    buffers.set(name, buffer);
  }

  const has = (name) => buffers.has(name);
  const durationOf = (name) => (buffers.has(name) ? buffers.get(name).duration : 0);

  function stopSource() {
    running = false;
    if (!source) return;
    source.onended = null;
    try { source.stop(); } catch { /* already stopped */ }
    try { source.disconnect(); } catch { /* already disconnected */ }
    source = null;
  }

  function start(name, time, when) {
    const ctx = ensureContext();
    stopSource();
    activeName = name;
    lastTime = time;
    wallOrigin = performance.now() - time * 1000;
    origin = when - time;
    const buffer = buffers.get(name);
    if (!buffer) return { when, origin, silent: true };
    source = ctx.createBufferSource();
    source.buffer = buffer;
    if (analyser) { source.connect(analyser); analyser.connect(ctx.destination); }
    else source.connect(ctx.destination);
    if (time < buffer.duration) {
      source.start(when, Math.max(0, time));
      running = true;
    }
    return { when, origin };
  }

  /** Start buffer `name` at timeline `time` (seconds) now. */
  async function playAt(name, time) {
    const ctx = await resume();
    return start(name, time, ctx.currentTime + 0.005);
  }

  function pause() {
    const time = currentTime();
    stopSource();
    lastTime = time;
    return time;
  }

  function stop() {
    const time = currentTime();
    stopSource();
    lastTime = time;
    return time;
  }

  function currentTime() {
    if (!running) return lastTime;
    if (context && context.state === 'running') return Math.max(0, context.currentTime - origin);
    return Math.max(0, (performance.now() - wallOrigin) / 1000);
  }

  function attachAnalyser() {
    const ctx = ensureContext();
    if (!analyser) { analyser = ctx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0; }
    return analyser;
  }

  const isPlaying = () => running;
  const getActive = () => activeName;

  async function close() {
    stopSource();
    if (context) { try { await context.close(); } catch { /* ignore */ } }
    context = null;
    analyser = null;
  }

  return {
    setBuffer, has, durationOf, playAt, pause, stop, currentTime,
    isPlaying, getActive, resume, attachAnalyser, close,
    get analyser() { return analyser; },
    get contextState() { return context ? context.state : 'closed'; },
  };
}
