import { toRate } from './rate-convert.js';
import { createPeakFinder } from './peaks.js';
import { arbitrate } from './arbiter.js';
import { alignSamples } from './warp.js';

export function synchronize(reference, recording, { anchors, radius }) {
  const normalized = toRate(recording, reference.rate);
  const findPeaks = createPeakFinder(reference.samples, normalized.samples, reference.rate);
  const anchorResults = anchors.map((time, id) => {
    let candidates = [];
    let error = null;
    try {
      candidates = findPeaks(time, radius);
    } catch (problem) {
      error = problem.message;
    }
    return { id, time, candidates, error };
  });
  const spanSeconds = reference.samples.length / reference.rate;
  const verdict = arbitrate(anchorResults, spanSeconds);
  if (verdict.status === 'decided') {
    verdict.aligned = alignSamples(normalized, reference.samples.length, verdict.clock);
  }
  verdict.anchorResults = anchorResults;
  return verdict;
}
