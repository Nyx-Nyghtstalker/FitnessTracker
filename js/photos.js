// Progress photos: stored only on this phone in IndexedDB (not in localStorage,
// not in the main backup). Each photo is resized and re-compressed before it is
// saved, which also drops the camera's location data. One photo per date and pose:
// adding another for the same date and pose replaces it. See D-021.
import { isDateString } from './dates.js';

export const POSES = [{ id: 'front', label: 'Front' }, { id: 'side', label: 'Side' }];
export const MAX_EDGE = 1280; // px on the long side
export const QUALITY = 0.8; // JPEG
const DB_NAME = 'fitnessTracker.photos';
const STORE = 'photos';
export const PHOTO_BACKUP_KIND = 'photos';
export const PHOTO_SCHEMA = 1;
const APP_ID = 'FitnessTracker';

export const photoId = (date, pose) => `${date}-${pose}`;

// ---------- pure helpers (tested in Node) ----------
export function fitSize(w, h, max = MAX_EDGE) {
  if (!(w > 0 && h > 0)) return { width: 0, height: 0 };
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.round(w * k), height: Math.round(h * k) };
}

export function cleanMeta(p) {
  if (!p || typeof p !== 'object' || !isDateString(p.date) || !POSES.some((x) => x.id === p.pose)) return null;
  return {
    id: photoId(p.date, p.pose), date: p.date, pose: p.pose,
    type: typeof p.type === 'string' && /^image\/(jpeg|png|webp)$/.test(p.type) ? p.type : 'image/jpeg',
    width: Number.isFinite(p.width) ? p.width : 0, height: Number.isFinite(p.height) ? p.height : 0,
    at: typeof p.at === 'string' ? p.at : null,
  };
}

export function toBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function fromBase64(b64) {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

// photos: [{ ...meta, bytes: ArrayBuffer|Uint8Array }]
export function makePhotoBackup(photos, now = new Date()) {
  return {
    app: APP_ID, kind: PHOTO_BACKUP_KIND, schema: PHOTO_SCHEMA, exportedAt: now.toISOString(),
    photos: photos.map((p) => ({ ...cleanMeta(p), data: toBase64(p.bytes) })),
  };
}

export function photoBackupFileName(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `fitness-photos-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}

// Returns { exportedAt, photos: [{ ...meta, bytes: Uint8Array }] } or throws a plain message.
export function parsePhotoBackup(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error("That file isn't a photo backup (it couldn't be read)."); }
  if (!parsed || parsed.app !== APP_ID) throw new Error("That file isn't a Fitness Tracker backup.");
  if (parsed.kind !== PHOTO_BACKUP_KIND) throw new Error("That's the main backup, not a photo backup. Restore it from Settings.");
  if (typeof parsed.schema !== 'number' || parsed.schema > PHOTO_SCHEMA) throw new Error('That photo backup is from a newer version of the app. Update the app first.');
  const photos = [];
  for (const p of Array.isArray(parsed.photos) ? parsed.photos : []) {
    const meta = cleanMeta(p);
    if (!meta || typeof p.data !== 'string') continue;
    try { photos.push({ ...meta, bytes: fromBase64(p.data) }); } catch { /* skip a broken one */ }
  }
  return { exportedAt: parsed.exportedAt || null, photos };
}

// Restoring photos adds what's missing and never deletes anything already on the phone.
// Photos with the same date and pose: the phone's copy is kept unless `replace` is true.
export function planPhotoRestore(existingIds, incoming, replace = false) {
  const have = new Set(existingIds);
  const add = incoming.filter((p) => replace || !have.has(p.id));
  return { add, skipped: incoming.length - add.length };
}

// ---------- IndexedDB (browser only) ----------
let dbPromise = null;
function db() {
  dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => {
      const d = req.result;
      // iOS can close the connection while the app is in the background: open a fresh one next time.
      d.onclose = () => { dbPromise = null; };
      d.onversionchange = () => { d.close(); dbPromise = null; };
      resolve(d);
    };
    req.onerror = () => { dbPromise = null; reject(req.error); };
  }).catch((err) => { dbPromise = null; throw err; });
  return dbPromise;
}
async function tx(mode, fn, retry = true) {
  const d = await db();
  let t;
  try { t = d.transaction(STORE, mode); } catch (err) {
    // A stale connection (InvalidStateError): reopen once and try again.
    dbPromise = null;
    if (retry) return tx(mode, fn, false);
    throw err;
  }
  return new Promise((resolve, reject) => {
    const store = t.objectStore(STORE);
    let result;
    Promise.resolve(fn(store)).then((r) => { result = r; }, () => { /* the transaction's onerror reports it */ });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Photo storage was interrupted.'));
  });
}
const reqP = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

// Stored as an ArrayBuffer (most dependable across Safari versions) plus metadata.
export async function savePhoto(meta, bytes) {
  const rec = { ...cleanMeta(meta), bytes: bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), size: bytes.byteLength };
  await tx('readwrite', (st) => st.put(rec));
  return rec;
}
export const allPhotos = () => tx('readonly', (st) => reqP(st.getAll())).then((list) => list.sort((a, b) => a.date.localeCompare(b.date) || a.pose.localeCompare(b.pose)));
// Just the list of photos (date and pose come from the id), without loading any image data.
export const photoIndex = () => tx('readonly', (st) => reqP(st.getAllKeys())).then((keys) => keys.map(String).sort()
  .map((id) => ({ id, date: id.slice(0, 10), pose: id.slice(11) })));
export const deletePhoto = (id) => tx('readwrite', (st) => st.delete(id));

export function photoUrl(p) {
  return URL.createObjectURL(new Blob([p.bytes], { type: p.type || 'image/jpeg' }));
}

// Resize and compress a picked image file. Honors the camera's rotation.
export async function resizeImage(file, max = MAX_EDGE, quality = QUALITY) {
  let source, w, h;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
    w = source.width; h = source.height;
  } catch {
    source = await new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file couldn't be opened as a picture.")); };
      img.src = url;
    });
    w = source.naturalWidth; h = source.naturalHeight;
  }
  const size = fitSize(w, h, max);
  if (!size.width) throw new Error("That file couldn't be opened as a picture.");
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext('2d').drawImage(source, 0, 0, size.width, size.height);
  source.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error("Couldn't shrink that picture.");
  canvas.width = 0; canvas.height = 0; // free the memory straight away (iOS is strict about canvas memory)
  return { bytes: await blob.arrayBuffer(), type: 'image/jpeg', ...size };
}
