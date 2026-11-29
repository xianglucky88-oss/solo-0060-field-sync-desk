import { toRate } from './rate-convert.js';
import { createMatcher } from './anchor.js';
import { affineClock } from './drift.js';
import { alignSamples } from './warp.js';
export function synchronize(reference,recording,{ first,last,radius }) {
  const normalized=toRate(recording,reference.rate);
  const match=createMatcher(reference.samples,normalized.samples,reference.rate);
  const anchors=[match(first,radius),match(last,radius)];
  const clock=affineClock(...anchors);
  return { anchors,clock,aligned:alignSamples(normalized,reference.samples.length,clock) };
}
