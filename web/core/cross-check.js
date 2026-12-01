import { composeClocks, invertClock, mapTime } from './clock.js';

export const CROSS_CHECK_LIMIT_MS = 2;

function edgeBetween(edges, x, y) {
  return edges.find((edge) =>
    (edge.base === x && edge.other === y) || (edge.base === y && edge.other === x));
}

// 取 edge 视角下 from→to 的时钟（from 时刻映射到 to 时刻）。
function clockFromTo(edge, from, to) {
  if (edge.base === from && edge.other === to) return edge.clock;
  if (edge.base === to && edge.other === from) return invertClock(edge.clock);
  throw new Error('该共响证据不包含指定的两台机器。');
}

// 三台机之间都有共响证据时，核对甲–丙共响处：
// 直达证据（甲–丙）与间接证据（甲–乙–丙）给出的丙机时刻，
// 换算回甲机轴后相差不得超过 2ms。
export function crossCheck(edges, master, middle, target) {
  const direct = edgeBetween(edges, master, target);
  const toMiddle = edgeBetween(edges, master, middle);
  const middleToTarget = edgeBetween(edges, middle, target);
  if (!direct || !toMiddle || !middleToTarget) return null;

  // master→target 的间接时钟 = (middle→target) ∘ (master→middle)
  const indirectClock = composeClocks(
    clockFromTo(middleToTarget, middle, target),
    clockFromTo(toMiddle, master, middle),
  );
  const directClock = clockFromTo(direct, master, target);

  // 共响处在 master 机轴上的时刻（direct 反向时由锚点反推）。
  const masterTimes = direct.base === master
    ? direct.anchors.map((anchor) => anchor.time)
    : direct.anchors.map((anchor) => anchor.time + anchor.delay);

  const checks = masterTimes.map((masterTime) => {
    const directTarget = mapTime(directClock, masterTime);
    const indirectTarget = mapTime(indirectClock, masterTime);
    const differenceMs = Math.abs(directTarget - indirectTarget) * 1000;
    return {
      masterTime,
      directTarget,
      indirectTarget,
      differenceMs,
      allowedMs: CROSS_CHECK_LIMIT_MS,
      pass: differenceMs <= CROSS_CHECK_LIMIT_MS,
    };
  });
  return { checks, pass: checks.every((item) => item.pass) };
}
