import { test } from 'node:test';
import assert from 'node:assert/strict';
import { synchronize } from '../web/core/analysis.js';

const rate = 16000;
const duration = 6;

function click(time, center) {
  const t = time - center;
  if (Math.abs(t) > 0.12) return 0;
  // 真实拍板：约 120ms 指数包络叠加多个频率成分，相关峰尖锐。
  const envelope = Math.exp(-Math.abs(t) * 26);
  return envelope * (Math.sin(2 * Math.PI * 520 * t) + 0.5 * Math.sin(2 * Math.PI * 880 * t) + 0.3 * Math.sin(2 * Math.PI * 1340 * t));
}

function track(signal) {
  return { rate, samples: Float32Array.from({ length: rate * duration }, (_, i) => signal(i / rate)) };
}

// 备机每个锚点附近同时存在两次等强度、时间上充分分离的拍板，形成两套互斥且自洽的时钟。
test('两套等覆盖时钟在端到端测量中判未决且不产出对齐音频', () => {
  const hits = [1.0, 2.0, 3.1, 4.2, 5.0];
  const clockA = { offset: 0.05, drift: 0.001 };
  const clockB = { offset: 0.19, drift: 0.0014 };
  const reference = track(t => hits.reduce((sum, at) => sum + click(t, at), 0));
  const recording = track(t => hits.reduce((sum, at) => {
    const localA = (t - clockA.offset) / (1 + clockA.drift);
    const localB = (t - clockB.offset) / (1 + clockB.drift);
    return sum + click(localA, at) + click(localB, at);
  }, 0));
  const verdict = synchronize(reference, recording, { anchors: hits, radius: 0.28 });
  assert.equal(verdict.status, 'undecided');
  assert.equal(verdict.clock, null);
  assert.equal(verdict.aligned, null);
  assert.ok(verdict.rivals.length >= 2);
  assert.ok(verdict.rivals.every(rival => rival.coverage === verdict.rivals[0].coverage));
});

test('漂移超过 ±2.5% 的对应无法形成结论', () => {
  const hits = [1.0, 2.0, 3.1, 4.2];
  const reference = track(t => hits.reduce((sum, at) => sum + click(t, at), 0));
  const recording = track(t => hits.reduce((sum, at) => sum + click((t - 0.08) / 1.03, at), 0));
  const verdict = synchronize(reference, recording, { anchors: hits, radius: 0.24 });
  assert.equal(verdict.status, 'undecided');
  assert.equal(verdict.aligned, null);
});

test('输出始终与主机等长并采用主机采样率', () => {
  const hits = [1.0, 2.0, 3.1, 4.2];
  const reference = track(t => hits.reduce((sum, at) => sum + click(t, at), 0));
  const recording = track(t => hits.reduce((sum, at) => sum + click((t - 0.08) / 1.002, at), 0));
  const verdict = synchronize(reference, recording, { anchors: hits, radius: 0.24 });
  assert.equal(verdict.status, 'decided');
  assert.equal(verdict.aligned.samples.length, reference.samples.length);
  assert.equal(verdict.aligned.rate, reference.rate);
});
