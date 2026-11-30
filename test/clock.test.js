import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitClock, sameClock, DRIFT_LIMIT } from '../web/core/clock.js';

const point = (anchor, time, delay, score = 0.8) => ({ anchor, time, delay, score });

test('加权最小二乘恢复无噪声时钟', () => {
  const offset = 0.104, drift = 0.0017;
  const points = [1, 2, 3, 4].map(id => point(id, id, offset + drift * id));
  const clock = fitClock(points);
  assert.ok(clock);
  assert.ok(Math.abs(clock.offset - offset) < 1e-9);
  assert.ok(Math.abs(clock.drift - drift) < 1e-9);
  assert.deepEqual(clock.anchorIds, [1, 2, 3, 4]);
  assert.ok(clock.residuals.every(item => item.residualMs < 1e-9));
});

test('漂移超出 ±2.5% 时拒绝', () => {
  const points = [point(0, 1, 0), point(1, 2, DRIFT_LIMIT * 2 + 0.001)];
  assert.equal(fitClock(points), null);
});

test('任一对应残差超过 1 毫秒时拒绝', () => {
  const offset = 0.1, drift = 0.001;
  const points = [
    point(0, 1, offset + drift * 1),
    point(1, 2, offset + drift * 2),
    point(2, 3, offset + drift * 3),
    point(3, 4, offset + drift * 4),
    point(4, 5, offset + drift * 5 + 0.01),
  ];
  assert.equal(fitClock(points), null);
});

test('少于两处对应无法拟合', () => {
  assert.equal(fitClock([point(0, 1, 0.1)]), null);
  assert.equal(fitClock([]), null);
});

test('同钟判定：偏移漂移接近视为同一时钟', () => {
  const a = { offset: 0.104, drift: 0.0017 };
  const b = { offset: 0.1042, drift: 0.00172 };
  assert.equal(sameClock(a, b, 7), true);
});

test('同钟判定：不同漂移或偏移视为不同时钟', () => {
  const a = { offset: 0.104, drift: 0.0017 };
  assert.equal(sameClock(a, { offset: 0.12, drift: 0.0017 }, 7), false);
  assert.equal(sameClock(a, { offset: 0.104, drift: 0.004 }, 7), false);
});
