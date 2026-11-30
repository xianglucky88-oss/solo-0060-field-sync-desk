import { bestDelay } from './search.js';
import { correlation } from './correlation.js';

const SCORE_MIN = 0.45;
// 同一次拍板的自相关波纹在主峰两侧约 25ms 内成串分布。
const RIPPLE_GAP_SECONDS = 0.025;
// 独立峰需达到当前最强峰的该比例；低于此值的相关波纹并入主峰，不另算一次拍板。
const INDEPENDENT_RATIO = 0.88;
// 粗扫描步长（秒）：远小于拍板包络宽度，保证真峰不会落在扫描点之间。
const SCAN_STEP_SECONDS = 0.002;
const REFINE_RADIUS = 4;
const MAX_CANDIDATES = 5;

function localExtrema(candidates) {
  const extrema = [];
  for (let index = 1; index < candidates.length - 1; index++) {
    if (candidates[index].score > candidates[index - 1].score &&
        candidates[index].score >= candidates[index + 1].score) {
      extrema.push(candidates[index]);
    }
  }
  return extrema;
}

// 把时间上紧邻的峰聚成一个簇，只保留每个簇的最强峰。
function clusterByGap(peaks, gapSamples, positionOf) {
  const clusters = [];
  for (const peak of peaks) {
    const last = clusters[clusters.length - 1];
    if (last && positionOf(peak) - positionOf(last.peak) <= gapSamples) {
      if (peak.score > last.peak.score) last.peak = peak;
    } else {
      clusters.push({ peak });
    }
  }
  return clusters.map(({ peak }) => peak);
}

// 显著性选择：以全局最强峰为基准，弱于 INDEPENDENT_RATIO 比例的都是同一次拍板的
// 自相关波纹，仅保留足够强、且时间上独立的峰作为不同拍板候选。
function selectIndependent(peaks, rippleSamples) {
  const ordered = peaks.slice().sort((left, right) => right.score - left.score);
  if (!ordered.length) return [];
  const strongest = ordered[0].score;
  const threshold = strongest * INDEPENDENT_RATIO;
  const kept = [];
  for (const peak of ordered) {
    if (peak.score < threshold) continue;
    if (kept.some(other => Math.abs(other.delaySamples - peak.delaySamples) <= rippleSamples)) continue;
    kept.push(peak);
  }
  return kept;
}

// 亚采样相关系数：对备机信号做线性插值后与主机窗口求皮尔逊相关。
function fractionalScore(a, b, start, width, position) {
  let x = 0, y = 0, xx = 0, yy = 0, xy = 0;
  for (let index = 0; index < width; index++) {
    const left = a[start + index];
    const base = position + index;
    const floor = Math.floor(base);
    const part = base - floor;
    const right = (b[floor] ?? 0) * (1 - part) + (b[floor + 1] ?? 0) * part;
    x += left; y += right; xx += left * left; yy += right * right; xy += left * right;
  }
  const denominator = Math.sqrt(Math.max(0, xx - x * x / width) * Math.max(0, yy - y * y / width));
  return denominator > 1e-10 ? (xy - x * y / width) / denominator : -1;
}

// 在整数峰附近做亚采样插值扫描定位分数时延。
function refineFractional(a, b, start, width, integerDelay) {
  const step = 0.1;
  const scores = [];
  for (let fraction = -10; fraction <= 10; fraction++) {
    scores.push({ fraction, score: fractionalScore(a, b, start, width, start + integerDelay + fraction * step) });
  }
  let top = 0;
  for (let index = 1; index < scores.length; index++) {
    if (scores[index].score > scores[top].score) top = index;
  }
  let shift = scores[top].fraction * step;
  if (top > 0 && top < scores.length - 1) {
    const left = scores[top - 1].score, center = scores[top].score, right = scores[top + 1].score;
    const denom = left - 2 * center + right;
    if (Number.isFinite(denom) && Math.abs(denom) > 1e-12) {
      shift += step * 0.5 * (left - right) / denom;
    }
  }
  return { delaySamples: integerDelay + shift, score: scores[top].score };
}

export function createPeakFinder(a, b, rate) {
  const scanStep = Math.max(1, Math.round(SCAN_STEP_SECONDS * rate));
  return (time, radius) => {
    const center = Math.round(time * rate);
    const width = Math.round(rate * 0.06);
    const start = center - Math.floor(width / 2);
    if (start < 0 || start + width > a.length) {
      throw new Error('锚点距主机轨边缘至少需要 0.04 秒。');
    }
    const span = Math.round(radius * rate);
    const first = Math.max(-span, -start);
    const last = Math.min(span, b.length - start - width);
    if (last < first) return [];

    // 全分辨率大步长扫描，避开块平均对窄带信号的相位反转。
    const grid = [];
    for (let delay = first; delay <= last; delay += scanStep) {
      grid.push({ delay, score: correlation(a, b, start, start + delay, width) });
    }
    const reliable = localExtrema(grid).filter(item => item.score >= SCORE_MIN);
    // 用小时间窗合并同一次拍板的紧邻周期波纹，得到待精修的粗峰。
    const gapSteps = Math.max(1, Math.round(RIPPLE_GAP_SECONDS * rate / scanStep));
    const coarsePeaks = clusterByGap(reliable, gapSteps, peak => peak.delay);

    const refined = coarsePeaks.map(peak => {
      const minimum = Math.max(first, peak.delay - REFINE_RADIUS * scanStep);
      const maximum = Math.min(last, peak.delay + REFINE_RADIUS * scanStep);
      const integerPeak = bestDelay(a, b, start, width, minimum, maximum);
      const detail = refineFractional(a, b, start, width, integerPeak.delay);
      return {
        time: center / rate,
        delay: detail.delaySamples / rate,
        delaySamples: detail.delaySamples,
        score: detail.score,
        reliable: detail.score >= SCORE_MIN,
      };
    }).filter(candidate => candidate.reliable);

    // 按显著性区分独立拍板与同峰波纹，再收敛可能重复的精修结果。
    const rippleSamples = RIPPLE_GAP_SECONDS * rate;
    const independent = selectIndependent(refined, rippleSamples);
    return independent.sort((left, right2) => right2.score - left.score).slice(0, MAX_CANDIDATES)
      .map(({ time: anchorTime, delay, score, reliable: ok }) => ({ time: anchorTime, delay, score, reliable: ok }));
  };
}

export { SCORE_MIN, RIPPLE_GAP_SECONDS, INDEPENDENT_RATIO, MAX_CANDIDATES };
