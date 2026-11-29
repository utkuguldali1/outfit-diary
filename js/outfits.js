// Outfit history: one record per day the user picked an outfit.
// Stage 4 fills in photo + rating (1 = thumbs up, -1 = thumbs down).
import { db, settings, uid } from './db.js';

export const todayKey = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD local

export const listOutfits = async () => (await db.all('outfits')).sort((a, b) => (a.date < b.date ? 1 : -1));

export async function outfitForDate(date) {
  return (await db.all('outfits')).find((o) => o.date === date) || null;
}

// Save (or replace) the outfit for a day.
export async function saveDayOutfit({ date = todayKey(), itemIds, title, reason, weather }) {
  const prev = await outfitForDate(date);
  const rec = {
    ...(prev || {}),
    id: prev ? prev.id : uid(), date, itemIds, title, reason,
    weather: weather ? { min: weather.day.min, max: weather.day.max, code: weather.day.code, rain: weather.day.rainChance } : null,
    status: prev && prev.status === 'worn' ? 'worn' : 'planned',
    rating: prev ? prev.rating ?? null : null,
    updatedAt: Date.now(), createdAt: prev ? prev.createdAt : Date.now(),
  };
  await db.put('outfits', rec);
  return rec;
}

// Today's suggestion session (chat, current outfit, narrowed pool). Reset each day.
export async function getSession() {
  const s = await settings.get('todaySession', null);
  return s && s.date === todayKey() ? s : null;
}
export const saveSession = (s) => settings.set('todaySession', { ...s, date: todayKey() });
export const clearSession = () => settings.set('todaySession', null);
