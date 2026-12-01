export function pcm16(value) {
  const limited = Math.max(-1, Math.min(1, value));
  return Math.round(limited * (limited < 0 ? 32768 : 32767));
}
