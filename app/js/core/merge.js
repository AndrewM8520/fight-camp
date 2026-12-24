// Three-way merge for syncing. "Base" is the last copy both sides agreed on: whatever each
// device changed since then is kept, so logging on the phone and the laptop never
// overwrites the other, and deletes and un-ticks carry across.

// First sync on a device: there's no shared history yet, so keep everything from both sides
export const NO_BASE = Symbol('no base');

export function isPlainObject(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }

export function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  const keysA = Object.keys(a).filter(k => a[k] !== undefined);
  const keysB = Object.keys(b).filter(k => b[k] !== undefined);
  return keysA.length === keysB.length && keysA.every(k => deepEqual(a[k], b[k]));
}

// JSON that ignores key order, to recognise the same entry from two devices
function stableKey(x) {
  if (Array.isArray(x)) return '[' + x.map(stableKey).join(',') + ']';
  if (isPlainObject(x)) {
    return '{' + Object.keys(x).filter(k => x[k] !== undefined).sort()
      .map(k => JSON.stringify(k) + ':' + stableKey(x[k])).join(',') + '}';
  }
  return JSON.stringify(x);
}

export function merge3(base, local, remote, preferRemote = false) {
  if (deepEqual(local, remote)) return local;
  if (base === NO_BASE) {
    if (local === undefined) return remote;
    if (remote === undefined) return local;
  } else {
    if (deepEqual(local, base)) return remote;
    if (deepEqual(remote, base)) return local;
  }
  if (isPlainObject(local) && isPlainObject(remote)) {
    const out = {};
    for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const b = base === NO_BASE ? NO_BASE : isPlainObject(base) ? base[k] : undefined;
      const value = merge3(b, local[k], remote[k], preferRemote);
      if (value !== undefined) out[k] = value;
    }
    return out;
  }
  if (Array.isArray(local) && Array.isArray(remote)) return mergeArrays(base, local, remote, preferRemote);
  // Both changed the same value: this device wins, as it's what you just did. On a first
  // sync the newer side wins.
  return base === NO_BASE && preferRemote ? remote : local;
}

function mergeArrays(base, local, remote, preferRemote) {
  const baseItems = base === NO_BASE ? NO_BASE : Array.isArray(base) ? base : [];
  const everything = [...local, ...remote, ...(baseItems === NO_BASE ? [] : baseItems)];
  const hasIds = everything.length > 0 && everything.every(x => isPlainObject(x) && x.id !== undefined && x.id !== null);
  return hasIds ? mergeById(baseItems, local, remote, preferRemote) : mergeEntries(baseItems, local, remote);
}

// Photos, saved meals and techniques: merged record by record, so an edit on one device and an add on
// the other both land
function mergeById(base, local, remote, preferRemote) {
  const byId = items => new Map(items.map(x => [x.id, x]));
  const l = byId(local), r = byId(remote), b = base === NO_BASE ? null : byId(base);
  const ids = [...l.keys(), ...[...r.keys()].filter(id => !l.has(id))];
  return ids.map(id => merge3(b ? b.get(id) : NO_BASE, l.get(id), r.get(id), preferRemote)).filter(x => x !== undefined);
}

// Log entries have no ids. Copies of each distinct entry = local + remote - base: adds
// from both sides are kept, and a delete on either side sticks.
function mergeEntries(base, local, remote) {
  const count = items => {
    const counts = new Map();
    for (const x of items) counts.set(stableKey(x), (counts.get(stableKey(x)) || 0) + 1);
    return counts;
  };
  const l = count(local), r = count(remote), b = base === NO_BASE ? null : count(base);
  const wanted = new Map();
  for (const key of new Set([...l.keys(), ...r.keys()])) {
    const inLocal = l.get(key) || 0, inRemote = r.get(key) || 0;
    wanted.set(key, b ? Math.max(0, inLocal + inRemote - (b.get(key) || 0)) : Math.max(inLocal, inRemote));
  }
  const out = [];
  for (const x of [...local, ...remote]) {
    const key = stableKey(x);
    if (wanted.get(key) > 0) { out.push(x); wanted.set(key, wanted.get(key) - 1); }
  }
  return out;
}

// The rest of the app expects weigh-ins oldest first and logs newest first
export function sortLogs(d) {
  const byDate = (a, b) => (a.date || '').localeCompare(b.date || '');
  if (Array.isArray(d.weights)) d.weights.sort(byDate);
  for (const k of ['lifts', 'mt', 'cardio', 'food', 'photos']) {
    if (Array.isArray(d[k])) d[k].sort((a, b) => byDate(b, a));
  }
  return d;
}
