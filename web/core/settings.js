// 共响证据边的输入校验。每对机器需要 base 机轴上两处共响时刻和搜索半径。
export function edgeSettings({ first, last, radius }) {
  if (![first, last, radius].every(Number.isFinite) ||
      first < .07 || last - first < .5 || radius < .02 || radius > 1) {
    throw new Error('每对共响的两处时刻至少相距 0.5 秒，搜索范围为 0.02–1 秒。');
  }
  return { first, last, radius };
}
