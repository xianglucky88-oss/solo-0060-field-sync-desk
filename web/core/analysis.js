import { toRate,toCommonBand } from './rate-convert.js';
import { createMatcher } from './anchor.js';
import { affineClock } from './drift.js';
import { alignSamples,alignSamplesLegacy } from './warp.js';

// 测量始终在两机共通频带上进行，与交付采样率解耦：
// 主机 16 kHz 只能录到低频，备机 48 kHz 的高频分量先被抗混叠滤波器挡在测量带外。
function measure(reference,recording) {
  const band=toCommonBand(recording,reference.rate);
  return createMatcher(reference.samples,band.samples,reference.rate);
}

// 新交付：保持备机原生宽频采样率（如 48 kHz），帧数严格等于主机有效时段 × 该采样率。
export function synchronize(reference,recording,{ first,last,radius }) {
  const match=measure(reference,recording);
  const anchors=[match(first,radius),match(last,radius)];
  const clock=affineClock(...anchors);
  const frames=Math.round(reference.samples.length/reference.rate*recording.rate);
  const aligned=alignSamples(recording,frames,clock);
  return { anchors,clock,aligned,delivery:'native' };
}

// 原交付：输出随主机采样率、线性插值。两机同为普通同率 PCM16 时与旧版结果一致。
export function synchronizeLegacy(reference,recording,{ first,last,radius }) {
  const normalized=toRate(recording,reference.rate);
  const match=createMatcher(reference.samples,normalized.samples,reference.rate);
  const anchors=[match(first,radius),match(last,radius)];
  const clock=affineClock(...anchors);
  const aligned=alignSamplesLegacy(normalized,reference.samples.length,clock);
  return { anchors,clock,aligned,delivery:'legacy' };
}
