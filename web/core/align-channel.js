import { interpolate } from './interpolate.js';

// 按 master→local 时钟，把本机录音重采样到 master 轴（master 采样率、master 帧数）。
// 头尾缺少实录的位置只在本声道补静音，并统计补静音帧数。
export function alignChannel(track, frames, clock) {
  const rate = track.rate;
  let padded = 0;
  const samples = Float32Array.from({ length: frames }, (_, index) => {
    const masterTime = index / rate;
    const localPosition = masterTime * (1 + clock.drift) * rate + clock.offset * rate;
    if (localPosition < 0 || localPosition > track.samples.length - 1) {
      padded++;
      return 0;
    }
    return interpolate(track.samples, localPosition);
  });
  return { rate, samples, padded };
}
