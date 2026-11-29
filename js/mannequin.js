// Parametric front-view mannequin silhouettes built from body measurements.
// Drawn in a 200 x 500 viewBox. Stage 3 places garments using geometry() anchors.
// Measurements never leave the device.

export const FRAMES = ['feminine', 'neutral', 'masculine'];
export const VB = { w: 200, h: 500 };
const TOP = 12, FIG_H = 476, CX = 100;

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Fill in missing measurements with typical ratios so the figure is always drawable.
export function fillDefaults(m = {}) {
  const height = clamp(num(m.height) || 170, 120, 220);
  const frame = FRAMES.includes(m.frame) ? m.frame : 'neutral';
  const f = frame === 'feminine' ? 0 : frame === 'masculine' ? 1 : 0.5;
  const pick = (v, ratio, lo, hi) => clamp(num(v) || height * ratio, height * lo, height * hi);
  return {
    height, frame, f,
    shoulders: pick(m.shoulders, 0.225 + 0.022 * f, 0.17, 0.32),
    chest: pick(m.chest, 0.53 + 0.03 * f, 0.38, 0.9),
    waist: pick(m.waist, 0.42 + 0.06 * f, 0.3, 0.9),
    hips: pick(m.hips, 0.58 - 0.03 * f, 0.4, 0.95),
    inseam: pick(m.inseam, 0.455, 0.38, 0.52),
  };
}

// v: variant multipliers { width, shoulders, chest, waist, hips, leg }
export function geometry(m, v = {}) {
  const b = fillDefaults(m);
  const k = FIG_H / b.height; // viewBox units per cm
  const W = v.width || 1;
  const Y = (r) => TOP + r * FIG_H;
  const bottom = TOP + FIG_H;

  const shoulderHW = ((b.shoulders + 3) / 2) * k * W * (v.shoulders || 1);
  const chestHW = (b.chest / 2.8 / 2) * k * W * (v.chest || 1);
  const waistHW = (b.waist / 2.85 / 2) * k * W * (v.waist || 1);
  const hipHW = Math.max((b.hips / 2.7 / 2) * k * W * (v.hips || 1), waistHW * 0.9);
  const neckHW = ((10.5 + 2 * b.f) / 2) * k;
  const headRX = 8.2 * k * (1 + 0.04 * b.f), headRY = 11.6 * k;

  const crotchY = clamp(bottom - b.inseam * k * (1 + (v.leg || 0)), Y(0.47), Y(0.6));
  const legScale = (bottom - crotchY) / (FIG_H * 0.455); // stretch knee etc. with leg length
  const fromBottom = (r) => bottom - r * FIG_H * legScale;

  const g = {
    k, frame: b.frame, cx: CX, top: TOP, bottom,
    headCY: TOP + headRY, headRX, headRY,
    chinY: TOP + headRY * 2,
    neckY: Y(0.155),
    shoulderY: Y(0.182),
    armpitY: Y(0.235),
    chestY: Y(0.268),
    waistY: Y(0.39),
    hipY: lerp(Y(0.39), crotchY, 0.68),
    crotchY,
    kneeY: fromBottom(0.285),
    calfY: fromBottom(0.2),
    ankleY: fromBottom(0.045),
    neckHW, shoulderHW, chestHW, waistHW, hipHW,
  };
  g.elbowY = lerp(g.shoulderY, g.waistY, 0.92);
  g.wristY = lerp(g.waistY, crotchY, 0.95);
  g.handY = g.wristY + 8.5 * k;
  g.armW = clamp(chestHW * 0.36, 9 * k * 0.9, 16 * k);
  // Keep hands clear of the hips.
  g.elbowCX = Math.max(shoulderHW + 2, waistHW + 2 + g.armW * 0.42);
  g.wristCX = Math.max(shoulderHW + 6, hipHW + 3 + g.armW * 0.3, g.elbowCX + 3);
  g.armTopCX = shoulderHW - g.armW * 0.32;
  return g;
}

// Closed smooth path through points (Catmull-Rom -> cubic Bezier).
export function smooth(pts, closed = true) {
  const n = pts.length;
  const p = (i) => pts[closed ? (i + n) % n : clamp(i, 0, n - 1)];
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = p(i - 1), p1 = p(i), p2 = p(i + 1), p3 = p(i + 2);
    const t = 1 / 6;
    d += ` C${f1(p1[0] + (p2[0] - p0[0]) * t)} ${f1(p1[1] + (p2[1] - p0[1]) * t)} ${f1(p2[0] - (p3[0] - p1[0]) * t)} ${f1(p2[1] - (p3[1] - p1[1]) * t)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d + (closed ? ' Z' : '');
}
export const f1 = (n) => Math.round(n * 10) / 10;

function bodyPath(g) {
  const fem = g.frame === 'feminine' ? 1 : g.frame === 'neutral' ? 0.5 : 0;
  const ubY = lerp(g.chestY, g.waistY, 0.35);
  const ubX = lerp(g.chestHW, g.waistHW, 0.4) - fem * 2.5;
  const thighY = g.crotchY + (g.kneeY - g.crotchY) * 0.18;
  const h = g.hipHW;
  // Right half, top to bottom (x is offset from center).
  const outer = [
    [g.neckHW * 0.85, g.chinY - 4],
    [g.neckHW + 1, g.neckY],
    [g.shoulderHW * 0.72, g.shoulderY - 3],
    [g.shoulderHW, g.shoulderY + 7],
    [g.chestHW + 0.5, g.armpitY],
    [g.chestHW + fem * 1.5, g.chestY],
    [ubX, ubY],
    [g.waistHW, g.waistY],
    [h, g.hipY],
    [h * 0.95, thighY],
    [h * 0.62, g.kneeY],
    [h * 0.63, g.calfY],
    [h * 0.38, g.ankleY],
    [h * 0.42 + 3, g.bottom - 2],
    [h * 0.34, g.bottom],
  ];
  const inner = [
    [h * 0.12, g.bottom],
    [h * 0.15, g.ankleY],
    [h * 0.12, g.calfY],
    [h * 0.15, g.kneeY],
    [3, thighY],
    [1.2, g.crotchY],
  ];
  const right = [...outer, ...inner].map(([x, y]) => [CX + x, y]);
  const left = [...outer, ...inner].reverse().map(([x, y]) => [CX - x, y]);
  return smooth([...right, ...left]);
}

function armPath(g, side) {
  const s = side;
  const c = [
    [g.armTopCX, g.shoulderY + g.armW * 0.5, g.armW * 0.55],
    [lerp(g.armTopCX, g.elbowCX, 0.5), lerp(g.shoulderY, g.elbowY, 0.5), g.armW * 0.5],
    [g.elbowCX, g.elbowY, g.armW * 0.41],
    [g.wristCX, g.wristY, g.armW * 0.29],
    [g.wristCX + 1, g.handY - 3, g.armW * 0.38],
  ];
  const outer = c.map(([x, y, w]) => [CX + s * (x + w), y]);
  const inner = c.map(([x, y, w]) => [CX + s * (x - w), y]).reverse();
  const tip = [CX + s * (g.wristCX + 1.5), g.handY + 3];
  const top = [CX + s * (g.armTopCX - g.armW * 0.2), g.shoulderY - 1];
  return smooth([top, ...outer, tip, ...inner]);
}

export function mannequinSVG(m, v = {}, { width = 120, fill = '#DCD5EE', stroke = 'rgba(38,33,58,.28)', guides = false, cls = '' } = {}) {
  const g = geometry(m, v);
  const height = Math.round(width * VB.h / VB.w);
  let guide = '';
  if (guides) {
    const line = (y, hw, label) => `<line x1="${f1(CX - hw - 6)}" x2="${f1(CX + hw + 6)}" y1="${f1(y)}" y2="${f1(y)}" stroke="#B4432A" stroke-width="1.2" stroke-dasharray="3 3"/><text x="${f1(CX + hw + 9)}" y="${f1(y + 3.5)}" font-size="10" fill="#8E3320" font-family="DM Sans, sans-serif">${label}</text>`;
    guide = line(g.chestY, g.chestHW, 'chest') + line(g.waistY, g.waistHW, 'waist') + line(g.hipY, g.hipHW, 'hips');
  }
  return `<svg class="${cls}" width="${width}" height="${height}" viewBox="0 0 ${VB.w} ${VB.h}" aria-hidden="true">
    ${mannequinShapes(g, fill, stroke)}
    ${guide}
  </svg>`;
}

// Bare figure markup (no <svg> wrapper), used by the outfit renderer.
export function mannequinShapes(g, fill = '#DCD5EE', stroke = 'rgba(38,33,58,.28)') {
  const st = `stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"`;
  return `<path d="${armPath(g, 1)}" fill="${fill}" ${st}/>
    <path d="${armPath(g, -1)}" fill="${fill}" ${st}/>
    <path d="${bodyPath(g)}" fill="${fill}" ${st}/>
    <ellipse cx="${CX}" cy="${f1(g.headCY)}" rx="${f1(g.headRX)}" ry="${f1(g.headRY)}" fill="${fill}" ${st}/>`;
}

// Preset silhouettes generated around the measurements; the user picks one.
export const PRESETS = [
  { id: 'measured', label: 'As measured', v: {} },
  { id: 'lean', label: 'Leaner', v: { width: 0.92 } },
  { id: 'soft', label: 'Softer', v: { width: 1.03, waist: 1.07, hips: 1.04 } },
  { id: 'athletic', label: 'Athletic', v: { shoulders: 1.08, chest: 1.05, waist: 0.95 } },
  { id: 'curvy', label: 'Curvier', v: { chest: 1.04, waist: 0.93, hips: 1.07 } },
  { id: 'long', label: 'Longer legs', v: { leg: 0.035 } },
];

export const presetById = (id) => PRESETS.find((p) => p.id === id) || PRESETS[0];
