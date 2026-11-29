// Stage 4 data: mirror selfies, the framing reference photo, worn outfits and ratings.
// Every photo is kept (one record per photo in the "photos" store).
import { db, settings, uid } from './db.js';
import { resize } from './image.js';
import { outfitForDate, todayKey } from './outfits.js';

const emit = () => window.dispatchEvent(new CustomEvent('log-changed'));

// ---------- Photos ----------
export const getPhoto = (id) => (id ? db.get('photos', id) : Promise.resolve(null));
export const listPhotos = async () => (await db.all('photos')).sort((a, b) => b.takenAt - a.takenAt);
export const photosForDate = async (date) => (await listPhotos()).filter((p) => p.date === date);

// Stores a photo for a day. Returns the saved record.
export async function savePhoto(blob, { date = todayKey(), source = 'camera' } = {}) {
  const image = await resize(blob, 1600, 0.85);
  const thumb = await resize(image, 360, 0.78);
  const quality = await analyzeLight(image);
  const rec = { id: uid(), date, takenAt: Date.now(), source, image, thumb, quality, framing: null };
  await db.put('photos', rec);
  const day = await ensureDay(date);
  day.photoIds = [...(day.photoIds || []), rec.id];
  day.photoId = rec.id; // newest photo is the main one
  if (day.status !== 'worn') day.match = null; // a new photo needs a new match until confirmed
  await saveDay(day);
  // The very first photo becomes the framing reference.
  if (!(await settings.get('logRef'))) await settings.set('logRef', rec.id);
  emit();
  return rec;
}

export async function updatePhoto(rec) { await db.put('photos', rec); emit(); }

// ---------- Reference photo (ghost overlay) ----------
export async function getReference() {
  const id = await settings.get('logRef');
  return id ? (await getPhoto(id)) || null : null;
}
export async function setReference(id) { await settings.set('logRef', id || null); emit(); }

// ---------- Light check (runs on-device) ----------
// Mean brightness 0-255 and share of very dark pixels, sampled on a small copy.
export function lightStats(source, w, h) {
  const size = 64;
  const c = document.createElement('canvas');
  const scale = size / Math.max(w, h);
  c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let sum = 0, dark = 0, bright = 0;
  const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    sum += y;
    if (y < 40) dark++;
    if (y > 245) bright++;
  }
  const mean = sum / n;
  return { mean: Math.round(mean), darkShare: +(dark / n).toFixed(2), brightShare: +(bright / n).toFixed(2), tooDark: mean < 60 || dark / n > 0.55, tooBright: bright / n > 0.45 };
}

export async function analyzeLight(blob) {
  const bmp = await createImageBitmap(blob);
  const s = lightStats(bmp, bmp.width, bmp.height);
  if (bmp.close) bmp.close();
  return s;
}

// ---------- Days (outfit records) ----------
export async function ensureDay(date) {
  const prev = await outfitForDate(date);
  if (prev) return prev;
  return { id: uid(), date, itemIds: [], title: '', reason: '', weather: null, status: 'planned', rating: null, createdAt: Date.now(), updatedAt: Date.now() };
}
export async function saveDay(day) { day.updatedAt = Date.now(); await db.put('outfits', day); emit(); return day; }

// User confirmed what they actually wore.
export async function confirmWorn(date, itemIds) {
  const day = await ensureDay(date);
  if (!day.plannedIds && day.itemIds && day.itemIds.length && day.status !== 'worn') day.plannedIds = [...day.itemIds];
  day.itemIds = [...new Set(itemIds)];
  day.status = 'worn';
  day.loggedAt = Date.now();
  if (!day.title) day.title = 'Logged outfit';
  return saveDay(day);
}

// rating: 1 = thumbs up, -1 = thumbs down, null = cleared
export async function rateDay(date, rating) {
  const day = await ensureDay(date);
  day.rating = rating;
  day.ratedAt = Date.now();
  return saveDay(day);
}

// Per-item score from ratings: +1 for each liked outfit it was in, -1 for each disliked one.
export function itemScores(history) {
  const s = {};
  for (const o of history) {
    if (o.rating !== 1 && o.rating !== -1) continue;
    for (const id of o.itemIds || []) {
      s[id] = s[id] || { up: 0, down: 0 };
      if (o.rating === 1) s[id].up++; else s[id].down++;
    }
  }
  return s;
}
