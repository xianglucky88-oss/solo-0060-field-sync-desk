import test from 'node:test';
import assert from 'node:assert/strict';
import { pairClock, mapTime, invertClock, composeClocks } from '../web/core/clock.js';

test('pairClock 由两处共响恢复仿射时钟', () => {
  // 真值：other = 1.001*base + 0.05
  const anchors = [
    { time: 1, delay: 0.05 + 1.001 * 1 - 1 },
    { time: 5, delay: 0.05 + 1.001 * 5 - 5 },
  ];
  const clock = pairClock(anchors);
  assert.ok(Math.abs(clock.drift - .001) < 1e-12);
  assert.ok(Math.abs(clock.offset - .05) < 1e-12);
});

test('invertClock 与 mapTime 互逆', () => {
  const clock = { drift: .002, offset: -.1 };
  const back = invertClock(clock);
  const other = mapTime(clock, 3.3);
  assert.ok(Math.abs(mapTime(back, other) - 3.3) < 1e-12);
});

test('composeClocks 复合两段时钟', () => {
  const g = { drift: .001, offset: .1 };   // base->middle
  const f = { drift: -.002, offset: .05 }; // middle->target
  const composed = composeClocks(f, g);
  const t = 4.2;
  assert.ok(Math.abs(mapTime(composed, t) - mapTime(f, mapTime(g, t))) < 1e-12);
});

test('漂移超阈值拒绝', () => {
  const anchors = [{ time: 1, delay: 0 }, { time: 2, delay: .1 }];
  assert.throws(() => pairClock(anchors), /漂移过大/);
});
