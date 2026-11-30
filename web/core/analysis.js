import { toRate } from './rate-convert.js';
import { createMatcher } from './anchor.js';
import { affineClock } from './drift.js';
import { alignSamples } from './warp.js';

// 备机重采样与匹配器只取决于两份素材，片头证据复用时无需重建。
export function prepareMatch(reference,recording) {
  const normalized=toRate(recording,reference.rate);
  const match=createMatcher(reference.samples,normalized.samples,reference.rate);
  return { normalized,match };
}

// 规范的单次测量：两个锚点都重新搜索，再推导时钟并对齐输出。
// 任何复用片头缓存的路径都必须与本函数得到完全一致的数值。
export async function measureTracks(reference,recording,{ first,last,radius },signal) {
  const { normalized,match }=prepareMatch(reference,recording);
  const anchors=[await match(first,radius,signal), await match(last,radius,signal)];
  const clock=affineClock(...anchors);
  const aligned=await alignSamples(normalized,reference.samples.length,clock,signal);
  return { anchors,clock,aligned };
}
