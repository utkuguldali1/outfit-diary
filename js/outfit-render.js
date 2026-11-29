// Draws an outfit as flat vector garments on the chosen mannequin silhouette.
// Shapes are built from the same geometry() anchors as the mannequin, so they
// follow the user's proportions. Colors and patterns come from item tags.
import { geometry, mannequinShapes, smooth, f1, VB } from './mannequin.js';
import { shapeFor, patternDef } from './garments.js';

const CX = 100;
const lerp = (a, b, t) => a + (b - a) * t;
const STROKE = 'rgba(38,33,58,.22)';

// Mirror a right-half outline (x offsets from center) into a full closed shape.
function mirrored(half) {
  const right = half.map(([x, y]) => [CX + x, y]);
  const left = [...half].reverse().map(([x, y]) => [CX - x, y]);
  return smooth([...right, ...left]);
}
const poly = (pts) => 'M' + pts.map(([x, y]) => `${f1(x)} ${f1(y)}`).join(' L') + ' Z';

// Sleeve that follows the arm from the shoulder to `t` (0 = shoulder, 1 = wrist).
function sleeve(g, side, t, ease = 3) {
  const s = side;
  const seg = [
    [g.armTopCX, g.shoulderY + g.armW * 0.5, g.armW * 0.55],
    [g.elbowCX, g.elbowY, g.armW * 0.41],
    [g.wristCX, g.wristY, g.armW * 0.29],
  ];
  const at = (u) => {
    if (u <= 0.5) { const k = u / 0.5; return seg[0].map((v, i) => lerp(v, seg[1][i], k)); }
    const k = (u - 0.5) / 0.5; return seg[1].map((v, i) => lerp(v, seg[2][i], k));
  };
  const steps = [0, t * 0.5, t];
  const pts = steps.map(at);
  const outer = pts.map(([x, y, w]) => [CX + s * (x + w + ease), y]);
  const inner = pts.map(([x, y, w]) => [CX + s * (x - w - ease * 0.6), y]).reverse();
  const top = [CX + s * (g.shoulderHW * 0.7), g.shoulderY - 3];
  const pit = [CX + s * (g.chestHW - 2), g.armpitY + 4];
  return poly([top, ...outer, ...inner, pit]);
}

// Torso outline (right half) from the neckline down to hemY.
function torsoHalf(g, hemY, { ease = 3, flare = 1, neckDrop = 4 } = {}) {
  const hemHW = (hemY > g.waistY ? lerp(g.waistHW, g.hipHW, Math.min(1, (hemY - g.waistY) / (g.hipY - g.waistY))) : g.waistHW) * flare;
  return [
    [0.01, g.neckY + neckDrop],
    [g.neckHW + 1.5, g.neckY - 1],
    [g.shoulderHW * 0.75, g.shoulderY - 2],
    [g.shoulderHW + ease * 0.5, g.shoulderY + 6],
    [g.chestHW + ease, g.armpitY + 2],
    [g.chestHW + ease, g.chestY],
    [Math.max(g.waistHW, (g.chestHW + g.waistHW) / 2) + ease, g.waistY],
    [hemHW + ease + 1, hemY],
    [0.01, hemY + 1.5],
  ];
}

function legsPath(g, hemT, { ease = 3, wide = 1 } = {}) {
  // hemT: 0 = crotch, 1 = ankle
  const h = g.hipHW;
  const thighY = g.crotchY + (g.kneeY - g.crotchY) * 0.18;
  const hemY = hemT >= 1 ? g.ankleY + (g.bottom - g.ankleY) * 0.55 : lerp(g.crotchY, g.ankleY, hemT);
  const outerAt = (y) => {
    if (y <= g.kneeY) return lerp(h * 0.96, h * 0.62, (y - thighY) / (g.kneeY - thighY));
    return lerp(h * 0.62, h * 0.4, (y - g.kneeY) / (g.ankleY - g.kneeY));
  };
  const innerAt = (y) => (y <= g.kneeY ? lerp(3, h * 0.15, (y - thighY) / (g.kneeY - thighY)) : h * 0.14);
  const hemOuter = Math.max(outerAt(hemY), h * 0.4) * wide + ease;
  const hemInner = Math.max(0.5, innerAt(hemY) - ease * 0.6 * wide);
  const half = [
    [g.waistHW + ease, g.waistY - 3],
    [h + ease, g.hipY],
    [h * 0.96 + ease, Math.min(thighY, hemY)],
  ];
  if (hemY > g.kneeY + 4) half.push([h * 0.62 * Math.max(1, wide * 0.95) + ease, g.kneeY]);
  half.push([hemOuter, hemY], [hemInner, hemY]);
  if (hemY > g.kneeY + 4) half.push([h * 0.15 - ease * 0.4, g.kneeY]);
  half.push([0.5, g.crotchY + 2]);
  const right = half.map(([x, y]) => [CX + x, y]);
  const left = [...half].reverse().map(([x, y]) => [CX - x, y]);
  return poly([...right, ...left]);
}

function skirtPath(g, hemY, flare = 1.3) {
  const hemHW = g.hipHW * flare + 4;
  return poly([
    [CX - g.waistHW - 3, g.waistY - 3], [CX + g.waistHW + 3, g.waistY - 3],
    [CX + g.hipHW + 4, g.hipY], [CX + hemHW, hemY], [CX - hemHW, hemY], [CX - g.hipHW - 4, g.hipY],
  ]);
}

function shoesPaths(g, boot) {
  const h = g.hipHW;
  const out = [];
  for (const s of [1, -1]) {
    const inner = h * 0.08, outer = h * 0.47 + 5;
    const top = boot ? g.calfY + 6 : g.ankleY + (g.bottom - g.ankleY) * 0.35;
    const toe = g.bottom + 4;
    const pts = boot
      ? [[inner + 1, top], [h * 0.52 + 2, top], [h * 0.44 + 3, g.ankleY], [outer, g.bottom - 4], [outer, toe], [inner, toe], [inner, g.ankleY]]
      : [[inner + 1, top], [h * 0.42 + 2, top], [outer, g.bottom - 3], [outer, toe], [inner, toe]];
    out.push(poly(pts.map(([x, y]) => [CX + s * x, y])));
  }
  return out;
}

function fillFor(item, defs) {
  const tags = item.tags || {};
  const colors = tags.colors && tags.colors.length ? tags.colors : [{ hex: '#BBBBBB' }];
  const c1 = colors[0].hex;
  const c2 = (colors[1] && colors[1].hex) || '#FFFFFF';
  const id = 'op' + Math.random().toString(36).slice(2, 8);
  const def = patternDef(id, tags.pattern, c1, c2);
  if (!def) return c1;
  defs.push(def);
  return `url(#${id})`;
}

const LAYER = { shoes: 0, lower: 1, upper: 2, onepiece: 2, outerwear: 4, accessory: 5 };

// items: wardrobe items with tags. Returns an <svg> string.
export function outfitSVG(body, variant, items, { width = 200, fill = '#DCD5EE' } = {}) {
  const g = geometry(body || {}, variant || {});
  const height = Math.round(width * VB.h / VB.w);
  const defs = [];
  const layers = [];
  const sorted = [...items].sort((a, b) => (LAYER[cat(a)] ?? 3) - (LAYER[cat(b)] ?? 3));
  let upperCount = 0;
  for (const it of sorted) {
    const f = fillFor(it, defs);
    const st = `stroke="${STROKE}" stroke-width="1.5" stroke-linejoin="round"`;
    const shape = shapeFor(it);
    const c = cat(it);
    const paths = [];
    if (c === 'shoes' || shape === 'shoe' || shape === 'boot') {
      paths.push(...shoesPaths(g, shape === 'boot'));
    } else if (shape === 'pants') {
      paths.push(legsPath(g, 1, { wide: /wide|flare|cargo|jogger/.test(type(it)) ? 1.15 : 1 }));
    } else if (shape === 'shorts') {
      paths.push(legsPath(g, 0.32));
    } else if (shape === 'skirt') {
      const long = /maxi|long|midi/.test(type(it) + name(it));
      paths.push(skirtPath(g, long ? lerp(g.kneeY, g.ankleY, 0.6) : g.kneeY - 6, long ? 1.45 : 1.3));
    } else if (shape === 'dress') {
      const hem = lerp(g.kneeY, g.calfY, 0.3);
      const short = /jumpsuit/.test(type(it));
      if (short) paths.push(legsPath(g, 1));
      paths.push(sleeve(g, 1, 0.22), sleeve(g, -1, 0.22));
      paths.push(mirrored(torsoHalf(g, g.waistY, { ease: 2 })));
      if (!short) paths.push(skirtPath(g, hem, 1.45));
    } else if (shape === 'jacket' || shape === 'coat') {
      const coat = shape === 'coat';
      const hemY = coat ? lerp(g.kneeY, g.calfY, 0.2) : g.hipY + 10;
      paths.push(sleeve(g, 1, 1.02, 5), sleeve(g, -1, 1.02, 5));
      // Open front: two panels with a gap showing the layer underneath.
      const gap = 4;
      const half = torsoHalf(g, hemY, { ease: 6, flare: coat ? 1.35 : 1.08, neckDrop: 0 }).slice(1, -1);
      const panel = [[gap, g.chestY + 4], ...half, [gap, hemY + 1]];
      paths.push(poly(panel.map(([x, y]) => [CX + x, y])));
      paths.push(poly(panel.map(([x, y]) => [CX - x, y])));
    } else if (shape === 'bag') {
      const x = CX + g.wristCX + 2, y = g.handY - 4;
      paths.push(`M${f1(CX + g.shoulderHW * 0.6)} ${f1(g.shoulderY)} L${f1(x + 6)} ${f1(y)}`);
      paths.push(poly([[x - 4, y], [x + 26, y], [x + 24, y + 30], [x - 2, y + 30]]));
    } else if (shape === 'hat') {
      const y = g.headCY - g.headRY * 0.35;
      paths.push(`M${f1(CX - g.headRX * 1.7)} ${f1(y)} Q${CX} ${f1(y - 6)} ${f1(CX + g.headRX * 1.7)} ${f1(y)} Q${CX} ${f1(y + 5)} ${f1(CX - g.headRX * 1.7)} ${f1(y)} Z`);
      paths.push(`M${f1(CX - g.headRX * 1.05)} ${f1(y)} Q${f1(CX - g.headRX)} ${f1(g.top - 3)} ${CX} ${f1(g.top - 3)} Q${f1(CX + g.headRX)} ${f1(g.top - 3)} ${f1(CX + g.headRX * 1.05)} ${f1(y)} Z`);
    } else if (c === 'accessory') {
      continue; // scarves, belts etc. are listed but not drawn
    } else {
      // Upper body base layers. A second upper (e.g. sweater over shirt) sits a bit wider.
      const extra = upperCount++ * 1.5;
      const long = shape === 'longsleeve';
      const hemY = lerp(g.waistY, g.hipY, /crop/.test(type(it)) ? 0.1 : 0.75) + extra;
      paths.push(sleeve(g, 1, long ? 1 : 0.3, 3 + extra), sleeve(g, -1, long ? 1 : 0.3, 3 + extra));
      paths.push(mirrored(torsoHalf(g, hemY, { ease: 3 + extra, neckDrop: /turtle/.test(type(it)) ? -8 : 4 })));
    }
    const isLine = (d) => !d.endsWith('Z');
    layers.push(paths.map((d) => isLine(d)
      ? `<path d="${d}" fill="none" stroke="${(it.tags.colors && it.tags.colors[0] && it.tags.colors[0].hex) || '#999'}" stroke-width="2.5" stroke-linecap="round"/>`
      : `<path d="${d}" fill="${f}" ${st}/>`).join(''));
  }
  return `<svg class="outfit-svg" width="${width}" height="${height}" viewBox="-10 -6 ${VB.w + 20} ${VB.h + 14}" role="img" aria-label="Outfit on your mannequin">
    ${defs.length ? `<defs>${defs.join('')}</defs>` : ''}
    ${mannequinShapes(g, fill)}
    ${layers.join('\n')}
  </svg>`;
}

const cat = (it) => (it.tags && it.tags.category) || 'upper';
const type = (it) => (it.tags && it.tags.type) || '';
const name = (it) => ((it.tags && it.tags.name) || '').toLowerCase();
