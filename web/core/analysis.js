import { toRate } from './rate-convert.js';
import { buildEdge } from './evidence.js';
import { resolveGraph } from './graph.js';
import { crossCheck } from './cross-check.js';
import { alignChannel } from './align-channel.js';
import { edgeSettings } from './settings.js';
import { encodeMultiWav } from './encode-multi.js';

export const MACHINES = ['A', 'B', 'C'];
export const MACHINE_LABELS = { A: '甲机', B: '乙机', C: '丙机' };
export const PAIRS = [
  { id: 'AB', base: 'A', other: 'B' },
  { id: 'AC', base: 'A', other: 'C' },
  { id: 'BC', base: 'B', other: 'C' },
];

// 多机对轨总编排。
// tracks: { A, B, C } 各为 { rate, samples }（可能采样率不同）。
// inputs: { AB?: {first,last,radius,enabled}, AC?: {...}, BC?: {...} }
export function synchronizeAll(tracks, inputs) {
  const master = 'A';
  const masterTrack = tracks[master];
  if (!masterTrack) throw new Error('缺少甲机录音，甲机提供剪辑时钟。');

  // 全部归一到甲机采样率，所有时刻都在统一秒轴上比较。
  const normalized = {};
  for (const machine of MACHINES) {
    if (tracks[machine]) normalized[machine] = toRate(tracks[machine], masterTrack.rate);
  }

  const edges = [];
  for (const pair of PAIRS) {
    const input = inputs[pair.id];
    if (!input || !input.enabled) continue;
    if (!normalized[pair.base] || !normalized[pair.other]) {
      throw new Error(`${MACHINE_LABELS[pair.base]}–${MACHINE_LABELS[pair.other]} 共响缺少对应录音。`);
    }
    const { first, last, radius } = edgeSettings(input);
    edges.push(buildEdge(
      normalized[pair.base],
      normalized[pair.other],
      [first, last],
      radius,
      [pair.base, pair.other],
    ));
  }

  // 与甲机无证据通路的机器不进入结果（无法对齐）。
  const clocks = resolveGraph(edges, master);
  const machines = MACHINES.filter((machine) => normalized[machine] && clocks.has(machine));
  const lost = MACHINES.filter((machine) =>
    normalized[machine] && !clocks.has(machine));

  // 三对证据齐全时做 2ms 核对。
  const verification = crossCheck(edges, 'A', 'B', 'C');
  const verified = verification ? verification.pass : null;

  const frames = masterTrack.samples.length;
  const channels = machines.map((machine) => {
    const aligned = alignChannel(normalized[machine], frames, clocks.get(machine));
    return { machine, ...aligned };
  });

  const deliverable = verified !== false;
  return {
    master,
    edges,
    clocks,
    machines,
    lost,
    verification,
    verified,
    channels,
    frames,
    rate: masterTrack.rate,
    deliverable,
    wav: deliverable ? encodeMultiWav({ rate: masterTrack.rate, channels }) : null,
  };
}
