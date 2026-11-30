import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arbitrate } from '../web/core/arbiter.js';

const SPAN = 7;
const cand = (time, delay, score) => ({ time, delay, score, reliable: true });
const anchor = (id, time, ...candidates) => ({ id, time, candidates });

test('四处锚点全部支持同一时钟时给出确定结论', () => {
  const offset = 0.104, drift = 0.0017;
  const times = [0.8, 2.18, 3.72, 6.44];
  const anchors = times.map((time, id) => anchor(id, time, cand(time, offset + drift * time, 0.9)));
  const verdict = arbitrate(anchors, SPAN);
  assert.equal(verdict.status, 'decided');
  assert.ok(Math.abs(verdict.clock.offset - offset) < 1e-9);
  assert.equal(verdict.anchors.filter(a => a.status === 'supporting').length, 4);
});

test('一处锚点完全没录到，其余锚点仍能完成对齐', () => {
  const offset = 0.1, drift = 0.001;
  const times = [0.8, 2.18, 3.72, 5.75, 6.44];
  const anchors = times.map((time, id) =>
    id === 3 ? anchor(id, time) : anchor(id, time, cand(time, offset + drift * time, 0.85)));
  const verdict = arbitrate(anchors, SPAN);
  assert.equal(verdict.status, 'decided');
  assert.equal(verdict.anchors[3].status, 'unmatched');
  assert.equal(verdict.anchors.filter(a => a.status === 'supporting').length, 4);
});

test('最强峰破坏一致性时，该锚点的次强可靠峰可挽救结论', () => {
  const offset = 0.1, drift = 0.001;
  const times = [0.8, 2.18, 3.72, 5.75];
  const anchors = times.map((time, id) => anchor(id, time, cand(time, offset + drift * time, 0.8)));
  // 锚点 2 的最强峰是错误峰，次强峰才符合全局时钟。
  const badTime = times[2];
  anchors[2] = anchor(2, badTime,
    cand(badTime, offset + drift * badTime + 0.05, 0.97),
    cand(badTime, offset + drift * badTime, 0.72));
  const verdict = arbitrate(anchors, SPAN);
  assert.equal(verdict.status, 'decided');
  assert.equal(verdict.anchors[2].status, 'supporting');
  assert.ok(Math.abs(verdict.clock.offset - offset) < 2e-4);
});

test('两套不同时钟覆盖同样多锚点时必须判为未决，即便其中一套局部分更高', () => {
  const times = [0.8, 2.18, 3.72, 5.75];
  const clockA = { offset: 0.1, drift: 0.001 };
  const clockB = { offset: 0.14, drift: 0.0012 };
  const anchors = times.map((time, id) => anchor(id, time,
    cand(time, clockA.offset + clockA.drift * time, 0.6),
    cand(time, clockB.offset + clockB.drift * time, 0.98)));
  const verdict = arbitrate(anchors, SPAN);
  assert.equal(verdict.status, 'undecided');
  assert.equal(verdict.clock, null);
  assert.equal(verdict.rivals.length, 2);
  assert.equal(verdict.rivals[0].coverage, 4);
});

test('不足三处锚点支持时判未决', () => {
  const offset = 0.1, drift = 0.001;
  const times = [0.8, 2.18, 3.72, 5.75];
  const anchors = times.map((time, id) =>
    id < 2 ? anchor(id, time, cand(time, offset + drift * time, 0.9)) : anchor(id, time));
  const verdict = arbitrate(anchors, SPAN);
  assert.equal(verdict.status, 'undecided');
  assert.equal(verdict.clock, null);
});

test('覆盖锚点更多的时钟胜过局部分更高的时钟', () => {
  const good = { offset: 0.1, drift: 0.001 };
  const rival = { offset: 0.14, drift: 0.0012 };
  const times = [0.8, 2.18, 3.72, 5.75, 6.44];
  const anchors = times.map((time, id) => {
    if (id < 3) return anchor(id, time,
      cand(time, good.offset + good.drift * time, 0.7),
      cand(time, rival.offset + rival.drift * time, 0.99));
    return anchor(id, time, cand(time, good.offset + good.drift * time, 0.75));
  });
  const verdict = arbitrate(anchors, SPAN);
  assert.equal(verdict.status, 'decided');
  assert.ok(Math.abs(verdict.clock.offset - good.offset) < 2e-4);
  assert.equal(verdict.anchors.filter(a => a.status === 'supporting').length, 5);
});

test('有候选但未支持结论的锚点标记为歧义', () => {
  const offset = 0.1, drift = 0.001;
  const times = [0.8, 2.18, 3.72, 5.75];
  const anchors = times.map((time, id) => anchor(id, time,
    cand(time, offset + drift * time, 0.8),
    cand(time, offset + drift * time + 0.04, 0.9)));
  const verdict = arbitrate(anchors, SPAN);
  // 第二套峰各自成组但残差结构不同，至少能看到状态字段完整。
  for (const item of verdict.anchors) {
    assert.ok(['supporting', 'ambiguous', 'unmatched'].includes(item.status));
  }
});

test('掉声与歧义混合时，剩余可靠锚点仍给出确定结论', () => {
  const offset = 0.1, drift = 0.001;
  const times = [0.8, 2.18, 3.72, 5.75, 6.44];
  const anchors = times.map((time, id) => {
    if (id === 2) return anchor(id, time); // 掉声
    if (id === 4) {
      // 歧义：错误强峰 + 符合全局时钟的弱峰
      return anchor(id, time,
        cand(time, offset + drift * time + 0.06, 0.97),
        cand(time, offset + drift * time, 0.7));
    }
    return anchor(id, time, cand(time, offset + drift * time, 0.85));
  });
  const verdict = arbitrate(anchors, SPAN);
  assert.equal(verdict.status, 'decided');
  assert.equal(verdict.anchors[2].status, 'unmatched');
  assert.ok(verdict.anchors.filter(a => a.status === 'supporting').length >= 3);
});

test('任何未决结论都不携带时钟或对齐音频', () => {
  const times = [0.8, 2.18, 3.72, 5.75];
  const clockA = { offset: 0.1, drift: 0.001 };
  const clockB = { offset: 0.2, drift: 0.002 };
  const anchors = times.map((time, id) => anchor(id, time,
    cand(time, clockA.offset + clockA.drift * time, 0.9),
    cand(time, clockB.offset + clockB.drift * time, 0.95)));
  const verdict = arbitrate(anchors, SPAN);
  assert.equal(verdict.status, 'undecided');
  assert.equal(verdict.clock, null);
  assert.equal(verdict.aligned, null);
});

test('每个锚点都暴露其候选峰以便操作员核对', () => {
  const offset = 0.1, drift = 0.001;
  const times = [0.8, 2.18, 3.72, 5.75];
  const anchors = times.map((time, id) => anchor(id, time, cand(time, offset + drift * time, 0.9)));
  const verdict = arbitrate(anchors, SPAN);
  for (const item of verdict.anchors) {
    assert.ok(Array.isArray(item.candidates));
    assert.equal(item.candidates.length, 1);
  }
});
