/**
 * Turns the two anchor delays into the clock that maps master frames to backup frames:
 * every master frame `f` is read at `f*(1+drift)+offset*backupRate` on the backup track.
 */
export function affineClock(first,last) {
  const drift=(last.delay-first.delay)/(last.time-first.time);
  if(!Number.isFinite(drift) || Math.abs(drift)>.025) throw new Error('两次匹配推导的漂移过大，请检查锚点。');
  return { drift,offset:first.delay-drift*first.time };
}
