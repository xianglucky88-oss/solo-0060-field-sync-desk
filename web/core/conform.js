// Conforms the aligned backup recording onto the picture timeline.
//
// The picture timeline starts at zero. Calibration gives
//   picture = offset + ratio * host
// so host time is (picture - offset) / ratio. Audio outside the backup
// recording's coverage is written as digital silence at its true position:
// nothing is clamped, trimmed or shifted, so a gap never pulls later sound
// earlier.

import { interpolate } from './interpolate.js';

export const PICTURE_AUDIO_RATE = 48000;

export function pictureAudioFrames(duration, rate = PICTURE_AUDIO_RATE) {
  // Round to the nearest audio frame, as the conforming notes require.
  const frames = Math.round(duration * rate);
  if (!Number.isFinite(frames) || frames <= 0) throw new Error('画面时长无效，无法生成声音。');
  return frames;
}

function requireCalibration(calibration) {
  if (!calibration) throw new Error('需要先用两对拍板完成校准。');
  const { offset, ratio } = calibration;
  if (!Number.isFinite(offset) || !Number.isFinite(ratio) || !(ratio > 0)) {
    throw new Error('拍板校准结果无效。');
  }
}

export function hostTimeForPicture(calibration, pictureTime) {
  requireCalibration(calibration);
  return (pictureTime - calibration.offset) / calibration.ratio;
}

export function pictureTimeForHost(calibration, hostTime) {
  requireCalibration(calibration);
  return calibration.offset + calibration.ratio * hostTime;
}

/**
 * Resample the aligned backup track (host timeline) onto the picture timeline.
 * @param {object} options
 * @param {{samples:Float32Array,rate:number}} options.track aligned backup
 * @param {{offset:number,ratio:number}} options.calibration
 * @param {number} options.duration  picture end (seconds), i.e. last frame end
 * @param {number} [options.rate]    output sample rate (default 48 kHz)
 */
export function conformToPicture({ track, calibration, duration, rate = PICTURE_AUDIO_RATE }) {
  if (!track || !(track.samples instanceof Float32Array)) throw new Error('缺少备机对齐声轨。');
  if (!track.rate) throw new Error('备机对齐声轨缺少采样率。');
  requireCalibration(calibration);
  if (!(duration > 0)) throw new Error('画面时长无效。');
  const frames = pictureAudioFrames(duration, rate);
  const samples = new Float32Array(frames);
  const source = track.samples;
  const lastSourceSample = source.length - 1;
  let covered = 0;
  for (let index = 0; index < frames; index++) {
    const hostTime = hostTimeForPicture(calibration, index / rate);
    const position = hostTime * track.rate;
    if (position >= 0 && position <= lastSourceSample) covered++;
    samples[index] = interpolate(source, position);
  }
  return {
    rate,
    samples,
    frames,
    duration,
    covered,
    silence: frames - covered,
  };
}

/** Host-timeline span covered by the backup track. */
export function backupCoverage(track) {
  if (!track) return null;
  return { start: 0, end: track.samples.length / track.rate };
}

/** Host-timeline span the picture maps onto, for describing coverage gaps. */
export function pictureHostSpan(calibration, duration) {
  return {
    start: hostTimeForPicture(calibration, 0),
    end: hostTimeForPicture(calibration, duration),
  };
}
