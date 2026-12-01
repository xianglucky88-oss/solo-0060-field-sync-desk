import { alignSamples } from './warp.js';
import { toRate } from './rate-convert.js';
import { encodeWav } from './encode.js';
import { recordingWindow } from './session.js';
import { formatDate, formatTimeOfDay, splitAbsolute } from './calendar.js';

// Render the backup on the primary's timeline: sample 0 of the primary is sample 0
// of the delivery, so both files line up when reopened. The backup's late start
// becomes leading silence and any gap at the tail is padded too. Length always
// equals the primary recording.
export function renderTake(primary, backup, clock) {
  const normalized = toRate({ rate: backup.rate, samples: backup.samples }, primary.rate);
  const offset = clock ? clock.offset : 0;
  const drift = clock ? clock.drift : 0;
  const aligned = alignSamples(normalized, primary.samples.length, { offset, drift });
  const window = recordingWindow(primary);
  const start = window ? splitAbsolute(window.start) : null;
  return {
    rate: primary.rate,
    samples: aligned.samples,
    padded: aligned.padded,
    bext: {
      description: `对齐备机 · ${primary.name ?? primary.id}`,
      originator: 'field-sync-desk',
      originatorReference: `${primary.id}+${backup.id}`,
      date: start ? formatDate(start.date) : primary.dateText,
      time: start ? formatTimeOfDay(start.timeOfDay) : '',
      timeReference: primary.timeReference ?? 0,
      version: 1
    }
  };
}

export function encodeTake(take) {
  return encodeWav(take);
}

function slug(value) {
  return String(value ?? '').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'clip';
}

export function takeFileName(primary, backup) {
  const date = primary.dateText ? primary.dateText.replace(/[^\d-]/g, '-') : 'undated';
  const pit = primary.timeReference != null ? String(primary.timeReference).padStart(9, '0') : '000000000';
  const rate = String(primary.rate).padStart(5, '0');
  return `sync-${date}-${pit}-${rate}Hz-${slug(primary.name ?? primary.id)}__${slug(backup.name ?? backup.id)}.wav`;
}
