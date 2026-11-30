import { fitClock, sameClock } from './clock.js';

const MIN_SUPPORT = 3;

// 按锚点编号递增枚举候选对应，使拟合结果在同等覆盖下保持稳定可复现。
function combinations(anchors, picked, index, sink) {
  if (picked.length >= MIN_SUPPORT) sink(picked.slice());
  for (let at = index; at < anchors.length; at++) {
    const candidates = anchors[at].candidates;
    if (!candidates.length) continue;
    for (const candidate of candidates) {
      picked.push({ anchor: anchors[at].id, ...candidate });
      combinations(anchors, picked, at + 1, sink);
      picked.pop();
    }
  }
}

function dedupeClocks(clocks, spanSeconds) {
  const groups = [];
  for (const clock of clocks) {
    const group = groups.find(item => sameClock(item.clock, clock, spanSeconds));
    if (group) group.members.push(clock);
    else groups.push({ clock, members: [clock] });
  }
  return groups.map(group => {
    const best = group.members.reduce((top, clock) =>
      clock.anchorIds.length > top.anchorIds.length ||
      (clock.anchorIds.length === top.anchorIds.length && clock.meanScore > top.meanScore) ? clock : top);
    const support = new Set();
    for (const clock of group.members) for (const id of clock.anchorIds) support.add(id);
    return { clock: best, coverage: support.size, support: [...support], variants: group.members.length };
  });
}

export function arbitrate(anchorResults, spanSeconds) {
  const fits = [];
  combinations(anchorResults, [], 0, picked => {
    const clock = fitClock(picked);
    if (clock) fits.push(clock);
  });

  const perAnchor = anchorResults.map(anchor => {
    if (!anchor.candidates.length) {
      return { id: anchor.id, time: anchor.time, status: 'unmatched', candidates: [] };
    }
    return { id: anchor.id, time: anchor.time, status: 'ambiguous', candidates: anchor.candidates };
  });

  if (!fits.length) {
    return { status: 'undecided', clock: null, aligned: null, anchors: perAnchor, rivals: [], reason: '没有任何三处锚点能共同满足 1 毫秒一致性。' };
  }

  const groups = dedupeClocks(fits, spanSeconds).sort((a, b) => {
    if (b.coverage !== a.coverage) return b.coverage - a.coverage;
    return b.clock.meanScore - a.clock.meanScore;
  });
  const best = groups[0];
  const tied = groups.filter(group => group.coverage === best.coverage);

  if (tied.length > 1) {
    return {
      status: 'undecided',
      clock: null,
      aligned: null,
      anchors: perAnchor,
      rivals: tied.map(group => ({ coverage: group.coverage, clock: group.clock })),
      reason: `有 ${tied.length} 套不同时钟都获得 ${best.coverage} 处锚点支持，测量未决。`,
    };
  }

  const supportIds = new Set(best.support);
  for (const anchor of perAnchor) {
    if (supportIds.has(anchor.id)) anchor.status = 'supporting';
  }
  const supportedCount = perAnchor.filter(anchor => anchor.status === 'supporting').length;
  if (supportedCount < MIN_SUPPORT) {
    return { status: 'undecided', clock: null, aligned: null, anchors: perAnchor, rivals: [], reason: '支持结论的锚点不足三处。' };
  }
  return { status: 'decided', clock: best.clock, aligned: null, anchors: perAnchor, rivals: [], reason: `时钟由 ${supportedCount} 处锚点共同确认。` };
}

export { MIN_SUPPORT };
