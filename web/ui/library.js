import { describeRecording, detectRole, ROLE_UNKNOWN } from '../core/recording.js';
import { pairKey } from '../core/session.js';

let sequence = 0;

export function newId(name) {
  sequence++;
  return `${name.replace(/[^\w.-]+/g, '_') || 'clip'}#${sequence}`;
}

// Holds every imported recording plus the crew's manual decisions. Recordings are
// stored as raw decoded tracks so re-describing them after a metadata override is
// cheap; derived descriptors are computed on demand.
export function createLibrary() {
  let items = [];
  const pins = new Map();      // pairKey(primary,backup) -> { primary, backup }
  const excludes = new Map();  // pairKey -> { primary, backup }
  const listeners = new Set();
  const notify = () => listeners.forEach(listener => listener());

  function describe(item) {
    return describeRecording({
      id: item.id,
      name: item.name,
      role: item.roleOverride ?? detectRole(item.name, item.track.bext),
      track: item.track,
      dateOverride: item.dateOverride
    });
  }

  function descriptors() {
    return items.map(describe);
  }

  // `silent` defers the replan notification so a multi-file import is planned once.
  function add(name, track, { silent = false } = {}) {
    const id = newId(name);
    items.push({ id, name, track, roleOverride: null, dateOverride: undefined });
    if(!silent) notify();
    return id;
  }

  function setRole(id, role) {
    const item = items.find(entry => entry.id === id);
    if(!item) return;
    item.roleOverride = role === ROLE_UNKNOWN ? null : role;
    pruneDecisions();
    notify();
  }

  function setDate(id, text) {
    const item = items.find(entry => entry.id === id);
    if(!item) return;
    item.dateOverride = text.trim() === '' ? undefined : text.trim();
    pruneDecisions();
    notify();
  }

  function pruneDecisions() {
    const known = new Set(items.map(item => item.id));
    for(const [key, pair] of pins) if(!known.has(pair.primary) || !known.has(pair.backup)) pins.delete(key);
    for(const [key, pair] of excludes) if(!known.has(pair.primary) || !known.has(pair.backup)) excludes.delete(key);
  }

  function remove(id) {
    items = items.filter(item => item.id !== id);
    pruneDecisions();
    notify();
  }

  function reset() {
    items = [];
    pins.clear(); excludes.clear();
    notify();
  }

  // Pinning a pair decides it belongs to one take; the crew can always undo it.
  function pin(primaryId, backupId) {
    const key = pairKey(primaryId, backupId);
    excludes.delete(key);
    pins.set(key, { primary: primaryId, backup: backupId });
    notify();
  }

  function exclude(primaryId, backupId) {
    const key = pairKey(primaryId, backupId);
    pins.delete(key);
    excludes.set(key, { primary: primaryId, backup: backupId });
    notify();
  }

  function undecide(primaryId, backupId) {
    pins.delete(pairKey(primaryId, backupId));
    excludes.delete(pairKey(primaryId, backupId));
    notify();
  }

  return {
    add, remove, reset, setRole, setDate, descriptors, refresh: notify,
    pin, exclude, undecide,
    get pins() { return [...pins.keys()]; },
    get excludes() { return [...excludes.keys()]; },
    get pinnedPairs() { return [...pins.values()]; },
    get excludedPairs() { return [...excludes.values()]; },
    get items() { return items; },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  };
}
