// Mock mode for testing without spending API credits.
// Open the app with ?mock=1 to turn it on (?mock=0 turns it off). Claude calls
// return canned answers; weather falls back to fake data if Open-Meteo fails.
import { db, uid, settings, isDemo } from './db.js';
import { garmentSVG } from './garments.js';

const KEY = 'od-mock';
try {
  const q = new URLSearchParams(location.search).get('mock');
  if (q === '1') localStorage.setItem(KEY, '1');
  if (q === '0') localStorage.removeItem(KEY);
} catch { /* storage blocked */ }

export const isMock = () => { if (isDemo()) return true; try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function mockWeather() {
  return {
    now: { temp: 9, feels: 6, code: 3, wind: 18 },
    day: { max: 12, min: 5, feelsMax: 10, feelsMin: 2, rainChance: 60, rainMm: 2.4, code: 61, wind: 24, uv: 2 },
    parts: { morning: { temp: 7, rain: 20 }, afternoon: { temp: 11, rain: 60 }, evening: { temp: 8, rain: 40 } },
  };
}

const DEMO = [
  ['White oxford shirt', 'upper', 'shirt', [['white', '#F4F2EE']], 'solid', 2, ['smart casual', 'classic']],
  ['Grey crew tee', 'upper', 't-shirt', [['heather grey', '#A7A9AC']], 'solid', 1, ['casual', 'minimal']],
  ['Rust ribbed sweater', 'upper', 'sweater', [['rust', '#B5532F']], 'knit', 4, ['cozy', 'casual']],
  ['Navy striped tee', 'upper', 't-shirt', [['navy', '#23305A'], ['white', '#FFFFFF']], 'striped', 1, ['casual', 'classic']],
  ['Blue straight jeans', 'lower', 'jeans', [['mid blue', '#4A6A9B']], 'denim', 3, ['casual']],
  ['Beige chinos', 'lower', 'chinos', [['beige', '#CDB892']], 'solid', 2, ['smart casual']],
  ['Black midi skirt', 'lower', 'skirt', [['black', '#1E1E22']], 'solid', 2, ['minimal', 'classic']],
  ['Olive bomber jacket', 'outerwear', 'jacket', [['olive', '#5B6236']], 'solid', 3, ['streetwear', 'casual']],
  ['Camel wool coat', 'outerwear', 'coat', [['camel', '#B98B57']], 'solid', 5, ['classic', 'smart casual']],
  ['White sneakers', 'shoes', 'sneakers', [['white', '#F2F2F2']], 'solid', 2, ['casual', 'minimal']],
  ['Brown chelsea boots', 'shoes', 'boots', [['dark brown', '#5A3A24']], 'solid', 4, ['classic', 'edgy']],
  ['Lilac knit dress', 'onepiece', 'dress', [['lilac', '#B9A5D6']], 'knit', 3, ['cozy', 'minimal']],
  ['Black tote bag', 'accessory', 'bag', [['black', '#26232B']], 'solid', 1, ['minimal']],
];

async function svgToBlob(svg, size) {
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
  await img.decode();
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#F7F5FB'; ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, size * 0.1, size * 0.1, size * 0.8, size * 0.8);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
}

// Adds a small demo closet (drawn items) so Today can be tried right away.
export async function seedDemo() {
  const now = Date.now();
  let n = 0;
  for (const [name, category, type, colors, pattern, warmth, styles] of DEMO) {
    const tags = {
      name, category, type, pattern, warmth, styles, confidence: 'high',
      colors: colors.map(([cn, hex]) => ({ name: cn, hex })),
      seasons: warmth >= 4 ? ['fall', 'winter'] : warmth <= 1 ? ['spring', 'summer'] : ['spring', 'fall'],
    };
    const svg = garmentSVG({ tags }, { size: 400 });
    const photo = await svgToBlob(svg, 800);
    const thumb = await svgToBlob(svg, 400);
    await db.put('items', { id: uid(), createdAt: now + n++, updatedAt: now, status: 'confirmed', photo, thumb, tags, error: null, wornCount: 0, demo: true });
  }
  if (!(await settings.get('style'))) await settings.set('style', { ...(await mockStyle()), createdAt: now, inputsKey: 'demo' });
  window.dispatchEvent(new CustomEvent('items-changed'));
}

export async function mockTags() {
  await wait(600);
  const [name, category, type, colors, pattern, warmth, styles] = DEMO[Math.floor(Math.random() * DEMO.length)];
  return { name, category, type, colors: colors.map(([n, hex]) => ({ name: n, hex })), pattern, seasons: ['fall'], styles, warmth, confidence: 'medium' };
}

export async function mockStyle() {
  await wait(600);
  return {
    summary: 'You like calm, easy outfits with one warm accent. Clean basics, soft textures and earthy colors.',
    keywords: ['relaxed', 'minimal', 'earthy', 'cozy'],
    styleMix: [{ style: 'casual', percent: 50 }, { style: 'minimal', percent: 30 }, { style: 'cozy', percent: 20 }],
    palette: [{ name: 'cream', hex: '#F1EADF' }, { name: 'rust', hex: '#B5532F' }, { name: 'olive', hex: '#5B6236' }, { name: 'navy', hex: '#23305A' }],
    fits: ['Relaxed tops with straight trousers'], signaturePieces: ['knit sweaters', 'straight jeans', 'white sneakers'],
    avoid: ['Loud prints'], formality: 2, boldness: 2, tips: ['Add one warm-colored piece to neutral looks.'],
  };
}

// Fake stylist: asks once on the first turn, then picks by weather and rotates.
export async function mockSuggest({ session, items, refs, userText, weather, history = [] }) {
  await wait(700);
  const empty = { items: [], title: '', reason: '', tip: '' };
  const refOf = Object.fromEntries(Object.entries(refs).map(([r, id]) => [id, r]));
  if (!session.asked && !userText) {
    return { mode: 'question', message: 'Rainy and cool today.', question: 'What does your day look like?', options: ['Office', 'Casual errands', 'Dinner out'], outfit: empty, poolExclude: [] };
  }
  const poolExclude = [];
  const m = (userText || '').toLowerCase().match(/\bno (\w+?)s?\b/);
  if (m) for (const it of items) if ((it.tags.type + ' ' + it.tags.name).toLowerCase().includes(m[1])) poolExclude.push(refOf[it.id]);
  const left = items.filter((i) => !poolExclude.includes(refOf[i.id]));
  const turn = (session.mockTurn = (session.mockTurn || 0) + 1);
  const cold = !weather || weather.day.feelsMin < 12;
  // Ratings: +1 per liked outfit, -1 per disliked one. Liked pieces first, disliked last.
  const score = {};
  for (const o of history) if (o.rating) for (const id of o.itemIds || []) score[id] = (score[id] || 0) + o.rating;
  const pickOne = (cat, pref) => {
    let list = left.filter((i) => i.tags.category === cat);
    const ok = list.filter((i) => (score[i.id] || 0) >= 0);
    if (ok.length) list = ok;
    const liked = list.filter((i) => (score[i.id] || 0) > 0);
    if (liked.length && turn === 1) list = liked;
    const kept = list.find((i) => (session.kept || []).includes(i.id));
    if (kept) return kept;
    if (pref) { const p = list.filter(pref); if (p.length) list = p; }
    return list.length ? list[turn % list.length] : null;
  };
  const picks = [
    pickOne('upper', cold ? (i) => i.tags.warmth >= 2 : null),
    pickOne('lower'),
    pickOne('shoes', cold ? (i) => i.tags.warmth >= 3 : null),
    cold ? pickOne('outerwear') : null,
  ].filter(Boolean);
  return {
    mode: 'outfit',
    message: m ? `Got it, no ${m[1]}s. Here's another idea.` : userText ? 'Here you go.' : 'Here is a look for today.',
    question: '', options: [],
    outfit: {
      items: picks.map((i) => refOf[i.id]),
      title: cold ? 'Warm layers for rain' : 'Easy day look',
      reason: `Layers for ${weather ? weather.day.min + ' to ' + weather.day.max + '°C' : 'today'} with a warm accent from your palette.`,
      tip: 'Roll the sleeves once for a relaxed look.',
    },
    poolExclude,
  };
}

// ---------- Stage 4 ----------

// Fake match: confirms the planned outfit, or picks a plausible top + bottom + shoes.
export async function mockMatch({ items, refOf, plannedIds, hint = '' }) {
  await wait(900);
  let picks = items.filter((i) => plannedIds.includes(i.id));
  if (!picks.length) {
    const first = (cat) => items.find((i) => i.tags.category === cat);
    picks = [first('upper'), first('lower'), first('shoes')].filter(Boolean);
  }
  const cut = hint.includes('cut');
  const dark = hint.includes('dark');
  // Shoes are out of frame when the feet are cut off.
  const visible = cut ? picks.filter((i) => i.tags.category !== 'shoes') : picks;
  return {
    framing: { fullBody: !cut, cutOff: cut ? ['feet'] : [], lighting: dark ? 'dark' : 'good' },
    matches: visible.map((i, n) => ({ ref: refOf[i.id], confidence: n === visible.length - 1 && visible.length > 2 ? 'medium' : 'high', seen: i.tags.name.toLowerCase() })),
    unmatched: cut ? [] : [{ description: 'silver watch', category: 'accessory' }],
    message: cut ? 'Your feet are out of the frame, so I could not see your shoes.' : 'Nice, I found your pieces.',
  };
}

// Draws a fake mirror selfie of the given items so the log can be tried without a camera.
// kind: 'ok' | 'dark' | 'cut'
export async function demoSelfie(items, { body = null, variant = {}, kind = 'ok', scale = 1 } = {}) {
  const { outfitSVG } = await import('./outfit-render.js');
  const W = Math.round(900 * scale), H = Math.round(1600 * scale);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const wall = ctx.createLinearGradient(0, 0, 0, H);
  wall.addColorStop(0, '#E9E2D6'); wall.addColorStop(0.78, '#DCD2C2'); wall.addColorStop(0.78, '#B89B7A'); wall.addColorStop(1, '#A4876A');
  ctx.fillStyle = wall; ctx.fillRect(0, 0, W, H);
  // window light on the left
  const glow = ctx.createRadialGradient(80, 300, 20, 80, 300, 700);
  glow.addColorStop(0, 'rgba(255,255,240,.55)'); glow.addColorStop(1, 'rgba(255,255,240,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  const svg = outfitSVG(body, variant, items, { width: 400, fill: '#E3C3A6' }).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const figH = kind === 'cut' ? H * 1.08 : H * 0.84;
  const figW = figH * (img.width / img.height);
  const top = kind === 'cut' ? H * 0.06 : H * 0.07;
  ctx.drawImage(img, (W - figW) / 2, top, figW, figH);
  // phone in hand
  ctx.fillStyle = '#2B2833';
  ctx.fillRect(W * 0.6, H * 0.3, 60 * scale, 110 * scale);
  if (kind === 'dark') { ctx.fillStyle = 'rgba(8,6,14,.86)'; ctx.fillRect(0, 0, W, H); }
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.88));
}

// ---------- Stage 5 ----------

export async function mockRecapNote(facts) {
  await wait(700);
  const top = facts.mostWornTops[0] ? facts.mostWornTops[0].replace(/ \(\d+x\)$/, '').toLowerCase() : 'your basics';
  return {
    headline: facts.thumbsUp >= facts.thumbsDown ? 'Cozy and consistent' : 'A month of trying things',
    note: `You logged ${facts.daysLogged} outfits and your ${top} was the clear favorite. ${facts.missingPiece !== 'none' ? 'One new piece, ' + facts.missingPiece.replace(/ \(.*/, '').toLowerCase() + ', would open up lots of fresh combos.' : 'Your closet already covers a lot of ground.'}`,
  };
}

// Fills a month with demo outfits, mirror selfies and ratings so the recap can be tried.
// Records are marked demo: true and never overwrite a real day.
export async function seedDemoMonth(key, onProgress = () => {}, { skipToday = false, fast = false } = {}) {
  const { resize } = await import('./image.js');
  const { getBody, getMannequin } = await import('./profile.js');
  const { presetById } = await import('./mannequin.js');
  let items = (await db.all('items')).filter((i) => i.status === 'confirmed' && i.tags);
  if (!items.some((i) => i.tags.category === 'upper') || !items.some((i) => i.tags.category === 'shoes')) {
    await seedDemo();
    items = (await db.all('items')).filter((i) => i.status === 'confirmed' && i.tags);
  }
  const body = await getBody();
  const mq = await getMannequin();
  const variant = mq ? mq.v || presetById(mq.presetId).v : {};
  const cat = (c) => items.filter((i) => i.tags.category === c);
  const tops = cat('upper'), lows = cat('lower'), shoes = cat('shoes'), outers = cat('outerwear'), ones = cat('onepiece');
  const taken = new Set((await db.all('outfits')).map((o) => o.date));

  const [y, m] = key.split('-').map(Number);
  const today = new Date().toLocaleDateString('en-CA');
  const last = new Date(y, m, 0).getDate();
  const dates = [];
  for (let d = 1; d <= last; d++) {
    const date = `${key}-${String(d).padStart(2, '0')}`;
    if (date > today || (skipToday && date === today) || taken.has(date)) continue;
    if (d % 4 === 3) continue; // skip some days, like real life
    dates.push(date);
  }
  // Favorites get worn more: weighted pick so the recap has a clear winner.
  const weighted = (list, n) => list.length ? list[[0, 0, 0, 1, 1, 2, 3, 0, 1, 4][n % 10] % list.length] : null;
  const RATING = [1, 1, null, 1, -1, 1, null, 1, 1, -1, 1, null];
  const TITLES = ['Easy layers', 'Office casual', 'Weekend errands', 'Cozy knit day', 'Dinner out', 'Rainy commute', 'Clean basics', 'Coffee with friends'];
  let n = 0;
  for (const date of dates) {
    const useOne = ones.length && n % 7 === 5;
    const picks = (useOne ? [ones[0]] : [weighted(tops, n), lows.length ? lows[(n * 3) % lows.length] : null])
      .concat([shoes.length ? shoes[(n * 5 + 1) % shoes.length] : null, outers.length && n % 2 ? outers[n % outers.length] : null])
      .filter(Boolean);
    // fast: draw at final size and store as is (demo setup on slow phones).
    const blob = await demoSelfie(picks, { body, variant, kind: 'ok', scale: fast ? 0.6 : 1 });
    const image = fast ? blob : await resize(blob, 1000, 0.8);
    const thumb = await resize(image, 360, 0.78);
    const takenAt = new Date(date + 'T08:30:00').getTime();
    const photo = { id: uid(), date, takenAt, source: 'demo-month', image, thumb, quality: { mean: 160, tooDark: false, tooBright: false }, framing: { fullBody: true, cutOff: [], lighting: 'good' }, demo: true };
    await db.put('photos', photo);
    await db.put('outfits', {
      id: uid(), date, itemIds: picks.map((i) => i.id), title: TITLES[n % TITLES.length], reason: '', weather: null,
      status: 'worn', rating: RATING[n % RATING.length], photoId: photo.id, photoIds: [photo.id],
      createdAt: takenAt, updatedAt: takenAt, loggedAt: takenAt, demo: true,
    });
    n++;
    onProgress(n, dates.length);
  }
  window.dispatchEvent(new CustomEvent('log-changed'));
  return n;
}
