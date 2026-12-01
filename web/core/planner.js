import { ROLE_BACKUP, ROLE_PRIMARY } from './recording.js';
import { evaluatePair, pairKey } from './session.js';

const edgeKey = edge => pairKey(edge.primaryId, edge.backupId);

// Max bipartite matching (Kuhn). `forced` pins one edge and `banned` removes an
// edge, which is enough to ask "is this pair in every / some maximum arrangement".
export function maximumMatchingSize(edges, { forced = null, banned = null } = {}) {
  const adjacency = new Map();
  for(const edge of edges) {
    if(banned && edgeKey(edge) === edgeKey(banned)) continue;
    if(!adjacency.has(edge.primaryId)) adjacency.set(edge.primaryId, []);
    adjacency.get(edge.primaryId).push(edge.backupId);
  }
  const matchBackup = new Map();
  let size = 0;
  if(forced) {
    if(banned && edgeKey(forced) === edgeKey(banned)) return -1;
    if(!(adjacency.get(forced.primaryId) || []).includes(forced.backupId)) return -1;
    matchBackup.set(forced.backupId, forced.primaryId);
    size = 1;
  }
  function augment(primaryId, seen) {
    for(const backupId of adjacency.get(primaryId) || []) {
      if(seen.has(backupId)) continue;
      seen.add(backupId);
      const holder = matchBackup.get(backupId);
      // The pinned pair must survive, so nobody may displace the forced primary.
      if(holder === undefined || (holder !== forced?.primaryId && augment(holder, seen))) {
        matchBackup.set(backupId, primaryId);
        return true;
      }
    }
    return false;
  }
  for(const primaryId of adjacency.keys()) {
    if(forced && primaryId === forced.primaryId) continue;
    if(augment(primaryId, new Set())) size++;
  }
  return size;
}

// Classify usable edges into pairs that appear in every maximum arrangement
// (auto-confirmable) and pairs that appear only in some (disputed).
function classify(edges) {
  const maximum = maximumMatchingSize(edges);
  const confirmed = [], disputed = [];
  for(const edge of edges) {
    if(maximumMatchingSize(edges, { forced: edge }) < maximum) continue;
    (maximumMatchingSize(edges, { banned: edge }) < maximum ? confirmed : disputed).push(edge);
  }
  return { maximum, confirmed, disputed };
}

// Evaluate every primary/backup combination, then keep only the pairs that can
// form the largest possible number of same-take sessions. A pair is auto-confirmed
// only when every maximum arrangement contains it; the rest are disputed and left
// for the sound crew. No recording is ever used in more than one take.
//
// `pins` are pairs the crew has decided explicitly (pairKey ordered primary first)
// and `excludes` forbids pairs. Decisions are honoured before the optimal match.
export function planSessions(recordings, { pins = [], excludes = [], alignments = null } = {}) {
  const primaries = recordings.filter(recording => recording.role === ROLE_PRIMARY);
  const backups = recordings.filter(recording => recording.role === ROLE_BACKUP);
  const byPair = new Map();
  const evaluations = [];
  for(const primary of primaries) {
    for(const backup of backups) {
      const alignment = alignments?.get(pairKey(primary.id, backup.id));
      const evaluation = evaluatePair(primary, backup, alignment === undefined ? {} : { alignment });
      evaluations.push(evaluation);
      byPair.set(pairKey(primary.id, backup.id), evaluation);
    }
  }

  const used = new Set();
  const confirmed = [], pinWarnings = [];
  let pinnedCount = 0;
  for(const pin of pins) {
    const evaluation = byPair.get(pin);
    if(!evaluation) { pinWarnings.push({ pair: pin, warning: '配对的素材不存在' }); continue; }
    if(!evaluation.ok) { pinWarnings.push({ pair: pin, warning: evaluation.reasons.join('；') }); continue; }
    if(used.has(evaluation.pair[0]) || used.has(evaluation.pair[1])) { pinWarnings.push({ pair: pin, warning: '该素材已归入其他场次' }); continue; }
    evaluation.pair.forEach(id => used.add(id));
    pinnedCount++;
    confirmed.push({ ...evaluation, status: 'confirmed', pinned: true });
  }

  const excluded = new Set(excludes);
  const remaining = evaluations.filter(evaluation =>
    evaluation.ok && !excluded.has(pairKey(evaluation.pair[0], evaluation.pair[1]))
    && !used.has(evaluation.pair[0]) && !used.has(evaluation.pair[1]));
  const edges = remaining.map(evaluation => ({ primaryId: evaluation.pair[0], backupId: evaluation.pair[1] }));
  const { maximum, confirmed: confirmedEdges, disputed: disputedEdges } = classify(edges);
  const disputed = [];
  const seenEdge = new Set([...confirmedEdges, ...disputedEdges].map(edgeKey));
  for(const evaluation of remaining) {
    const key = pairKey(evaluation.pair[0], evaluation.pair[1]);
    if(!seenEdge.has(key)) continue;
    if(confirmedEdges.some(edge => edgeKey(edge) === key)) {
      evaluation.pair.forEach(id => used.add(id));
      confirmed.push({ ...evaluation, status: 'confirmed' });
    } else {
      disputed.push({ ...evaluation, status: 'disputed' });
    }
  }

  const held = [];
  const disputedIds = new Set(disputed.flatMap(evaluation => evaluation.pair));
  for(const recording of recordings) {
    if(used.has(recording.id) || disputedIds.has(recording.id)) continue;
    if(recording.role !== ROLE_PRIMARY && recording.role !== ROLE_BACKUP) {
      held.push({ recording, reason: 'role-unknown', blockers: ['未标明主备角色'] });
      continue;
    }
    const relevant = evaluations.filter(evaluation => evaluation.pair.includes(recording.id));
    // Ignore the generic "no overlap" verdict when a metadata problem is the real
    // blocker, so the crew sees the fixable cause first.
    const metadataIssues = recording.issues.filter(issue => issue !== 'role-unknown');
    const blockers = [...new Set(relevant.flatMap(evaluation => evaluation.reasons))];
    held.push({
      recording,
      reason: metadataIssues[0] ?? (relevant.length ? 'no-overlap' : 'no-counterpart'),
      blockers: blockers.length ? blockers : ['没有可配对的同场素材']
    });
  }

  return { maximum: pinnedCount + maximum, confirmed, disputed, held, evaluations, pinWarnings };
}
