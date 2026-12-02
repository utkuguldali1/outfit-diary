// On-device outfit engine. Scores every sensible combination from the wardrobe
// against weather, style profile, color harmony, wear history and ratings.
// Returns the same shape the old chat stylist did, so the Today view is unchanged.
import { hexToHsl, isNeutral, hexDist } from './color.js';
import { itemScores } from '../log.js';

const STYLE_FORMALITY = { formal: 5, 'smart casual': 4, classic: 4, minimal: 3, bohemian: 2.5, casual: 2, cozy: 2, streetwear: 2, edgy: 2.5, sporty: 1 };
const SOLIDISH = ['solid', 'denim', 'knit'];

const todayStr = () => new Date().toLocaleDateString('en-CA');
const daysAgo = (date) => Math.round((new Date(todayStr()) - new Date(date)) / 86400000);
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000; };

export function itemFormality(it) {
  const s = it.tags.styles || [];
  return s.length ? s.reduce((a, x) => a + (STYLE_FORMALITY[x] || 2.5), 0) / s.length : 2.5;
}

// What the day needs from the weather: comfort temperature, outerwear, rain.
export function weatherNeeds(w) {
  if (!w) return { feels: 15, warmth: 3, outer: false, rain: false, label: 'today' };
  const feels = Math.round(w.day.feelsMin * 0.4 + w.day.feelsMax * 0.6);
  const warmth = feels >= 24 ? 1 : feels >= 18 ? 2 : feels >= 12 ? 3 : feels >= 5 ? 4 : 5;
  const rain = (w.day.rainChance || 0) >= 50 || (w.day.rainMm || 0) >= 1;
  const outer = w.day.feelsMin < 15 || rain || (w.day.wind || 0) > 30;
  return { feels, warmth, outer, rain, label: `${w.day.min} to ${w.day.max}°C` };
}

const season = () => ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'fall', 'fall', 'fall', 'winter'][new Date().getMonth()];

// Narrow the pool / adjust preferences from what the user typed or tapped.
function readText(text, session, items, refOf) {
  const t = (text || '').toLowerCase();
  const p = session.prefs = session.prefs || { warm: 0, formal: 0 };
  const exclude = [];
  let note = '';
  if (/warmer|cold|freezing/.test(t)) { p.warm++; note = 'Warmer it is.'; }
  if (/lighter|cooler|too warm|hot/.test(t)) { p.warm--; note = 'Going lighter.'; }
  if (/casual|relaxed|comfy/.test(t)) { p.formal--; note = 'More relaxed this time.'; }
  if (/dress(y|ier)|formal|smart|office|dinner|work/.test(t)) { p.formal++; note = 'A bit dressier.'; }
  if (/errand|home|gym|sport/.test(t)) { p.formal--; }
  if (/different shoes|other shoes/.test(t) && session.outfit) {
    for (const id of session.outfit.itemIds) { const it = items.find((i) => i.id === id); if (it && it.tags.category === 'shoes') exclude.push(refOf[id]); }
    note = 'New shoes coming up.';
  }
  const m = t.match(/\b(?:no|without|not)\s+(?:the\s+)?([a-z-]+?)s?\b/);
  if (m && m[1].length > 2) {
    for (const it of items) if (`${it.tags.type} ${it.tags.name} ${(it.tags.colors || []).map((c) => c.name).join(' ')}`.toLowerCase().includes(m[1])) exclude.push(refOf[it.id]);
    note = `Got it, no ${m[1]}s.`;
  }
  return { exclude: exclude.filter(Boolean), note };
}

function colorScore(pieces, palette) {
  const mains = pieces.filter((i) => i.tags.category !== 'accessory').map((i) => (i.tags.colors || [])[0]).filter(Boolean).map((c) => c.hex);
  const loud = mains.filter((h) => !isNeutral(h));
  let s = 0;
  if (loud.length <= 1) s += 1;
  else {
    const hues = loud.map((h) => hexToHsl(h)[0]);
    let ok = true;
    for (let i = 0; i < hues.length; i++) for (let j = i + 1; j < hues.length; j++) {
      const d = Math.min(Math.abs(hues[i] - hues[j]), 360 - Math.abs(hues[i] - hues[j]));
      if (!(d < 35 || (d > 150 && d < 210))) ok = false;
    }
    s += ok ? 0.4 : -1.2;
  }
  if (palette && palette.length) for (const h of mains) if (palette.some((p) => hexDist(p.hex, h) < 18)) s += 0.3;
  const busy = pieces.filter((i) => !SOLIDISH.includes(i.tags.pattern) && i.tags.category !== 'accessory').length;
  if (busy > 1) s -= 1;
  return s;
}

// One suggestion. Returns { mode, message, question, options, outfit: {items, title, reason, tip}, poolExclude }.
export function localSuggest({ session, items, refs, userText = '', weather, history = [], style = null, quiz = {} }) {
  const refOf = Object.fromEntries(Object.entries(refs).map(([r, id]) => [id, r]));
  const empty = { items: [], title: '', reason: '', tip: '' };
  const { exclude, note } = readText(userText, session, items, refOf);
  const pool = items.filter((i) => !exclude.includes(refOf[i.id]));
  const need = weatherNeeds(weather);
  const p = session.prefs || { warm: 0, formal: 0 };
  const targetWarm = Math.max(1, Math.min(5, need.warmth + p.warm));
  const baseFormal = style ? style.formality : 2.5;
  const targetFormal = Math.max(1, Math.min(5, baseFormal + p.formal));

  // Ask once, only when the closet clearly splits into dressy vs casual and nothing says which today needs.
  const uppers = pool.filter((i) => i.tags.category === 'upper');
  const dressy = uppers.filter((i) => itemFormality(i) >= 4).length;
  const casual = uppers.filter((i) => itemFormality(i) <= 2.5).length;
  if (!session.asked && !userText && !(quiz && quiz.setting) && dressy >= 2 && casual >= 2) {
    return { mode: 'question', message: 'Your closet has both dressy and casual pieces.', question: 'What does your day look like?', options: ['Office or work', 'Casual errands', 'Dinner out', 'Staying home'], outfit: empty, poolExclude: [] };
  }

  const scores = itemScores(history);
  const last = {};
  for (const o of history) for (const id of o.itemIds || []) if (!last[id] || o.date > last[id]) last[id] = o.date;
  const mix = Object.fromEntries((style ? style.styleMix : []).map((m) => [m.style, m.percent / 100]));
  const now = season();
  const kept = session.kept || [];
  const day = todayStr() + (session.shown || []).length;

  const itemScore = (it) => {
    const t = it.tags;
    let s = 0;
    if (!t.seasons.length || t.seasons.includes(now)) s += 0.5; else s -= 0.8;
    s += (t.styles || []).reduce((a, x) => a + (mix[x] || 0), 0) * 1.5;
    s -= Math.abs(itemFormality(it) - targetFormal) * 0.35;
    if (last[it.id]) { const d = daysAgo(last[it.id]); if (d <= 1) s -= 2; else if (d <= 3) s -= 1; else if (d >= 14) s += 0.4; } else s += 0.3;
    const sc = scores[it.id];
    if (sc) s += Math.max(-2, Math.min(2, (sc.up - sc.down) * 0.6));
    if (kept.includes(it.id)) s += 50;
    return s + hash(day + it.id) * 0.6;
  };
  const top = (cat, n) => pool.filter((i) => i.tags.category === cat).map((i) => [i, itemScore(i)]).sort((a, b) => b[1] - a[1]).slice(0, n);

  const bases = [];
  for (const [u, su] of top('upper', 8)) for (const [l, sl] of top('lower', 8)) bases.push({ pieces: [u, l], s: su + sl });
  for (const [o, so] of top('onepiece', 6)) bases.push({ pieces: [o], s: so * 2 });
  if (!bases.length) return { mode: 'outfit', message: 'I need at least one top and one bottom (or a dress) to build an outfit.', question: '', options: [], outfit: empty, poolExclude: exclude };

  const shoes = top('shoes', 6);
  const outers = top('outerwear', 6);
  const layers = top('upper', 8);
  const shown = new Set(session.shown || []);
  const liked = [], disliked = [];
  for (const o of history) if (o.rating) (o.rating > 0 ? liked : disliked).push(new Set(o.itemIds || []));

  let best = null;
  for (const b of bases) {
    let pieces = [...b.pieces];
    let warm = pieces.reduce((a, i) => Math.max(a, i.tags.warmth), 0);
    // Outerwear when the day needs it, picked by how close it lands to the target warmth.
    if (need.outer || targetWarm >= 4) {
      const o = outers.map(([i, s]) => [i, s - Math.abs(Math.min(5, warm + i.tags.warmth - 1) - targetWarm) * 0.8]).sort((a, c) => c[1] - a[1])[0];
      if (o) { pieces.push(o[0]); warm = Math.min(5, warm + o[0].tags.warmth - 1); }
    }
    // Still cold and no coat: add a second upper as a layer.
    if (warm < targetWarm - 1 && !pieces.some((i) => i.tags.category === 'outerwear')) {
      const lay = layers.find(([i]) => !pieces.includes(i) && i.tags.warmth >= 3 && i.tags.warmth > pieces[0].tags.warmth);
      if (lay) { pieces.push(lay[0]); warm = Math.min(5, warm + lay[0].tags.warmth - 1); }
    }
    const sh = shoes.map(([i, s]) => [i, s + colorScore([...pieces, i], style && style.palette) * 0.5 - (need.rain && i.tags.type === 'sandals' ? 2 : 0) - Math.abs(i.tags.warmth - targetWarm) * 0.3]).sort((a, c) => c[1] - a[1])[0];
    if (sh) pieces.push(sh[0]);

    let s = b.s + colorScore(pieces, style && style.palette) * 1.5 - Math.abs(warm - targetWarm) * 1.2;
    const ids = pieces.map((i) => i.id);
    const key = [...ids].sort().join(',');
    if (shown.has(key)) s -= 8;
    const baseIds = b.pieces.map((i) => i.id);
    if (disliked.some((set) => baseIds.every((id) => set.has(id)))) s -= 4;
    if (liked.some((set) => baseIds.every((id) => set.has(id)))) s += 0.8;
    if (!best || s > best.s) best = { pieces, s, key, warm };
  }

  session.shown = [...shown, best.key].slice(-30);
  const styleCount = {};
  for (const i of best.pieces) for (const x of i.tags.styles || []) styleCount[x] = (styleCount[x] || 0) + 1;
  const lead = Object.entries(styleCount).sort((a, b) => b[1] - a[1])[0];
  const title = need.rain ? 'Ready for the rain' : targetWarm >= 4 ? 'Warm layers' : targetWarm <= 1 ? 'Light and breezy' : lead ? `Easy ${lead[0]} look` : "Today's look";
  const fresh = best.pieces.filter((i) => !last[i.id] || daysAgo(last[i.id]) >= 14);
  const reasonBits = [`Made for ${need.label}${need.rain ? ' with a chance of rain' : ''}`];
  if (fresh.length) reasonBits.push(`brings back your ${fresh[0].tags.name.toLowerCase()}`);
  const tip = style && style.tips && style.tips.length ? style.tips[(session.shown.length - 1) % style.tips.length]
    : need.outer ? 'Take the outer layer off indoors to stay comfortable.' : '';
  return {
    mode: 'outfit',
    message: note || (userText ? 'Here is another idea.' : 'Here is a look for today.'),
    question: '', options: [],
    outfit: { items: best.pieces.map((i) => refOf[i.id]), title, reason: reasonBits.join(' and ') + '.', tip },
    poolExclude: exclude,
  };
}
