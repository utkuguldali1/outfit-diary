// Shared on-device "AI" layer. Everything here runs in the browser: no API key,
// no network, no cost. Each job has its own module in js/local/.
import { tagLocally } from './local/tagger.js';
import { buildLocalStyle } from './local/style.js';

export const CATEGORIES = ['upper', 'lower', 'outerwear', 'shoes', 'onepiece', 'accessory'];
export const PATTERNS = ['solid', 'striped', 'checked', 'floral', 'dotted', 'graphic', 'print', 'denim', 'knit', 'other'];
export const SEASONS = ['spring', 'summer', 'fall', 'winter'];
export const STYLES = ['casual', 'smart casual', 'formal', 'sporty', 'streetwear', 'minimal', 'classic', 'bohemian', 'edgy', 'cozy'];

export function friendlyError(err) {
  return err && err.message ? err.message : String(err);
}

// ---------- Stage 1: clothing tagging ----------
export async function tagItem(photoBlob) {
  return normalizeTags(await tagLocally(photoBlob));
}

export function normalizeTags(t) {
  const hex = (h) => (/^#[0-9a-f]{6}$/i.test(h || '') ? h.toUpperCase() : '#999999');
  return {
    name: (t.name || 'Item').slice(0, 40),
    category: CATEGORIES.includes(t.category) ? t.category : 'upper',
    type: (t.type || '').toLowerCase().slice(0, 30),
    colors: (t.colors || []).slice(0, 3).map((c) => ({ name: c.name || '', hex: hex(c.hex) })),
    pattern: PATTERNS.includes(t.pattern) ? t.pattern : 'solid',
    seasons: (t.seasons || []).filter((s) => SEASONS.includes(s)),
    styles: (t.styles || []).filter((s) => STYLES.includes(s)).slice(0, 3),
    warmth: Math.min(5, Math.max(1, Math.round(Number(t.warmth) || 3))),
    confidence: t.confidence || 'auto',
  };
}

// ---------- Stage 2: style profile ----------
export async function buildStyleProfile({ images, quiz }) {
  return normalizeStyle(await buildLocalStyle({ images, quiz }));
}

export function normalizeStyle(s) {
  const hex = (h) => (/^#[0-9a-f]{6}$/i.test(h || '') ? h.toUpperCase() : '#999999');
  const strs = (a, n) => (Array.isArray(a) ? a : []).map((x) => String(x).trim()).filter(Boolean).slice(0, n);
  const lvl = (n) => Math.min(5, Math.max(1, Math.round(Number(n) || 3)));
  let mix = (s.styleMix || []).filter((m) => STYLES.includes(m.style)).slice(0, 4);
  const total = mix.reduce((a, m) => a + Math.max(0, m.percent || 0), 0) || 1;
  mix = mix.map((m) => ({ style: m.style, percent: Math.round((Math.max(0, m.percent || 0) / total) * 100) }));
  return {
    summary: String(s.summary || '').trim(),
    keywords: strs(s.keywords, 6),
    styleMix: mix,
    palette: (s.palette || []).slice(0, 8).map((c) => ({ name: String(c.name || ''), hex: hex(c.hex) })),
    fits: strs(s.fits, 3),
    signaturePieces: strs(s.signaturePieces, 6),
    avoid: strs(s.avoid, 4),
    formality: lvl(s.formality),
    boldness: lvl(s.boldness),
    tips: strs(s.tips, 3),
  };
}
