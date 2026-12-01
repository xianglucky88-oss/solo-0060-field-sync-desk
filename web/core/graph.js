import { composeClocks, invertClock, identityClock } from './clock.js';

// 在共响图中求每台机器相对 master 的时钟：
// local 时刻 = (1+drift)*master 时刻 + offset
// 与 master 无证据通路的机器不出现在结果里（无法对齐）。
export function resolveGraph(edges, master) {
  const clocks = new Map([[master, identityClock()]]);
  const queue = [master];
  while (queue.length) {
    const node = queue.shift();
    for (const edge of edges) {
      let neighbor;
      let clockToNeighbor;
      if (edge.base === node) {
        neighbor = edge.other;
        clockToNeighbor = edge.clock;
      } else if (edge.other === node) {
        neighbor = edge.base;
        clockToNeighbor = invertClock(edge.clock);
      } else {
        continue;
      }
      if (clocks.has(neighbor)) continue;
      // neighbor 相对 master 的时钟 = (neighbor 相对 node) ∘ (node 相对 master)
      clocks.set(neighbor, composeClocks(clockToNeighbor, clocks.get(node)));
      queue.push(neighbor);
    }
  }
  return clocks;
}
