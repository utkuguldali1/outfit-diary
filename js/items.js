// Wardrobe items: storage + background tagging queue.
import { db, uid } from './db.js';
import { resize } from './image.js';
import { tagItem, friendlyError } from './ai.js';

// status: queued -> tagging -> review -> confirmed   (or error)
export const STATUS = { QUEUED: 'queued', TAGGING: 'tagging', REVIEW: 'review', CONFIRMED: 'confirmed', ERROR: 'error' };

const emit = () => window.dispatchEvent(new CustomEvent('items-changed'));

export const listItems = async () => (await db.all('items')).sort((a, b) => b.createdAt - a.createdAt);
export const getItem = (id) => db.get('items', id);
export async function saveItem(item) { item.updatedAt = Date.now(); await db.put('items', item); emit(); }
export async function deleteItem(id) { await db.del('items', id); emit(); }

// Store photos first (fast, offline-safe), then tag in the background.
export async function addPhotos(files, onProgress = () => {}) {
  const list = [...files].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
  let done = 0;
  for (const file of list) {
    try {
      const photo = await resize(file, 1280, 0.85);
      const thumb = await resize(photo, 400, 0.8);
      await db.put('items', {
        id: uid(), createdAt: Date.now(), status: STATUS.QUEUED,
        photo, thumb, tags: null, error: null, wornCount: 0,
      });
    } catch (e) {
      console.warn('Skipped file', file.name, e);
    }
    onProgress(++done, list.length);
    emit();
  }
  pump();
  return done;
}

// Swap an item's photo (e.g. one lost to the old iOS storage bug), keeping its tags.
export async function replacePhoto(item, file) {
  item.photo = await resize(file, 1280, 0.85);
  item.thumb = await resize(item.photo, 400, 0.8);
  item.photoLost = false;
  await saveItem(item);
  return item;
}

// ---------- Tagging queue ----------
const CONCURRENCY = 2;
let running = 0;
let paused = false;

export async function resumeQueue() {
  // Items left mid-tagging when the app closed go back in the queue.
  for (const it of await db.all('items')) {
    if (it.status === STATUS.TAGGING) { it.status = STATUS.QUEUED; await db.put('items', it); }
  }
  paused = false;
  pump();
}

export async function retry(id) {
  const it = await getItem(id);
  if (!it) return;
  it.status = STATUS.QUEUED; it.error = null;
  await saveItem(it);
  paused = false;
  pump();
}

export async function retryAllFailed() {
  for (const it of await db.all('items')) {
    if (it.status === STATUS.ERROR) { it.status = STATUS.QUEUED; it.error = null; await db.put('items', it); }
  }
  emit();
  paused = false;
  pump();
}

let picking = false;
async function pump() {
  if (paused || picking) return;
  picking = true;
  try {
    while (running < CONCURRENCY && !paused) {
      const next = (await db.all('items')).filter((i) => i.status === STATUS.QUEUED).sort((a, b) => a.createdAt - b.createdAt)[0];
      if (!next) return;
      next.status = STATUS.TAGGING;
      await db.put('items', next);
      emit();
      running++;
      work(next).finally(() => { running--; pump(); });
    }
  } finally {
    picking = false;
  }
}

async function work(item) {
  try {
    const tags = await tagItem(item.photo);
    const fresh = await getItem(item.id);
    if (!fresh || fresh.status !== STATUS.TAGGING) return; // deleted or tagged by hand meanwhile
    fresh.tags = tags;
    fresh.status = STATUS.REVIEW;
    fresh.error = null;
    await saveItem(fresh);
  } catch (e) {
    const fresh = await getItem(item.id);
    if (!fresh || fresh.status !== STATUS.TAGGING) return;
    fresh.status = STATUS.ERROR;
    fresh.error = friendlyError(e);
    await saveItem(fresh);
  }
}

export const isPaused = () => paused;

// Call after the API key changes.
export function unpause() { paused = false; pump(); }
