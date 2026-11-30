export const DRIFT_LIMIT = 0.025;
export const RESIDUAL_LIMIT_MS = 1;

// 备机时延 d(t) = offset + drift*t，按匹配系数加权做最小二乘拟合。
export function fitClock(correspondences) {
  const n = correspondences.length;
  if (n < 2) return null;
  let sw = 0, st = 0, sd = 0, stt = 0, std = 0;
  for (const point of correspondences) {
    const w = point.score * point.score;
    sw += w;
    st += w * point.time;
    sd += w * point.delay;
    stt += w * point.time * point.time;
    std += w * point.time * point.delay;
  }
  const determinant = sw * stt - st * st;
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-15) return null;
  const drift = (sw * std - st * sd) / determinant;
  const offset = (sd - drift * st) / sw;
  if (!Number.isFinite(drift) || !Number.isFinite(offset)) return null;
  if (Math.abs(drift) > DRIFT_LIMIT) return null;
  const residuals = correspondences.map(point => ({
    anchor: point.anchor,
    residualMs: Math.abs((point.delay - (offset + drift * point.time)) * 1000),
  }));
  if (residuals.some(item => item.residualMs > RESIDUAL_LIMIT_MS)) return null;
  return {
    drift,
    offset,
    anchorIds: correspondences.map(point => point.anchor),
    residuals,
    meanScore: correspondences.reduce((sum, point) => sum + point.score, 0) / n,
  };
}

// 两套时钟是否描述同一个时钟：漂移差与全程时延差都落在测量容差内。
export function sameClock(a, b, spanSeconds) {
  if (!a || !b) return false;
  if (Math.abs(a.drift - b.drift) * 1e6 > 200) return false;
  const endA = a.offset + a.drift * spanSeconds;
  const endB = b.offset + b.drift * spanSeconds;
  if (Math.abs(a.offset - b.offset) * 1000 > 0.5) return false;
  if (Math.abs(endA - endB) * 1000 > 0.5) return false;
  return true;
}
