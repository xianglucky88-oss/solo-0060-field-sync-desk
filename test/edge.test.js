import { test } from 'node:test';
import assert from 'node:assert/strict';
import { absoluteStart, makeRecording, makeTrack } from './fixtures.js';
import { evaluatePair } from '../web/core/session.js';
import { renderTake } from '../web/core/deliver.js';
import { decodeWav } from '../web/core/decode.js';
import { encodeWav } from '../web/core/encode.js';
import { describeRecording } from '../web/core/recording.js';
import { planSessions } from '../web/core/planner.js';

const H = 3600;
const at = (hh, mm = 0, ss = 0) => hh * 3600 + mm * 60 + ss;

test('different sample rates are resampled; late backup start is padded with silence', () => {
  const primary = makeRecording({ id: 'P', name: '主机', role: 'primary', date: '2026-11-28', startOfDay: at(20),
    rate: 48000, duration: 15, seed: 11 });
  const backup = makeRecording({ id: 'B', name: '备机', role: 'backup', date: '2026-11-28', startOfDay: at(20, 0, 2),
    rate: 44100, duration: 15, seed: 11 });
  const result = evaluatePair(primary, backup);
  assert.equal(result.ok, true, JSON.stringify(result.reasons));
  assert.ok(Math.abs(result.expectedOffset + 2) < .01);

  const take = renderTake(primary, backup, result.clock);
  assert.equal(take.rate, 48000);
  assert.equal(take.samples.length, primary.samples.length);
  const lead = Math.round(2 * 48000);
  assert.ok(take.padded >= lead);
  for(let i = 0; i < lead; i += 97) assert.ok(Math.abs(take.samples[i]) < .01, 'leading region must be silent');

  const decoded = decodeWav(encodeWav(take));
  assert.equal(decoded.rate, 48000);
  assert.equal(decoded.bext.timeReference, primary.timeReference);
  const reopened = describeRecording({ id: 'x', name: '主机', role: 'backup', track: decoded });
  assert.equal(reopened.startOfDay, primary.startOfDay);
});

test('conflicting BWF wall clock keeps the pair pending for the crew', () => {
  const start = at(20);
  const track = makeTrack({ rate: 8000, start: absoluteStart('2026-11-28', start), duration: 10, seed: 3 });
  const primary = describeRecording({ id: 'P', name: '主机', role: 'primary', track: { ...track, bext: {
    date: '2026-11-28', time: '21:00:00', timeReference: Math.round(start * 8000)
  } } });
  const backup = describeRecording({ id: 'B', name: '备机', role: 'backup', track: { ...track, bext: {
    date: '2026-11-28', timeReference: Math.round(start * 8000)
  } } });
  assert.ok(primary.issues.includes('time-conflict'));
  const result = evaluatePair(primary, backup);
  assert.equal(result.ok, false);
  assert.match(result.reasons.join(''), /矛盾/);
  const plan = planSessions([primary, backup]);
  assert.equal(plan.maximum, 0);
  assert.equal(plan.held[0].recording.id, 'P');
});

test('explicit crew decision overrides an unresolved dispute', () => {
  const shared = { date: '2026-11-28', startOfDay: at(20), duration: 10, seed: 6 };
  const p1 = makeRecording({ id: 'P1', name: '主机甲', role: 'primary', ...shared });
  const p2 = makeRecording({ id: 'P2', name: '主机乙', role: 'primary', ...shared });
  const b1 = makeRecording({ id: 'B1', name: '备机', role: 'backup', ...shared });
  const undecided = planSessions([p1, p2, b1]);
  assert.equal(undecided.confirmed.length, 0);

  const pinned = planSessions([p1, p2, b1], { pins: ['P2\u0000B1'] });
  assert.equal(pinned.confirmed.length, 1);
  assert.deepEqual(pinned.confirmed[0].pair, ['P2', 'B1']);
  assert.equal(pinned.confirmed[0].pinned, true);
  assert.equal(pinned.maximum, 1);
});

test('two independent takes on two days both auto-confirm', () => {
  const one = { date: '2026-11-28', startOfDay: at(20), duration: 12, seed: 3 };
  const two = { date: '2026-11-29', startOfDay: at(19), duration: 12, seed: 7 };
  const records = [
    makeRecording({ id: 'P1', name: '主机1', role: 'primary', ...one }),
    makeRecording({ id: 'B1', name: '备机1', role: 'backup', ...one }),
    makeRecording({ id: 'P2', name: '主机2', role: 'primary', ...two }),
    makeRecording({ id: 'B2', name: '备机2', role: 'backup', ...two })
  ];
  const plan = planSessions(records);
  assert.equal(plan.maximum, 2);
  assert.deepEqual(plan.confirmed.map(item => item.pair), [['P1', 'B1'], ['P2', 'B2']]);
  assert.equal(plan.disputed.length, 0);
  assert.equal(plan.held.length, 0);
});
