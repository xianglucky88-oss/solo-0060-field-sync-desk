import { createMatcher } from './anchor.js';
import { pairClock } from './clock.js';

// 为一对录音建立共响证据。
// base/other 已归一到同一采样率；times 是 base 机轴上两处共响时刻。
export function buildEdge(base, other, times, radius, names) {
  const match = createMatcher(base.samples, other.samples, base.rate);
  const anchors = times.map((time) => match(time, radius));
  const clock = pairClock(anchors);
  return {
    pair: [...names],
    base: names[0],
    other: names[1],
    anchors,
    // other 时刻 = (1+drift)*base 时刻 + offset
    clock,
  };
}
