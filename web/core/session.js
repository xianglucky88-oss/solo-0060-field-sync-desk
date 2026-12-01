import { DAY_SECONDS, dateToEpochDay, formatAbsolute, splitAbsolute } from './calendar.js';
import { ISSUE_TEXT, ROLE_BACKUP, ROLE_PRIMARY, roleLabel } from './recording.js';
import { affineClock } from './drift.js';
import { createMatcher } from './anchor.js';
import { toRate } from './rate-convert.js';

export const MIN_OVERLAP = 1;

export const EVIDENCE = {
  OVERLAP: 'overlap-same-take',
  OVERNIGHT: 'overnight-same-take',
  SHARED_ECHO: 'shared-echo',
  AUDIO: 'audio-correlation',
  SAME_DAY_READING: 'same-day-reading',
  DATE_CONFLICT: 'date-conflict',
  TIME_CONFLICT: 'time-conflict',
  MISSING_DATE: 'missing-date',
  MISSING_TIME_REFERENCE: 'missing-time-reference',
  NO_ECHO: 'no-reliable-echo',
  SAME_SIDE: 'same-side'
};

export const EVIDENCE_TEXT = {
  'overlap-same-take': '录制时段重叠',
  'overnight-same-take': '跨午夜同场（主机午夜前、备机午夜后）',
  'shared-echo': '两处实录共响',
  'audio-correlation': '音频强相关',
  'same-day-reading': '次日日内读数相同，不能当作同场',
  'date-conflict': '日期信息冲突',
  'time-conflict': '日期与时间读数互相矛盾',
  'missing-date': '缺少录制日期',
  'missing-time-reference': '缺少首样点日内帧数',
  'no-reliable-echo': '缺少可靠共响',
  'same-side': '两台主机'
};

// Absolute recording window on a shared timeline. Midnight is handled by placing
// each file on its own BWF date and adding the first-sample-of-day frame count.
export function recordingWindow(recording) {
  if(!recording.date || recording.startOfDay == null) return null;
  const start = dateToEpochDay(recording.date) * DAY_SECONDS + recording.startOfDay;
  return { start, end: start + recording.duration };
}

export function windowText(window) {
  return window ? `${formatAbsolute(window.start)} – ${formatAbsolute(window.end)}` : '时间未定';
}

function sameStartReading(left, right) {
  return Math.abs(left.startOfDay - right.startOfDay) <= 1 / Math.min(left.rate, right.rate);
}

// Identical within-day readings on different calendar days are a classic mismatch
// trap: the frames-since-midnight read the same but the recordings are a day apart.
export function sameDayReadingMismatch(left, right) {
  if(!left.date || !right.date || left.startOfDay == null || right.startOfDay == null) return false;
  return sameStartReading(left, right) && dateToEpochDay(left.date) !== dateToEpochDay(right.date);
}

function crossesMidnight(window) {
  return Math.floor(window.start / DAY_SECONDS) !== Math.floor(window.end / DAY_SECONDS);
}

function overnightTake(primaryWindow, backupWindow) {
  const midnight = Math.floor(primaryWindow.start / DAY_SECONDS) * DAY_SECONDS + DAY_SECONDS;
  const primarySpans = crossesMidnight(primaryWindow) && primaryWindow.start < midnight;
  const backupSpans = crossesMidnight(backupWindow) && backupWindow.start < midnight;
  return (primarySpans && backupWindow.start >= midnight) || (backupSpans && primaryWindow.start >= midnight);
}

// Confirm that the same live sounds appear in both files at two well-separated
// points, and that the measured clock agrees with the BWF placement. Searching is
// anchored on the expected offset from the two recordings' dates and first
// samples, so a look-alike from another day cannot satisfy the check.
export function confirmAlignment(primary, backup, { radius = .75, threshold = .5 } = {}) {
  const p = recordingWindow(primary), b = recordingWindow(backup);
  if(!p || !b) return { ok: false, reason: 'missing-placement' };
  const overlapStart = Math.max(p.start, b.start), overlapEnd = Math.min(p.end, b.end);
  const overlap = overlapEnd - overlapStart;
  if(overlap < MIN_OVERLAP) return { ok: false, reason: 'overlap-too-short', overlap };

  // Backup local position of primary sample 0: backup starts (b.start - p.start)
  // seconds after the primary, so a late backup implies negative padding.
  const expectedOffset = p.start - b.start;
  const normalized = toRate({ rate: backup.rate, samples: backup.samples }, primary.rate);
  if(normalized.samples.length < primary.rate * .2) return { ok: false, reason: 'recording-too-short', overlap };
  const match = createMatcher(primary.samples, normalized.samples, primary.rate);
  const margin = Math.min(.25, overlap * .2);
  const firstLocal = overlapStart - p.start + margin;
  const secondLocal = overlapStart - p.start + overlap - margin;
  if(secondLocal - firstLocal < .4) return { ok: false, reason: 'overlap-too-short', overlap };

  try {
    // Comparing primary[k] with backup[k + delay]: the same live sound at primary
    // rate index k sits offset seconds into the backup for every k, so the
    // correlation delay equals the constant expectedOffset.
    const first = match(firstLocal, radius, expectedOffset);
    const second = match(secondLocal, radius, expectedOffset);
    const score = Math.min(first.score, second.score);
    if(score < threshold) return { ok: false, reason: 'weak-echo', score, overlap };
    const clock = affineClock(first, second);
    if(Math.abs(clock.offset - expectedOffset) > radius) {
      return { ok: false, reason: 'offset-disagrees', score, overlap, clock };
    }
    return {
      ok: true, score, overlap, clock, expectedOffset,
      anchors: [first, second]
    };
  } catch(error) {
    return { ok: false, reason: 'weak-echo', overlap, message: error.message };
  }
}

// Decide whether a primary and a backup can be the same take. Confirmation needs
// overlapping absolute windows and two live echoes; metadata that contradicts the
// audio stays pending so the crew can correct the date or reselect material.
export function evaluatePair(primary, backup, { alignment } = {}) {
  const pair = [primary.id, backup.id], evidence = [], reasons = [];
  const fail = (tag, text = EVIDENCE_TEXT[tag]) => ({ pair, ok: false, evidence: [...evidence, tag], reasons: [...reasons, text] });
  if(primary.role !== ROLE_PRIMARY || backup.role !== ROLE_BACKUP) return fail(EVIDENCE.SAME_SIDE);

  const missing = [];
  if(!primary.date || !backup.date) missing.push(`${!primary.date ? roleLabel(primary.role) : roleLabel(backup.role)}${ISSUE_TEXT['date-missing']}`);
  if(primary.startOfDay == null || backup.startOfDay == null) missing.push(`${primary.startOfDay == null ? roleLabel(primary.role) : roleLabel(backup.role)}${ISSUE_TEXT['time-reference-missing']}`);
  if(primary.issues.includes('time-conflict') || backup.issues.includes('time-conflict')) missing.push(ISSUE_TEXT['time-conflict']);
  if(missing.length) {
    const tag = !primary.date || !backup.date ? EVIDENCE.MISSING_DATE
      : primary.startOfDay == null || backup.startOfDay == null ? EVIDENCE.MISSING_TIME_REFERENCE
      : EVIDENCE.TIME_CONFLICT;
    evidence.push(tag);
    return { pair, ok: false, evidence, reasons: missing };
  }

  if(sameDayReadingMismatch(primary, backup)) return fail(EVIDENCE.SAME_DAY_READING);

  const p = recordingWindow(primary), b = recordingWindow(backup);
  const overlap = Math.min(p.end, b.end) - Math.max(p.start, b.start);
  if(overlap <= 0) return fail(EVIDENCE.DATE_CONFLICT, `${EVIDENCE_TEXT[EVIDENCE.DATE_CONFLICT]}：录制时段没有重叠`);
  if(overlap < MIN_OVERLAP) return { pair, ok: false, evidence: [...evidence, EVIDENCE.NO_ECHO], reasons: ['录制时段重叠不足一秒'], overlap };

  const overnight = overnightTake(p, b);
  evidence.push(overnight ? EVIDENCE.OVERNIGHT : EVIDENCE.OVERLAP);
  reasons.push(EVIDENCE_TEXT[overnight ? EVIDENCE.OVERNIGHT : EVIDENCE.OVERLAP]);

  const audio = alignment ?? confirmAlignment(primary, backup);
  if(audio.reason === 'offset-disagrees') {
    return { pair, ok: false, evidence: [...evidence, EVIDENCE.DATE_CONFLICT], reasons: ['两处共响的对齐与录制日/首样点读数不符'], overlap, audio };
  }
  if(!audio.ok) {
    return { pair, ok: false, evidence: [...evidence, EVIDENCE.NO_ECHO], reasons: [EVIDENCE_TEXT[EVIDENCE.NO_ECHO]], overlap, audio };
  }
  evidence.push(EVIDENCE.AUDIO, EVIDENCE.SHARED_ECHO);
  reasons.push(EVIDENCE_TEXT[EVIDENCE.SHARED_ECHO]);
  return {
    pair, ok: true, evidence, reasons, overlap, overnight,
    score: audio.score, clock: audio.clock, expectedOffset: audio.expectedOffset,
    primaryWindow: p, backupWindow: b
  };
}

export function pairKey(primaryId, backupId) {
  return `${primaryId}\u0000${backupId}`;
}

export { DAY_SECONDS, splitAbsolute };
