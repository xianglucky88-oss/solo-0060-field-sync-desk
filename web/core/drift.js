// Fit delay(t) = offset + drift * t to two anchor measurements. `t` is the
// primary-recording sample time in seconds and `delay` the position of the same
// live sound inside the backup recording, also in seconds. `drift` is the
// fractional clock error between the two recorders.
export function affineClock(first,last) {
  const drift=(last.delay-first.delay)/(last.time-first.time);
  if(!Number.isFinite(drift) || Math.abs(drift)>.025) throw new Error('两次匹配推导的漂移过大，请检查锚点。');
  return { drift,offset:first.delay-drift*first.time };
}
