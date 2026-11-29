// Stage 5 data: monthly recap stats + missing-piece analysis. Everything is computed on-device.
import { db } from './db.js';
import { listItems, STATUS } from './items.js';
import { listOutfits } from './outfits.js';
import { listPhotos } from './log.js';
import { askJSON } from './claude.js';
import { isMock, mockRecapNote } from './mock.js';

export const monthKey = (d = new Date()) => d.toLocaleDateString('en-CA').slice(0, 7); // YYYY-MM
export const shiftMonth = (key, n) => {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + n, 15));
};
export const monthLabel = (key, opts = { month: 'long', year: 'numeric' }) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 15).toLocaleDateString('en-GB', opts);
};
export const daysInMonth = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); };

const UPPER_BODY = ['upper', 'outerwear', 'onepiece'];

// All numbers for one month.
export async function buildRecap(key) {
  const [allItems, outfits, photos] = await Promise.all([listItems(), listOutfits(), listPhotos()]);
  const items = allItems.filter((i) => i.status === STATUS.CONFIRMED && i.tags);
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const inMonth = (d) => d && d.startsWith(key);

  const monthPhotos = photos.filter((p) => inMonth(p.date));
  const monthOutfits = outfits.filter((o) => inMonth(o.date));
  const worn = monthOutfits.filter((o) => o.status === 'worn' && (o.itemIds || []).length).sort((a, b) => (a.date < b.date ? -1 : 1));

  // One photo per day for the collage: the day's main photo, else its newest.
  const photoById = Object.fromEntries(monthPhotos.map((p) => [p.id, p]));
  const dayPhoto = {};
  for (const p of monthPhotos) if (!dayPhoto[p.date]) dayPhoto[p.date] = p; // photos come newest first
  for (const o of monthOutfits) if (o.photoId && photoById[o.photoId]) dayPhoto[o.date] = photoById[o.photoId];
  const collage = Object.keys(dayPhoto).sort().map((date) => ({ date, photo: dayPhoto[date] }));

  // Wear counts this month.
  const count = {};
  for (const o of worn) for (const id of new Set(o.itemIds)) if (byId[id]) count[id] = (count[id] || 0) + 1;
  const ranked = (list) => list.map((it) => ({ item: it, count: count[it.id] || 0 }));

  const topUpper = ranked(items.filter((i) => UPPER_BODY.includes(i.tags.category)))
    .filter((x) => x.count > 0).sort((a, b) => b.count - a.count).slice(0, 5);
  const leastWorn = ranked(items.filter((i) => i.tags.category !== 'accessory'))
    .sort((a, b) => a.count - b.count || a.item.createdAt - b.item.createdAt).slice(0, 6);
  const neverWorn = items.filter((i) => i.tags.category !== 'accessory' && !count[i.id]).length;

  // Style breakdown: each worn piece votes for its style tags (split evenly).
  const styleTally = {};
  const colorTally = {};
  for (const o of worn) {
    for (const id of o.itemIds) {
      const it = byId[id];
      if (!it) continue;
      const st = it.tags.styles && it.tags.styles.length ? it.tags.styles : ['other'];
      for (const s of st) styleTally[s] = (styleTally[s] || 0) + 1 / st.length;
      const c = it.tags.colors && it.tags.colors[0];
      if (c && c.hex) {
        const k = (c.name || c.hex).toLowerCase();
        colorTally[k] = colorTally[k] || { name: c.name || c.hex, hex: c.hex, n: 0 };
        colorTally[k].n++;
      }
    }
  }
  const styleTotal = Object.values(styleTally).reduce((a, b) => a + b, 0) || 1;
  let styles = Object.entries(styleTally).map(([style, n]) => ({ style, percent: Math.round((n / styleTotal) * 100) }))
    .sort((a, b) => b.percent - a.percent);
  if (styles.length > 5) {
    const rest = styles.slice(4).reduce((a, s) => a + s.percent, 0);
    styles = [...styles.slice(0, 4), { style: 'other', percent: rest }];
  }
  const colors = Object.values(colorTally).sort((a, b) => b.n - a.n).slice(0, 6);

  // Ratings.
  const rated = worn.filter((o) => o.rating === 1 || o.rating === -1);
  const up = rated.filter((o) => o.rating === 1);
  const best = up.map((o) => ({ outfit: o, items: o.itemIds.map((id) => byId[id]).filter(Boolean), photo: dayPhoto[o.date] || null }))
    .sort((a, b) => (b.photo ? 1 : 0) - (a.photo ? 1 : 0) || (a.outfit.date < b.outfit.date ? 1 : -1))
    .slice(0, 4);

  const missing = missingPiece(items, worn);

  return {
    key, items, byId, collage, worn, topUpper, leastWorn, neverWorn, styles, colors, best,
    counts: { days: worn.length, photos: monthPhotos.length, up: up.length, down: rated.length - up.length, totalDays: daysInMonth(key) },
    missing,
    empty: !worn.length && !monthPhotos.length,
  };
}

// ---------- Missing-piece analysis ----------
// An outfit = (top + bottom, or one-piece) + shoes, optionally with outerwear on top.
// We count outfits that pass simple style rules, then try adding each candidate piece
// and see which single piece adds the most new outfits.

const NEUTRAL_NAMES = /black|white|grey|gray|charcoal|beige|cream|ivory|navy|denim|blue jean|mid blue|light blue|camel|tan|khaki|brown|taupe|stone|ecru|nude|off.?white/;
function hexSat(hex) {
  const h = (hex || '').replace('#', '');
  if (h.length < 6) return 0;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  return mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
}
const isNeutral = (it) => {
  const c = it.tags.colors && it.tags.colors[0];
  if (!c) return true;
  return NEUTRAL_NAMES.test((c.name || '').toLowerCase()) || hexSat(c.hex) < 0.22;
};
const BUSY = ['striped', 'checked', 'floral', 'dotted', 'graphic', 'print'];
const isBusy = (it) => BUSY.includes(it.tags.pattern);
const warmth = (it) => +it.tags.warmth || 3;
const styleSet = (it) => new Set(it.tags.styles || []);

// Do these pieces go together?
export function goesTogether(pieces) {
  const loud = pieces.filter((p) => p.tags.category !== 'shoes' && !isNeutral(p)).length;
  if (loud > 1) return false;
  if (pieces.filter(isBusy).length > 1) return false;
  const st = pieces.map(styleSet);
  const has = (s) => st.some((x) => x.has(s));
  if (has('formal') && (has('sporty') || has('streetwear'))) return false;
  if (has('sporty') && pieces.some((p) => /heel|loafer|oxford|derby|chelsea|boot/.test(p.tags.type || ''))) return false;
  const top = pieces.find((p) => p.tags.category === 'upper' || p.tags.category === 'onepiece');
  const low = pieces.find((p) => p.tags.category === 'lower');
  if (top && low && Math.abs(warmth(top) - warmth(low)) > 3) return false;
  const outer = pieces.find((p) => p.tags.category === 'outerwear');
  if (outer && top && warmth(top) <= 1 && warmth(outer) >= 5) return false;
  return true;
}

function countOutfits(items) {
  const cat = (c) => items.filter((i) => i.tags.category === c);
  const tops = cat('upper'), lows = cat('lower'), shoes = cat('shoes'), ones = cat('onepiece'), outers = cat('outerwear');
  const cores = [];
  for (const t of tops) for (const l of lows) cores.push([t, l]);
  for (const o of ones) cores.push([o]);
  let n = 0;
  for (const c of cores) {
    for (const s of shoes) {
      const base = [...c, s];
      if (!goesTogether(base)) continue;
      n++;
      for (const o of outers) if (goesTogether([...base, o])) n++;
    }
  }
  return n;
}

// Candidate pieces anyone could buy. Name, category, type, color, hex, pattern, warmth, styles.
const CANDIDATES = [
  ['White sneakers', 'shoes', 'sneakers', 'white', '#F2F2F2', 'solid', 2, ['casual', 'minimal']],
  ['Black ankle boots', 'shoes', 'boots', 'black', '#1F1D22', 'solid', 4, ['classic', 'edgy']],
  ['Brown loafers', 'shoes', 'loafers', 'brown', '#6B4528', 'solid', 2, ['smart casual', 'classic']],
  ['Dark straight jeans', 'lower', 'jeans', 'dark denim', '#2E3B57', 'denim', 3, ['casual', 'classic']],
  ['Black tailored trousers', 'lower', 'trousers', 'black', '#1E1E22', 'solid', 3, ['smart casual', 'minimal', 'classic']],
  ['Beige chinos', 'lower', 'chinos', 'beige', '#CDB892', 'solid', 2, ['smart casual', 'casual']],
  ['Grey wide-leg trousers', 'lower', 'trousers', 'grey', '#8E8C92', 'solid', 3, ['minimal', 'smart casual']],
  ['White crew tee', 'upper', 't-shirt', 'white', '#F7F6F2', 'solid', 1, ['casual', 'minimal', 'classic']],
  ['Black fitted tee', 'upper', 't-shirt', 'black', '#232227', 'solid', 1, ['minimal', 'casual', 'edgy']],
  ['Cream knit sweater', 'upper', 'sweater', 'cream', '#EFE6D5', 'knit', 4, ['cozy', 'classic', 'minimal']],
  ['Light blue oxford shirt', 'upper', 'shirt', 'light blue', '#B9CBE4', 'solid', 2, ['smart casual', 'classic']],
  ['Navy cardigan', 'outerwear', 'cardigan', 'navy', '#24304F', 'knit', 3, ['classic', 'cozy']],
  ['Denim jacket', 'outerwear', 'jacket', 'mid blue', '#5677A6', 'denim', 3, ['casual', 'streetwear']],
  ['Black blazer', 'outerwear', 'blazer', 'black', '#1F1E24', 'solid', 3, ['smart casual', 'classic', 'minimal']],
  ['Little black dress', 'onepiece', 'dress', 'black', '#1E1D22', 'solid', 2, ['minimal', 'classic']],
];

function candidateItem([name, category, type, color, hex, pattern, w, styles]) {
  return { id: 'cand-' + name, candidate: true, tags: { name, category, type, colors: [{ name: color, hex }], pattern, warmth: w, styles, seasons: [] } };
}

// Skip a candidate when the closet already has nearly the same thing.
function alreadyOwned(cand, items) {
  const ct = cand.tags;
  return items.some((i) => i.tags.category === ct.category
    && shapeWord(i.tags.type) === shapeWord(ct.type)
    && colorClose(i.tags.colors && i.tags.colors[0], ct.colors[0]));
}
const shapeWord = (t = '') => {
  t = t.toLowerCase();
  for (const w of ['sneaker', 'boot', 'loafer', 'jean', 'trouser', 'chino', 'tee', 't-shirt', 'sweater', 'shirt', 'cardigan', 'blazer', 'jacket', 'dress', 'skirt', 'coat']) if (t.includes(w)) return w === 't-shirt' ? 'tee' : w;
  return t;
};
function colorClose(a, b) {
  if (!a || !b) return false;
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.replace('#', '').padEnd(6, '0').slice(i - 1, i + 1), 16));
  const [x, y] = [p(a.hex || '#000'), p(b.hex || '#000')];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 70;
}

export function missingPiece(items, worn = []) {
  const wearable = items.filter((i) => i.tags.category !== 'accessory');
  const base = countOutfits(wearable);
  // Pieces worn this month hint at what the user actually likes: weigh style matches a bit.
  const likedStyles = {};
  for (const o of worn) for (const id of o.itemIds || []) {
    const it = items.find((x) => x.id === id);
    if (it) for (const s of it.tags.styles || []) likedStyles[s] = (likedStyles[s] || 0) + 1;
  }
  const results = [];
  for (const row of CANDIDATES) {
    const cand = candidateItem(row);
    if (alreadyOwned(cand, wearable)) continue;
    const after = countOutfits([...wearable, cand]);
    const gain = after - base;
    if (gain <= 0) continue;
    const fit = cand.tags.styles.reduce((a, s) => a + (likedStyles[s] || 0), 0);
    // Pieces it pairs with, for the explanation.
    const pairs = wearable.filter((i) => i.tags.category !== cand.tags.category && i.tags.category !== 'shoes' && goesTogether([i, cand])).slice(0, 4);
    results.push({ item: cand, gain, before: base, after, fit, pairs });
  }
  results.sort((a, b) => b.gain - a.gain || b.fit - a.fit);
  const why = (r) => {
    const cat = r.item.tags.category;
    const has = (c) => wearable.some((i) => i.tags.category === c);
    if (cat === 'shoes' && !has('shoes')) return 'You have no shoes in your closet yet, so no full outfit can be built.';
    if (cat === 'lower' && !has('lower')) return 'You have no bottoms yet, so your tops have nothing to pair with.';
    if (cat === 'upper' && !has('upper')) return 'You have no tops yet.';
    const names = r.pairs.map((p) => p.tags.name.toLowerCase());
    return names.length ? `It goes with your ${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and more' : ''}.` : 'It works with most of what you own.';
  };
  for (const r of results) r.why = why(r);
  return { base, top: results[0] || null, runnersUp: results.slice(1, 3) };
}

// ---------- Claude's short note (text only, no photos) ----------
const NOTE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['headline', 'note'],
  properties: {
    headline: { type: 'string', description: 'A playful 2 to 5 word title for this month of outfits.' },
    note: { type: 'string', description: 'Two short, warm sentences about the month. Plain language, no lists, no emojis.' },
  },
};

export async function recapNote(r) {
  const facts = {
    month: monthLabel(r.key),
    daysLogged: r.counts.days,
    thumbsUp: r.counts.up, thumbsDown: r.counts.down,
    mostWornTops: r.topUpper.map((x) => `${x.item.tags.name} (${x.count}x)`),
    neverWorn: r.neverWorn,
    styleMix: r.styles.map((s) => `${s.style} ${s.percent}%`),
    topColors: r.colors.map((c) => c.name),
    missingPiece: r.missing.top ? `${r.missing.top.item.tags.name} (+${r.missing.top.gain} outfits)` : 'none',
  };
  if (isMock()) return mockRecapNote(facts);
  return askJSON({
    system: 'You write the short note on a monthly outfit recap card for one person. Be specific to the facts, kind and light. Never invent facts.',
    content: [{ type: 'text', text: 'This month in numbers:\n' + JSON.stringify(facts, null, 1) }],
    schema: NOTE_SCHEMA, maxTokens: 600, effort: 'low',
  });
}

// Remove demo month data (mock mode only).
export async function clearDemoMonth() {
  for (const o of await db.all('outfits')) if (o.demo) await db.del('outfits', o.id);
  for (const p of await db.all('photos')) if (p.demo) await db.del('photos', p.id);
  window.dispatchEvent(new CustomEvent('log-changed'));
}
