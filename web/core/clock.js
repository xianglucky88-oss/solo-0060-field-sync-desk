// 仿射时钟：本机时刻 t_other = (1 + drift) * t_base + offset
// 全部时刻单位为秒，且各机采样率已归一到甲机采样率。
export function pairClock(anchors) {
  const [first, last] = anchors;
  const drift = (last.delay - first.delay) / (last.time - first.time);
  if (!Number.isFinite(drift) || Math.abs(drift) > .025) {
    throw new Error('两处共响推导的时钟漂移过大，请检查锚点。');
  }
  return { drift, offset: first.delay - drift * first.time };
}

export const identityClock = () => ({ drift: 0, offset: 0 });

export function mapTime(clock, time) {
  return time * (1 + clock.drift) + clock.offset;
}

// 反向时钟：已知 other 时刻求 base 时刻。
export function invertClock(clock) {
  const scale = 1 / (1 + clock.drift);
  return { drift: scale - 1, offset: -clock.offset * scale };
}

// 复合时钟：先按 g 映射，再按 f 映射，结果刻画 t = f(g(t))。
export function composeClocks(f, g) {
  const af = 1 + f.drift, ag = 1 + g.drift;
  return { drift: af * ag - 1, offset: af * g.offset + f.offset };
}
