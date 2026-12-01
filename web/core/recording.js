import { DAY_SECONDS, parseDate, parseTimeOfDay } from './calendar.js';

export const ROLE_PRIMARY = 'primary';
export const ROLE_BACKUP = 'backup';
export const ROLE_UNKNOWN = 'unknown';

const ROLE_WORDS = [
  [ROLE_PRIMARY, /(?:主机|主轨|主录音|主份|primary|master|main(?:-|\b)|ref(?:erence)?\b)/gi],
  [ROLE_BACKUP, /(?:备机|备轨|备录音|备份|backup|secondary|slave|alt(?:ernate)?\b)/gi]
];

// Whichever role word appears first in the label wins, so a description such as
// "对齐备机 · 主机A" still reads as the backup copy it now is.
export function detectRole(name, bext) {
  const haystack = [name, bext?.description, bext?.originatorReference].filter(Boolean).join(' ');
  let best = null;
  for(const [role, pattern] of ROLE_WORDS) {
    pattern.lastIndex = 0;
    const match = pattern.exec(haystack);
    if(match && (!best || match.index < best.index)) best = { role, index: match.index };
  }
  return best ? best.role : ROLE_UNKNOWN;
}

export function normalizeRole(role) {
  return [ROLE_PRIMARY, ROLE_BACKUP].includes(role) ? role : ROLE_UNKNOWN;
}

function cleanDateText(text) {
  if(typeof text !== 'string') return null;
  const trimmed = text.trim();
  if(!trimmed || /^0{4}[-:.\/]0{2}[-:.\/]0{2}$/.test(trimmed)) return null;
  return trimmed;
}

function cleanTimeText(text) {
  if(typeof text !== 'string') return null;
  const trimmed = text.trim();
  return trimmed || null;
}

// Build a normalized recording descriptor from a decoded track plus operator
// overrides. Placement always uses the BWF first-sample-of-local-midnight frame
// count against the file's own date; wall-clock text alone never proves a take.
export function describeRecording({ id, name, track, role, dateOverride = undefined }) {
  const rate = track.rate, bext = track.bext || null;
  const frames = track.samples.length;
  const dateText = cleanDateText(dateOverride !== undefined ? dateOverride : bext?.date);
  const date = parseDate(dateText);
  const timeText = cleanTimeText(bext?.time);
  const timeOfDay = parseTimeOfDay(timeText);

  let timeReference = Number.isFinite(bext?.timeReference) ? Math.trunc(bext.timeReference) : null;
  if(timeReference != null && (!Number.isInteger(timeReference) || timeReference < 0 || timeReference >= rate * DAY_SECONDS)) timeReference = null;

  const startOfDay = timeReference != null ? timeReference / rate : null;
  const issues = [];
  if(!dateText) issues.push('date-missing');
  else if(!date) issues.push('date-invalid');
  if(timeReference == null) issues.push('time-reference-missing');
  if(timeReference != null && timeOfDay != null && Math.abs(timeReference / rate - timeOfDay) > 2) issues.push('time-conflict');
  const resolvedRole = normalizeRole(role ?? detectRole(name, bext));
  if(resolvedRole === ROLE_UNKNOWN) issues.push('role-unknown');

  return {
    id, name, role: resolvedRole,
    rate, channels: track.channels ?? 1, frames, duration: frames / rate,
    samples: track.samples, source: track, bext,
    dateText, date, timeReference, timeText, timeOfDay, startOfDay,
    issues
  };
}

export function roleLabel(role) {
  return role === ROLE_PRIMARY ? '主机' : role === ROLE_BACKUP ? '备机' : '未定';
}

export const ISSUE_TEXT = {
  'date-missing': '缺少录制日期',
  'date-invalid': '录制日期无效',
  'time-reference-missing': '缺少首样点日内帧数',
  'time-conflict': '日期与时间读数互相矛盾',
  'role-unknown': '未标明主备角色',
  'no-counterpart': '没有对应角色素材',
  'no-overlap': '录制时段不重叠',
  'disputed': '存在争用，需要声务决定'
};
