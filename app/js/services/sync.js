// Sync through Firestore's REST API. Every sync pulls the cloud copy, merges it with this
// device (core/merge.js) and pushes the result back.
// Photo images are separate documents: one Firestore document can't be over 1 MB.
import { data, replaceData, saveLocal, STORAGE_KEY, LOCAL_ONLY_KEYS } from './store.js';
import { authFetch } from './auth.js';
import { merge3, deepEqual, sortLogs, NO_BASE } from '../core/merge.js';
import { ensureIds, getImage, putImage, imageFor } from './photos.js';

const DOC_PATH = 'users/andrew'; // where the existing data lives, so it can't change
const BASE_KEY = STORAGE_KEY + '_syncbase';
const DEBOUNCE_MS = 2000;
const MAX_ATTEMPTS = 4;

let timer = null, syncing = false, again = false, lastSyncAt = 0;
export let status = { text: 'Not set up', tone: 'idle' };
const listeners = { status: [], pulled: [], photos: [], done: [] };
export function onSync(event, fn) { listeners[event].push(fn); }
const emit = event => listeners[event].forEach(fn => fn());

function setStatus(text, tone) { status = { text, tone }; emit('status'); }
const clock = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function showIdleStatus() {
  if (!data.firebaseConfig) setStatus('Not set up', 'idle');
  else if (data._lastSync) setStatus('Last synced ' + clock(data._lastSync), 'good');
  else setStatus('Set up, not synced yet', 'busy');
}

const isOn = () => !!data.firebaseConfig;
export const isStale = () => isOn() && !syncing && Date.now() - lastSyncAt > 15000;
export const hasUnsent = () => isOn() && timer !== null;
// This device has seen the other one's changes since it opened, or there's no other one
export const isUpToDate = () => !isOn() || lastSyncAt > 0;

function docUrl(path = DOC_PATH, extra = '') {
  const { projectId, apiKey } = data.firebaseConfig;
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}?key=${apiKey}${extra}`;
}
const photoUrl = id => docUrl(`${DOC_PATH}/photos/${id}`);

// What goes to the cloud: no credentials, and photos without their images
function payload(d) {
  const out = Object.fromEntries(Object.entries(d).filter(([k]) => !LOCAL_ONLY_KEYS.includes(k)));
  out.photos = (d.photos || []).map(p => { const { src: _src, ...rest } = p; return rest; });
  return JSON.parse(JSON.stringify(out));
}

function readBase() {
  try { return JSON.parse(localStorage.getItem(BASE_KEY)) ?? NO_BASE; } catch { return NO_BASE; }
}
function writeBase(base) {
  try { localStorage.setItem(BASE_KEY, JSON.stringify(base)); } catch (e) { console.warn('Could not store the sync base', e); }
}

export function queueSync() {
  if (!isOn()) return;
  setStatus('Waiting to sync', 'busy');
  clearTimeout(timer);
  timer = setTimeout(syncNow, DEBOUNCE_MS);
}

export async function syncNow() {
  if (!isOn()) return;
  if (syncing) { again = true; return; }
  syncing = true;
  clearTimeout(timer);
  timer = null;
  setStatus('Syncing', 'busy');
  try {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      if (await syncOnce()) return;
    }
    throw new Error('kept clashing with another device, will retry');
  } catch (e) {
    console.error('Sync failed', e);
    setStatus(navigator.onLine === false ? 'Offline. Saved here, will sync later' : 'Sync failed: ' + String(e.message || e).slice(0, 80), 'bad');
  } finally {
    syncing = false;
    if (again) { again = false; setTimeout(syncNow, 300); }
  }
}

async function pull() {
  const res = await authFetch(docUrl());
  if (res.status === 404) return { remote: null };
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const doc = await res.json();
  const text = doc.fields?.data?.stringValue;
  return { remote: text ? JSON.parse(text) : null, updateTime: doc.updateTime, writtenAt: doc.fields?.updatedAt?.timestampValue };
}

// One pull, merge, push. False means the other device wrote in between, so go again.
async function syncOnce() {
  const { remote: remoteRaw, updateTime, writtenAt } = await pull();

  // Older versions sometimes kept an image inside the main document
  const inlineImages = new Map();
  if (remoteRaw) {
    ensureIds(remoteRaw);
    for (const p of remoteRaw.photos || []) if (p.src) inlineImages.set(p.id, p.src);
  }
  ensureIds(data);
  const remote = remoteRaw && payload(remoteRaw);
  const local = payload(data);
  let merged = local;
  if (remote) {
    const remoteIsNewer = !!(writtenAt && (!data._lastSync || writtenAt > data._lastSync));
    merged = sortLogs(merge3(readBase(), local, remote, remoteIsNewer));
  }
  const pulled = !deepEqual(local, merged);

  // Nothing is awaited between reading `data` above and replacing it here, so a log saved
  // mid-sync can't be lost
  const localImages = new Map((data.photos || []).filter(p => p.src).map(p => [p.id, p.src]));
  const keep = Object.fromEntries(LOCAL_ONLY_KEYS.filter(k => data[k] !== undefined).map(k => [k, data[k]]));
  replaceData({ ...merged, ...keep });
  for (const p of data.photos) if (localImages.has(p.id)) p.src = localImages.get(p.id);

  for (const [id, src] of inlineImages) {
    try { if (!(await getImage(id))) await putImage(id, src); } catch { /* fetched again next time */ }
  }

  const failed = await uploadPhotos();
  const next = payload(data);
  if (!remote || !deepEqual(next, remote)) {
    const now = new Date().toISOString();
    const guard = updateTime ? '&currentDocument.updateTime=' + encodeURIComponent(updateTime) : '&currentDocument.exists=false';
    const res = await authFetch(docUrl(DOC_PATH, guard), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { data: { stringValue: JSON.stringify(next) }, updatedAt: { timestampValue: now } } }),
    });
    if (!res.ok) {
      const text = await res.text();
      if (res.status === 409 || /FAILED_PRECONDITION|ALREADY_EXISTS/.test(text)) return false;
      throw new Error(`HTTP ${res.status}: ${text}`);
    }
    data._lastSync = now;
  } else {
    data._lastSync = writtenAt || data._lastSync;
  }
  writeBase(next);
  saveLocal();
  lastSyncAt = Date.now();
  setStatus(failed ? `Synced, but ${failed} photo${failed > 1 ? 's' : ''} still to upload` : 'Synced ' + clock(lastSyncAt), failed ? 'busy' : 'good');
  if (pulled && remote) emit('pulled');
  emit('done');
  downloadPhotos();
  return true;
}

async function uploadPhotos() {
  const uploaded = (data._photosUp ||= {});
  let failed = 0;
  for (const p of [...data.photos]) {
    if (uploaded[p.id]) continue;
    const src = await imageFor(p);
    if (!src) continue; // not downloaded to this device yet
    try {
      const res = await authFetch(photoUrl(p.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { src: { stringValue: src }, date: { stringValue: p.date || '' } } }),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      (data._photosUp ||= {})[p.id] = true;
    } catch (e) {
      console.warn('Photo upload failed', p.id, e);
      failed++;
    }
  }
  return failed;
}

async function downloadPhotos() {
  let got = 0;
  for (const p of [...data.photos]) {
    if (await imageFor(p)) continue;
    try {
      const res = await authFetch(photoUrl(p.id));
      const src = res.ok && (await res.json()).fields?.src?.stringValue;
      if (!src) continue;
      await putImage(p.id, src);
      (data._photosUp ||= {})[p.id] = true;
      got++;
    } catch (e) { console.warn('Photo download failed', p.id, e); }
  }
  if (got) { saveLocal(); emit('photos'); }
}

export function deleteCloudPhoto(id) {
  if (isOn()) authFetch(photoUrl(id), { method: 'DELETE' }).catch(() => { /* a leftover image is harmless */ });
}

// Accepts the JSON, or the JavaScript snippet exactly as Firebase shows it
export function parseFirebaseConfig(text) {
  const body = text.match(/\{[\s\S]*\}/)?.[0] || '';
  let config;
  try { config = JSON.parse(body); } catch {
    const json = body
      .replace(/([{,]\s*)([A-Za-z_$][\w$]*)(\s*:)/g, '$1"$2"$3')
      .replace(/'/g, '"')
      .replace(/,(\s*\})/g, '$1');
    try { config = JSON.parse(json); } catch { throw new Error("That doesn't look like a Firebase config"); }
  }
  if (!config.apiKey || !config.projectId) throw new Error('The config needs an apiKey and a projectId');
  return config;
}
