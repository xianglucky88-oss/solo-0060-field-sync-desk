import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRecording } from './fixtures.js';
import { evaluatePair, recordingWindow, sameDayReadingMismatch } from '../web/core/session.js';
import { planSessions } from '../web/core/planner.js';

const at = (date, hh, mm = 0, ss = 0) => ({ date, startOfDay: hh * 3600 + mm * 60 + ss });
const clip = (props) => makeRecording({ rate: 8000, duration: 12, seed: 1, ...props });

test('overnight take: primary before midnight, backup after midnight', () => {
  // Primary rolls 23:59:50 → 00:00:20; backup starts at 00:00:10. Same live scene.
  const primary = clip({ id: 'P1', name: '主机A', role: 'primary', ...at('2026-11-30', 23, 59, 50), duration: 30, seed: 3 });
  const backup = clip({ id: 'B1', name: '备机A', role: 'backup', ...at('2026-12-01', 0, 0, 10), duration: 20, seed: 3 });
  assert.ok(recordingWindow(primary).end > recordingWindow(backup).start);
  const result = evaluatePair(primary, backup);
  assert.equal(result.ok, true, JSON.stringify(result.reasons));
  assert.ok(result.evidence.includes('overnight-same-take'));
});

test('same within-day reading on consecutive dates is rejected, even with matching audio', () => {
  // Both files claim to start at 22:15:00 but on different days. Only the date
  // separates them, and the audio is generated independently for each day.
  const first = clip({ id: 'P1', name: '主机', role: 'primary', ...at('2026-11-29', 22, 15), seed: 5 });
  const second = clip({ id: 'B1', name: '备机', role: 'backup', ...at('2026-11-30', 22, 15), seed: 5 });
  assert.equal(sameDayReadingMismatch(first, second), true);
  const result = evaluatePair(first, second);
  assert.equal(result.ok, false);
  assert.ok(result.evidence.includes('same-day-reading'));
});

test('missing time reference is held pending', () => {
  const primary = clip({ id: 'P1', name: '主机', role: 'primary', ...at('2026-11-30', 20, 0), seed: 2 });
  const backup = clip({ id: 'B1', name: '备机', role: 'backup', ...at('2026-11-30', 20, 0), seed: 2 });
  const pending = { ...backup, startOfDay: null, timeReference: null, issues: ['time-reference-missing'] };
  const result = evaluatePair(primary, pending);
  assert.equal(result.ok, false);
  assert.ok(result.evidence.includes('missing-time-reference'));
});

test('two primaries competing for one backup: only the forced pair is confirmed', () => {
  // P1 and B1 are the same take; P2 is a different take that merely overlaps in time.
  const p1 = clip({ id: 'P1', name: '主机1', role: 'primary', ...at('2026-11-30', 20, 0), seed: 7 });
  const p2 = clip({ id: 'P2', name: '主机2', role: 'primary', ...at('2026-11-30', 20, 0), seed: 8 });
  const b1 = clip({ id: 'B1', name: '备机1', role: 'backup', ...at('2026-11-30', 20, 0), seed: 7 });
  const plan = planSessions([p1, p2, b1]);
  assert.equal(plan.maximum, 1);
  assert.deepEqual(plan.confirmed.map(item => item.pair), [['P1', 'B1']]);
  assert.ok(plan.held.some(item => item.recording.id === 'P2'));
});

test('contested when two primaries could equally pair with one backup', () => {
  // Both primary excerpts are the same live take, so both looks valid; only one can win.
  const shared = { rate: 8000, duration: 12, seed: 9 };
  const p1 = clip({ id: 'P1', name: '主机1', role: 'primary', ...at('2026-11-30', 20, 0), ...shared });
  const p2 = clip({ id: 'P2', name: '主机2', role: 'primary', ...at('2026-11-30', 20, 0), ...shared });
  const b1 = clip({ id: 'B1', name: '备机1', role: 'backup', ...at('2026-11-30', 20, 0), ...shared });
  const plan = planSessions([p1, p2, b1]);
  assert.equal(plan.maximum, 1);
  assert.equal(plan.confirmed.length, 0);
  assert.equal(plan.disputed.length, 2);
});

test('unrelated recordings are held, never auto-confirmed', () => {
  const p = clip({ id: 'P1', name: '主机', role: 'primary', ...at('2026-11-30', 20, 0), seed: 2 });
  const b = clip({ id: 'B1', name: '备机', role: 'backup', ...at('2026-11-30', 22, 0), seed: 4 });
  const plan = planSessions([p, b]);
  assert.equal(plan.maximum, 0);
  assert.equal(plan.confirmed.length, 0);
});
