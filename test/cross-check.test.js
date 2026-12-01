import test from 'node:test';
import assert from 'node:assert/strict';
import { crossCheck, CROSS_CHECK_LIMIT_MS } from '../web/core/cross-check.js';

// 构造方向相反但等价的边，验证核对与边的 base/other 方向无关。
function edge(base, other, anchors, clock) {
  return { pair: [base, other], base, other, anchors, clock };
}

test('核对结果与共响边的记录方向无关', () => {
  // 真值：B = A + .1；C = B - .2 = A - .1（自洽，差值应为 0）
  const abClock = { drift: 0, offset: .1 };
  const acClock = { drift: 0, offset: -.1 };
  const bcClock = { drift: 0, offset: -.2 };

  // 正向：所有边以先出现的机器为 base
  const forward = [
    edge('A', 'B', [{ time: 1, delay: .1 }, { time: 2, delay: .1 }], abClock),
    edge('A', 'C', [{ time: 1, delay: -.1 }, { time: 2, delay: -.1 }], acClock),
    edge('B', 'C', [{ time: 1.1, delay: -.2 }, { time: 2.1, delay: -.2 }], bcClock),
  ];
  const r1 = crossCheck(forward, 'A', 'B', 'C');
  assert.equal(r1.pass, true);
  assert.ok(r1.checks.every((c) => c.differenceMs <= CROSS_CHECK_LIMIT_MS));

  // 反向：甲–丙边改成以丙为 base（锚点 time 在丙轴，delay 为甲-丙）
  const reversed = [
    forward[0],
    edge('C', 'A', [{ time: .9, delay: .1 }, { time: 1.9, delay: .1 }], { drift: 0, offset: .1 }),
    forward[2],
  ];
  const r2 = crossCheck(reversed, 'A', 'B', 'C');
  assert.equal(r2.pass, true);
  // 两种方向恢复出的甲机时刻一致
  assert.ok(Math.abs(r2.checks[0].masterTime - r1.checks[0].masterTime) < 1e-9);
  assert.ok(Math.abs(r2.checks[0].differenceMs - r1.checks[0].differenceMs) < 1e-9);
});

test('缺少任一边时不做核对（返回 null）', () => {
  const clock = { drift: 0, offset: 0 };
  const partial = [
    edge('A', 'B', [{ time: 1, delay: 0 }, { time: 2, delay: 0 }], clock),
    edge('B', 'C', [{ time: 1, delay: 0 }, { time: 2, delay: 0 }], clock),
  ];
  assert.equal(crossCheck(partial, 'A', 'B', 'C'), null);
});
