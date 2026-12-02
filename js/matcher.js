// Stage 4: match the mirror selfie to wardrobe items, fully on this device.
// Today's planned outfit is the starting point; colors in the top, bottom and
// feet areas of the photo confirm it or suggest other items. You confirm by tapping.
import { dominantColors, hexDist } from './local/color.js';
import { analyzeLight } from './log.js';
import { checkBody } from './local/pose.js';
import { isMock, mockMatch } from './mock.js';

const REGIONS = {
  upper: { x0: 0.3, y0: 0.2, x1: 0.7, y1: 0.45 },
  lower: { x0: 0.32, y0: 0.52, x1: 0.68, y1: 0.8 },
  shoes: { x0: 0.25, y0: 0.88, x1: 0.75, y1: 0.98 },
};
const REGION_OF = { upper: 'upper', outerwear: 'upper', onepiece: 'upper', lower: 'lower', shoes: 'shoes' };

// Distance from an item's main colors to the colors seen in its body area.
const dist = (item, seen) => {
  const cols = (item.tags.colors || []).slice(0, 2).map((c) => c.hex);
  if (!cols.length || !seen.length) return 99;
  return Math.min(...cols.flatMap((h) => seen.map((s) => hexDist(h, s.hex))));
};

// items: confirmed wardrobe items. plannedIds: today's planned outfit (hint).
export async function matchPhoto(photoBlob, items, plannedIds = [], { mockHint = '' } = {}) {
  if (isMock() && mockHint) {
    const refOf = Object.fromEntries(items.map((it, n) => [it.id, 'i' + (n + 1)]));
    const refs = Object.fromEntries(Object.entries(refOf).map(([id, r]) => [r, id]));
    const out = await mockMatch({ items, refOf, plannedIds, hint: mockHint });
    return {
      matches: out.matches.map((m) => ({ itemId: refs[m.ref], confidence: m.confidence, seen: m.seen })).filter((m) => m.itemId),
      unmatched: [], framing: out.framing, message: out.message, at: Date.now(),
    };
  }
  const body = await checkBody(photoBlob).catch(() => null);
  const regions = { ...REGIONS };
  if (body && body.box) {
    // Put the color areas on the actual body: chest, thighs, feet.
    const b = body.box, cl = (v) => Math.max(0, Math.min(1, v));
    const pad = (b.x1 - b.x0) * 0.1;
    regions.upper = { x0: cl(b.x0 + pad), x1: cl(b.x1 - pad), y0: cl(b.shoulder + (b.hip - b.shoulder) * 0.15), y1: cl(b.hip - (b.hip - b.shoulder) * 0.1) };
    regions.lower = { x0: cl(b.x0), x1: cl(b.x1), y0: cl(b.hip + (b.knee - b.hip) * 0.1), y1: cl(b.knee) };
    regions.shoes = { x0: cl(b.x0 - pad * 2), x1: cl(b.x1 + pad * 2), y0: cl(b.ankle), y1: cl(b.ankle + (b.ankle - b.knee) * 0.35) };
  }
  const seen = {};
  for (const [k, r] of Object.entries(regions)) {
    if (r.y1 - r.y0 < 0.02 || r.x1 - r.x0 < 0.02) { seen[k] = []; continue; }
    try { seen[k] = await dominantColors(photoBlob, { max: 3, region: r, dropBackground: false }); } catch { seen[k] = []; }
  }
  const light = await analyzeLight(photoBlob).catch(() => null);
  const matches = [];
  const used = new Set();
  // Planned pieces first: kept when the colors agree, flagged medium when they don't.
  for (const id of plannedIds) {
    const it = items.find((i) => i.id === id);
    if (!it || it.tags.category === 'accessory') continue;
    const d = dist(it, seen[REGION_OF[it.tags.category]] || []);
    matches.push({ itemId: id, confidence: d < 20 ? 'high' : 'medium', seen: 'planned for today' });
    used.add(REGION_OF[it.tags.category] + (it.tags.category === 'outerwear' ? '-o' : ''));
  }
  // Fill empty areas with the closest-colored item as a low-confidence guess.
  for (const area of ['upper', 'lower', 'shoes']) {
    if (used.has(area) || (area === 'lower' && matches.some((m) => items.find((i) => i.id === m.itemId)?.tags.category === 'onepiece'))) continue;
    const cands = items.filter((i) => REGION_OF[i.tags.category] === area && i.tags.category !== 'outerwear')
      .map((i) => [i, dist(i, seen[area])]).sort((a, b) => a[1] - b[1]);
    if (cands[0] && cands[0][1] < 25) matches.push({ itemId: cands[0][0].id, confidence: cands[0][1] < 10 ? 'medium' : 'low', seen: `${seen[area][0]?.name || ''} ${area === 'shoes' ? 'shoes' : area === 'upper' ? 'top' : 'bottom'}`.trim() });
  }
  const lighting = !light ? 'good' : light.tooDark ? 'dark' : light.mean < 85 ? 'dim' : light.tooBright ? 'harsh' : 'good';
  return {
    matches,
    unmatched: [],
    framing: { fullBody: body ? body.fullBody : true, cutOff: body ? body.cutOff : [], lighting, checked: !!body, person: body ? body.person : null },
    message: body && !body.person ? 'I could not find a person in this photo. Pick what you wore below.'
      : matches.length ? 'Check the pieces below and tap to fix anything.' : 'Pick what you wore below.',
    at: Date.now(),
  };
}
