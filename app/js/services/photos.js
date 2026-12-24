// Progress photos. Images go in IndexedDB, not localStorage: localStorage stops at about
// 5 MB for the whole app, and once photos filled it nothing else could be saved either.
// The main data only holds each photo's { id, date }.
import { data, saveLocal } from './store.js';

const DB_NAME = 'fight-camp', STORE = 'photos';
const MAX_SIDE = 1000, JPEG_QUALITY = 0.78;

let opening = null;
function open() {
  opening ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function run(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const getImage = id => run('readonly', s => s.get(id));
export const putImage = (id, src) => run('readwrite', s => s.put(src, id));
export const removeImage = id => run('readwrite', s => s.delete(id));

// The image for a photo record, wherever it is
export async function imageFor(photo) {
  if (photo.src) return photo.src;
  try { return (await getImage(photo.id)) || null; } catch { return null; }
}

function hash(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function ensureIds(d) {
  for (const p of d.photos || []) p.id ||= 'p' + hash((p.date || '') + '|' + (p.src || ''));
}

// Moves images saved inside the main data (older versions, or an imported backup) into
// IndexedDB. Each one is read back before the original is dropped. If IndexedDB isn't
// available they simply stay where they are.
export async function moveImagesOut() {
  ensureIds(data);
  let moved = 0;
  for (const p of data.photos || []) {
    if (!p.src) continue;
    const src = p.src;
    try {
      await putImage(p.id, src);
      if ((await getImage(p.id)) !== src) continue;
    } catch (e) {
      console.warn('Photo stays in the main data', p.id, e);
      return moved;
    }
    // A sync may have replaced the record while we waited, so look it up again
    const current = data.photos.find(x => x.id === p.id);
    if (current) delete current.src;
    moved++;
  }
  if (moved) saveLocal();
  return moved;
}

export async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const ratio = Math.min(MAX_SIDE / img.width, MAX_SIDE / img.height, 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * ratio);
    canvas.height = Math.round(img.height * ratio);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Shrinks and stores the image, and returns the record to add to data.photos
export async function storePhoto(file, date) {
  const src = await shrink(file);
  const photo = { id: 'p' + hash(date + '|' + src), date };
  try { await putImage(photo.id, src); } catch { photo.src = src; }
  return photo;
}
