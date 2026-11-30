export const MIN_ANCHORS = 4;
export const MAX_ANCHORS = 8;

export function syncSettings(times, radius) {
  if (!Number.isFinite(radius) || radius < 0.02 || radius > 1) {
    throw new Error('搜索范围需在 0.02–1 秒之间。');
  }
  if (!Array.isArray(times) || times.length < MIN_ANCHORS) {
    throw new Error(`请至少在主机轨上指定 ${MIN_ANCHORS} 处锚点。`);
  }
  if (times.length > MAX_ANCHORS) {
    throw new Error(`锚点数量最多为 ${MAX_ANCHORS} 处。`);
  }
  const sorted = [...times].sort((a, b) => a - b);
  for (const time of sorted) {
    if (!Number.isFinite(time) || time < 0.07) throw new Error('锚点需距主机轨起点至少 0.07 秒。');
  }
  for (let index = 1; index < sorted.length; index++) {
    if (sorted[index] - sorted[index - 1] < 0.2) {
      throw new Error('相邻锚点至少相距 0.2 秒，避免重复指定同一个拍板。');
    }
  }
  return { anchors: sorted, radius };
}
