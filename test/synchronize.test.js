import test from 'node:test';
import assert from 'node:assert/strict';
import { demoScenario, demoEdges, DEMO_EDGE_TIMES } from '../web/core/demo.js';
import { synchronizeAll, MACHINE_LABELS } from '../web/core/analysis.js';
import { encodeMultiWav } from '../web/core/encode-multi.js';

function inputsFor(edgeIds) {
  const inputs = {};
  for (const id of edgeIds) {
    const [first, last] = DEMO_EDGE_TIMES[id];
    inputs[id] = { first, last, radius: .5, enabled: true };
  }
  return inputs;
}

function run(kind) {
  const { tracks } = demoScenario(kind);
  return synchronizeAll(tracks, inputsFor(demoEdges(kind)));
}

test('三对证据齐全：三台机都对齐并通过 2ms 核对', () => {
  const result = run('full');
  assert.deepEqual(result.machines, ['A', 'B', 'C']);
  assert.deepEqual(result.lost, []);
  assert.equal(result.verified, true);
  assert.equal(result.deliverable, true);
  assert.equal(result.rate, 16000);
  assert.equal(result.frames, 16000 * 7, '帧数取甲机帧数');
  for (const check of result.verification.checks) {
    assert.ok(check.differenceMs <= 2, `偏差 ${check.differenceMs}ms 超过 2ms`);
  }
});

test('丙机独有声经乙机传递后落在甲机轴对应时刻', () => {
  const result = run('indirect');
  assert.deepEqual(result.machines, ['A', 'B', 'C']);
  assert.equal(result.verified, null, '间接情形没有甲–丙直达证据，不做核对');
  // 丙机片头独有声在甲机 0.32s、后段在 6.55s 附近应有能量，而非静音
  const c = result.channels.find((channel) => channel.machine === 'C');
  const peakNear = (second) => {
    const center = Math.round(second * c.rate);
    let peak = 0;
    for (let i = center - 200; i <= center + 200; i++) {
      if (i >= 0 && i < c.samples.length) peak = Math.max(peak, Math.abs(c.samples[i]));
    }
    return peak;
  };
  assert.ok(peakNear(.32) > .1, '片头独有声未对齐到甲机轴');
  assert.ok(peakNear(6.55) > .1, '后段独有声未对齐到甲机轴');
  // 丙机片头早于甲机零点的部分在本声道补静音
  assert.ok(c.padded > 0, '缺少实录的头部应补静音');
  assert.equal(c.samples[0], 0);
});

test('与甲机无证据通路的机器显示为无法对齐并被排除', () => {
  const result = run('lost');
  assert.deepEqual(result.machines, ['A', 'B']);
  assert.deepEqual(result.lost, ['C']);
  assert.equal(result.channels.length, 2);
  assert.ok(result.deliverable);
});

test('直达与间接证据相差超过 2ms 时整组不可交付', () => {
  const result = run('crossfail');
  assert.equal(result.verified, false);
  assert.equal(result.deliverable, false);
  assert.equal(result.wav, null);
  assert.ok(result.verification.checks.some((check) => check.differenceMs > 2));
});

test('交付 WAV 使用甲机采样率与帧数，声道按机器身份固定', () => {
  const result = run('full');
  const buffer = encodeMultiWav({ rate: result.rate, channels: result.channels });
  const view = new DataView(buffer);
  assert.equal(view.getUint16(22, true), 3, '三声道');
  assert.equal(view.getUint32(24, true), 16000, '甲机采样率');
  const frames = result.frames;
  assert.equal(view.getUint32(40, true), frames * 3 * 2, '甲机帧数决定数据长度');
  assert.deepEqual(result.channels.map((c) => MACHINE_LABELS[c.machine]), ['甲机', '乙机', '丙机']);
});

test('排除无法对齐机器后，剩余机器仍凭保留证据建立时间关系', () => {
  const result = run('lost');
  const b = result.channels.find((channel) => channel.machine === 'B');
  // 乙机相对甲机的时钟应恢复到接近真值 offset≈0.12s
  const clock = result.clocks.get('B');
  assert.ok(Math.abs(clock.offset - .12) < .002);
  assert.ok(b.samples.length === result.frames);
});
