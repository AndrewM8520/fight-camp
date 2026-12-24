// Your data: one object, saved to localStorage on every change and synced from there.
// Photo images are the exception; they live in IndexedDB (photos.js).

// These names are where existing installs keep their data. Changing one loses it.
export const STORAGE_KEY = 'andrew_fitcamp_v1';
const UNREADABLE_KEY = STORAGE_KEY + '_unreadable';

// Never leave this device: credentials and sync bookkeeping
export const LOCAL_ONLY_KEYS = ['firebaseConfig', '_lastSync', '_photosUp', '_auth'];
// Never written to a backup file, which may end up in email or a shared folder. alertsId is
// the address the server keeps your alerts under, so anyone who has it could change them.
const SECRET_KEYS = [...LOCAL_ONLY_KEYS, 'anthropicKey', 'alertsId'];

const DEFAULTS = {
  profile: { height: 180, age: 20, goalWeight: 78, benchGoal: 60, sex: 'M' },
  weights: [], lifts: [], cardio: [], mt: [], food: [], photos: [],
  meals: [],         // saved meals, with the numbers for one portion
  techniques: [],    // the Muay Thai notebook
  checkins: {},      // { 'YYYY-MM-DD': { sleep: 7.5, feel: 4, sore: ['Shins'] } }
  habits: {},        // { 'YYYY-MM-DD': { teethAM: true, ... } }
  blockDone: {},     // { 'YYYY-MM-DD': ['Upper A'] }
  planNotes: {},     // { 'Upper A': 'your own note' }
  ruStats: {},
  firebaseConfig: null,
  anthropicKey: null,
};

export let data = load();

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    return withDefaults(raw ? JSON.parse(raw) : {});
  } catch (e) {
    console.error('Saved data could not be read', e);
    // Keep the unreadable copy: the next save would otherwise overwrite it
    try { if (raw) localStorage.setItem(UNREADABLE_KEY, raw); } catch { /* storage unavailable */ }
    return withDefaults({});
  }
}

export function withDefaults(d) {
  const defaults = structuredClone(DEFAULTS);
  return { ...defaults, ...d, profile: { ...defaults.profile, ...d.profile } };
}

export function replaceData(next) { data = withDefaults(next); }

const listeners = { save: [], error: [] };
export function onStore(event, fn) { listeners[event].push(fn); }

// Save without starting a sync. Used by the sync itself.
export function saveLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.error('Local save failed', e);
    listeners.error.forEach(fn => fn(e));
  }
}

export function save() {
  saveLocal();
  listeners.save.forEach(fn => fn());
}

export function withoutSecrets(d) {
  return Object.fromEntries(Object.entries(d).filter(([k]) => !SECRET_KEYS.includes(k)));
}

// A backup replaces your logs but never this device's sign-in, sync setup or API key
export function restoreBackup(backup) {
  if (!backup || typeof backup !== 'object' || Array.isArray(backup) || !(backup.profile || backup.weights || backup.habits)) {
    throw new Error("That file isn't a Fight Camp backup");
  }
  const keep = Object.fromEntries(SECRET_KEYS.filter(k => data[k] !== undefined).map(k => [k, data[k]]));
  replaceData({ ...withoutSecrets(backup), ...keep });
}
