// Stage 2 profile data: body measurements, mannequin choice, inspiration images, quiz, style profile.
// Body measurements and the body photo never leave this device.
import { db, settings, uid } from './db.js';
import { resize } from './image.js';

export const MAX_INSPO = 20;
export const MIN_INSPO = 5;
export const GOOD_INSPO = 10;

const emit = () => window.dispatchEvent(new CustomEvent('profile-changed'));

// ---------- Body (stored in cm / kg) ----------
export const getBody = () => settings.get('body', null);
export async function saveBody(body) { await settings.set('body', { ...body, updatedAt: Date.now() }); emit(); }
export const getBodyPhoto = () => settings.get('bodyPhoto', null);
export async function setBodyPhoto(file) {
  const blob = file ? await resize(file, 1280, 0.85) : null;
  await settings.set('bodyPhoto', blob);
  emit();
  return blob;
}

// ---------- Mannequin ----------
export const getMannequin = () => settings.get('mannequin', null); // { presetId, v }
export async function saveMannequin(m) { await settings.set('mannequin', { ...m, updatedAt: Date.now() }); emit(); }

// ---------- Inspiration screenshots ----------
export const listInspo = async () => (await db.all('inspo')).sort((a, b) => a.createdAt - b.createdAt);
export async function addInspo(files, onProgress = () => {}) {
  const have = (await db.all('inspo')).length;
  const list = [...files].filter((f) => f.type.startsWith('image/')).slice(0, Math.max(0, MAX_INSPO - have));
  let done = 0;
  for (const file of list) {
    try {
      const image = await resize(file, 900, 0.82);
      const thumb = await resize(image, 320, 0.78);
      await db.put('inspo', { id: uid(), createdAt: Date.now(), image, thumb });
    } catch (e) { console.warn('Skipped', file.name, e); }
    onProgress(++done, list.length);
  }
  emit();
  return { added: done, dropped: files.length - list.length };
}
export async function deleteInspo(id) { await db.del('inspo', id); emit(); }

// ---------- Quiz ----------
export const QUIZ = [
  { id: 'vibe', q: 'How do you want to look on most days?', a: ['Relaxed and comfy', 'Clean and minimal', 'Polished and sharp', 'Bold and expressive', 'Sporty and practical'] },
  { id: 'colors', q: 'Which colors do you reach for?', a: ['Neutrals (black, white, grey, beige)', 'Earth tones (olive, rust, brown)', 'Soft pastels', 'Bright and saturated', 'Dark and moody'] },
  { id: 'fit', q: 'What fit feels most like you?', a: ['Fitted and tailored', 'Regular, true to size', 'Relaxed and oversized', 'A mix: one loose, one fitted'] },
  { id: 'setting', q: 'Where do you spend a typical weekday?', a: ['Office, business dress', 'Office, casual dress', 'Campus or school', 'Working from home', 'On my feet, active work'] },
  { id: 'risk', q: 'How adventurous are you with outfits?', a: ['I stick to what works', 'Small twists on basics', 'I like trying new things', 'I love statement pieces'] },
];
export const getQuiz = () => settings.get('quiz', {});
export async function saveQuiz(q) { await settings.set('quiz', q); emit(); }
export const quizDone = (q) => QUIZ.every((x) => q && q[x.id]);

// ---------- Style profile ----------
export const getStyle = () => settings.get('style', null);
export async function saveStyle(s) { await settings.set('style', s); emit(); }

// A fingerprint of the inputs, to tell when the profile is out of date.
export function inputsKey(inspo, quiz) {
  return inspo.map((i) => i.id).sort().join(',') + '|' + QUIZ.map((x) => quiz[x.id] || '').join('|');
}
