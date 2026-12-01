import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeRecording, makeTrack } from './fixtures.js';
import { describeRecording } from '../web/core/recording.js';
import { planSessions } from '../web/core/planner.js';
import { renderTake, encodeTake } from '../web/core/deliver.js';
import { decodeWav } from '../web/core/decode.js';
import { encodeWav } from '../web/core/encode.js';

const H = 3600;
const rate = 8000;

// A full batch: overnight pair, a next-day look-alike that must not match, and two
// primaries fighting over one backup. Audio is generated from one absolute scene so
// only real temporal overlap correlates.
function buildBatch() {
  return [
    // Take 1: primary starts 23:59:50 on 11-30, backup starts 00:00:10 on 12-01.
    makeRecording({ id: 'P1', name: '主机-跨夜', role: 'primary', date: '2026-11-30', startOfDay: 23 * H + 59 * 60 + 50, duration: 30, seed: 3 }),
    makeRecording({ id: 'B1', name: '备机-跨夜', role: 'backup', date: '2026-12-01', startOfDay: 10, duration: 20, seed: 3 }),
    // Look-alike: same 23:59:50 reading but a day earlier, so no overlap.
    makeRecording({ id: 'B2', name: '备机-错配', role: 'backup', date: '2026-11-29', startOfDay: 23 * H + 59 * 60 + 50, duration: 20, seed: 4 }),
    // Contested: P2 and P3 both overlap B3 at 20:00 on 11-28 and are the same scene.
    makeRecording({ id: 'P2', name: '主机-争用甲', role: 'primary', date: '2026-11-28', startOfDay: 20 * H, duration: 15, seed: 6 }),
    makeRecording({ id: 'P3', name: '主机-争用乙', role: 'primary', date: '2026-11-28', startOfDay: 20 * H, duration: 15, seed: 6 }),
    makeRecording({ id: 'B3', name: '备机-争用', role: 'backup', date: '2026-11-28', startOfDay: 20 * H, duration: 15, seed: 6 })
  ];
}

test('batch: overnight confirmed, look-alike rejected, contested left pending', () => {
  const plan = planSessions(buildBatch());
  // One confirmed overnight take plus one of the two contested pairs is the best
  // possible arrangement, so only the overnight pair is unambiguous.
  assert.equal(plan.maximum, 2);
  assert.deepEqual(plan.confirmed.map(item => item.pair), [['P1', 'B1']]);
  const disputedPairs = plan.disputed.map(item => item.pair.slice().sort().join('-')).sort();
  assert.deepEqual(disputedPairs, ['B3-P2', 'B3-P3']);
  const lookalike = plan.evaluations.find(item => item.pair.join('-') === 'P1-B2');
  assert.equal(lookalike.ok, false);
  assert.ok(lookalike.evidence.includes('same-day-reading'));
  assert.deepEqual(plan.held.map(item => item.recording.id), ['B2']);
});

test('render: delivery is primary-length, starts at primary sample zero, late backup padded', () => {
  const records = buildBatch();
  const plan = planSessions(records);
  const [evaluation] = plan.confirmed;
  const [primary, backup] = evaluation.pair.map(id => records.find(item => item.id === id));
  const take = renderTake(primary, backup, evaluation.clock);
  assert.equal(take.samples.length, primary.samples.length);
  assert.ok(take.padded > 0, 'backup started after the primary, so leading silence is expected');
  const lead = Math.round((backup.startOfDay - primary.startOfDay + 20) * rate);
  for(let i = 0; i < Math.min(lead, take.samples.length); i += 7) assert.ok(Math.abs(take.samples[i]) < .01);
});

test('delivery WAV carries BWF placement so an editor reopens it at the primary time', () => {
  const records = buildBatch();
  const plan = planSessions(records);
  const [evaluation] = plan.confirmed;
  const [primary, backup] = evaluation.pair.map(id => records.find(item => item.id === id));
  const take = renderTake(primary, backup, evaluation.clock);
  const decoded = decodeWav(encodeTake(take));
  assert.equal(decoded.rate, primary.rate);
  assert.equal(decoded.bext.date, '2026-11-30');
  assert.equal(decoded.bext.timeReference, primary.timeReference);
  assert.equal(decoded.samples.length, primary.samples.length);
  const replayed = describeRecording({ id: 'delivered', name: '主机-跨夜', track: decoded, role: 'backup' });
  assert.equal(replayed.startOfDay, primary.startOfDay);
  assert.equal(replayed.issues.length, 0);
});

test('plain WAV without BWF still decodes but is held from batch confirmation', () => {
  const plain = encodeWav({ rate, samples: makeTrack({ rate, start: 0, duration: 3 }).samples });
  const decoded = decodeWav(plain);
  assert.equal(decoded.bext, null);
  const described = describeRecording({ id: 'plain', name: '普通录音', track: decoded, role: 'primary' });
  assert.deepEqual(described.issues.slice().sort(), ['date-missing', 'time-reference-missing']);
  const plan = planSessions([described]);
  assert.equal(plan.maximum, 0);
  assert.equal(plan.held[0].recording.id, 'plain');
});
