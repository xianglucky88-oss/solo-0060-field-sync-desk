import { transient } from './texture.js';

// 共响事件：[甲机时刻秒, 频率]
// 甲乙共响、甲丙共响、乙丙共响及各机独有声分开布置。
const events = {
  // 三台都听到
  abc: [[1.05, 336], [4.95, 470]],
  // 仅甲、乙共响
  ab: [[2.3, 520]],
  // 仅甲、丙共响
  ac: [[3.4, 380]],
  // 仅乙、丙共响
  bc: [[5.9, 610]],
  // 丙机片头独有
  cHead: [[0.32, 700]],
  // 丙机后段独有
  cTail: [[6.55, 760]],
};

function buildSignal(rate, duration, localEvents) {
  return Float32Array.from({ length: Math.round(rate * duration) }, (_, index) => {
    const time = index / rate;
    let value = localEvents.reduce((sum, [at, hz]) => sum + transient(time, at, hz), 0) * .72;
    value += .012 * Math.sin(2 * Math.PI * 63 * time);
    return value;
  });
}

function localEvents(machine, clocks, clapperShift = 0) {
  const list = [];
  // clapperShift 只污染甲–丙共有的拍板：直达（甲–丙）证据与经乙的间接证据因此产生分歧。
  const shifted = new Set(clapperShift ? ['abc', 'ac'] : []);
  const put = (masterAt, hz, group) => {
    let at = masterAt;
    if (shifted.has(group) && machine === 'C') at = masterAt + clapperShift;
    const clock = clocks[machine];
    list.push([at * (1 + clock.drift) + clock.offset, hz]);
  };
  for (const [at, hz] of events.abc) put(at, hz, 'abc');
  if (machine !== 'C') for (const [at, hz] of events.ab) put(at, hz, 'ab');
  if (machine !== 'B') for (const [at, hz] of events.ac) put(at, hz, 'ac');
  if (machine !== 'A') for (const [at, hz] of events.bc) put(at, hz, 'bc');
  if (machine === 'C') {
    for (const [at, hz] of events.cHead) put(at, hz, 'cHead');
    for (const [at, hz] of events.cTail) put(at, hz, 'cTail');
  }
  return list;
}

function makeTracks(clocks, rates, duration, clapperShift) {
  const tracks = {};
  for (const machine of ['A', 'B', 'C']) {
    const rate = rates[machine];
    tracks[machine] = {
      rate,
      samples: buildSignal(rate, duration[machine], localEvents(machine, clocks, clapperShift)),
    };
  }
  return tracks;
}

// 每对共响在 base 机轴上的两处默认时刻（供界面预填）。
export const DEMO_EDGE_TIMES = {
  AB: [1.05, 2.3],
  AC: [1.05, 3.4],
  BC: [1.1717, 5.9],
};

function baseScenario(rates, clapperShift = 0) {
  // local = (1+drift)*master + offset（秒）
  const clocks = {
    A: { drift: 0, offset: 0 },
    B: { drift: 0.0017, offset: 0.12 },
    C: { drift: -0.0012, offset: -0.28 },
  };
  const duration = {
    A: 7.0,
    B: 7.0 + clocks.B.offset + 0.3,
    C: 7.0 + clocks.C.offset - 0.05,
  };
  return { tracks: makeTracks(clocks, rates, duration, clapperShift) };
}

export function demoScenario(kind = 'full') {
  const rates = { A: 16000, B: 16000, C: 12000 };
  if (kind === 'crossfail') {
    // 让甲–丙直达证据相对经乙的间接证据偏离约 8ms（>2ms，整组不可交付）。
    return { ...baseScenario(rates, 0.008), kind };
  }
  return { ...baseScenario(rates), kind };
}

// 各情形默认启用的共响证据边。
export function demoEdges(kind) {
  if (kind === 'indirect') return ['AB', 'BC']; // 丙仅经乙建立甲机时间关系
  if (kind === 'lost') return ['AB'];          // 丙找不到任何与甲机相关的证据
  return ['AB', 'AC', 'BC'];                   // full / crossfail：三对证据齐全
}
