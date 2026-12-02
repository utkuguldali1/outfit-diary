// On-device color helpers: dominant colors from a photo, color names, distances.
// No network, no model: plain canvas pixels + a small k-means.

const NAMES = [
  ['black', '#1E1E22'], ['charcoal', '#3A3A40'], ['grey', '#8E9094'], ['light grey', '#C9CACD'], ['white', '#F4F3EF'],
  ['cream', '#F1EADF'], ['beige', '#CDB892'], ['camel', '#B98B57'], ['tan', '#A67B5B'], ['brown', '#6B4A33'], ['dark brown', '#4A3022'],
  ['rust', '#B5532F'], ['orange', '#E07A2E'], ['mustard', '#D1A23A'], ['yellow', '#EBD04A'],
  ['olive', '#5B6236'], ['khaki', '#9A9467'], ['green', '#3F8A4E'], ['sage', '#A3B596'], ['forest green', '#2F4A35'], ['teal', '#2C7A7B'],
  ['navy', '#23305A'], ['blue', '#3D64B0'], ['denim', '#4A6A9B'], ['light blue', '#A9C4E2'], ['sky blue', '#7FB3E0'],
  ['purple', '#6B4C9A'], ['lilac', '#B9A5D6'], ['burgundy', '#6E2233'], ['red', '#C0392B'], ['pink', '#E89BB4'], ['blush', '#EBC3BF'], ['coral', '#EE7F6B'],
];

export const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const rgbToHex = ([r, g, b]) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();

// sRGB -> CIE Lab, for perceptual distances.
export function rgbToLab([r, g, b]) {
  const f = (c) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  return [116 * t(y) - 16, 500 * (t(x) - t(y)), 200 * (t(y) - t(z))];
}
export const labDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const hexDist = (a, b) => labDist(rgbToLab(hexToRgb(a)), rgbToLab(hexToRgb(b)));

const NAME_LAB = NAMES.map(([n, h]) => [n, rgbToLab(hexToRgb(h))]);
export function colorName(hex) {
  const lab = rgbToLab(hexToRgb(hex));
  let best = NAMES[0][0], d = Infinity;
  for (const [n, l] of NAME_LAB) { const x = labDist(lab, l); if (x < d) { d = x; best = n; } }
  return best;
}

// HSL helpers used by the outfit engine.
export function hexToHsl(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
// Neutral = low saturation, very dark/light, or the beige/camel/denim family.
export function isNeutral(hex) {
  const [h, s, l] = hexToHsl(hex);
  if (s < 0.18 || l < 0.16 || l > 0.9) return true;
  if (h >= 20 && h <= 50 && s < 0.5) return true; // beige, camel, tan, brown
  if (h >= 200 && h <= 230 && s < 0.45) return true; // denim, navy
  return false;
}

async function pixels(source, size) {
  const bmp = source instanceof Blob ? await createImageBitmap(source) : source;
  const scale = size / Math.max(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  if (source instanceof Blob && bmp.close) bmp.close();
  return { data: ctx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
}

function kmeans(points, k, iters = 12) {
  if (!points.length) return [];
  k = Math.min(k, points.length);
  // Deterministic seeding: spread over the points sorted by lightness.
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  let cents = Array.from({ length: k }, (_, i) => sorted[Math.floor(((i + 0.5) / k) * sorted.length)].slice());
  let assign = new Array(points.length).fill(0);
  for (let it = 0; it < iters; it++) {
    for (let p = 0; p < points.length; p++) {
      let best = 0, d = Infinity;
      for (let c = 0; c < k; c++) { const x = labDist(points[p], cents[c]); if (x < d) { d = x; best = c; } }
      assign[p] = best;
    }
    const sum = cents.map(() => [0, 0, 0, 0]);
    for (let p = 0; p < points.length; p++) { const s = sum[assign[p]]; s[0] += points[p][0]; s[1] += points[p][1]; s[2] += points[p][2]; s[3]++; }
    cents = cents.map((c, i) => (sum[i][3] ? [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3]] : c));
  }
  const counts = cents.map(() => 0);
  for (const a of assign) counts[a]++;
  return cents.map((c, i) => ({ lab: c, count: counts[i] }));
}

// Dominant colors of the main subject. The photo border is treated as background
// (bed, floor, wall) and colors close to it are dropped.
// region: optional {x0,y0,x1,y1} as 0-1 fractions to look only at part of the image.
export async function dominantColors(source, { max = 3, region = null, dropBackground = true } = {}) {
  const { data, w, h } = await pixels(source, 96);
  const labAt = (x, y) => { const i = (y * w + x) * 4; return { lab: rgbToLab([data[i], data[i + 1], data[i + 2]]), rgb: [data[i], data[i + 1], data[i + 2]] }; };
  const border = [];
  const bw = Math.max(2, Math.round(Math.min(w, h) * 0.06));
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    if (x < bw || y < bw || x >= w - bw || y >= h - bw) border.push(labAt(x, y).lab);
  }
  const bg = dropBackground ? kmeans(border, 2).filter((c) => c.count > border.length * 0.25).map((c) => c.lab) : [];
  const r = region || { x0: 0.12, y0: 0.1, x1: 0.88, y1: 0.9 };
  const pts = [], rgbs = [];
  for (let y = Math.floor(r.y0 * h); y < Math.ceil(r.y1 * h); y++) for (let x = Math.floor(r.x0 * w); x < Math.ceil(r.x1 * w); x++) {
    const p = labAt(x, y);
    if (bg.some((b) => labDist(b, p.lab) < 14)) continue;
    pts.push(p.lab); rgbs.push(p.rgb);
  }
  const use = pts.length > 40 ? pts : border; // whole photo is "background": fall back
  const clusters = kmeans(use, 5).filter((c) => c.count).sort((a, b) => b.count - a.count);
  // Merge clusters that look the same, then keep the big ones.
  const merged = [];
  for (const c of clusters) {
    const m = merged.find((x) => labDist(x.lab, c.lab) < 12);
    if (m) m.count += c.count; else merged.push({ ...c });
  }
  const total = merged.reduce((a, c) => a + c.count, 0) || 1;
  return merged.filter((c, i) => i === 0 || c.count / total > 0.12).slice(0, max).map((c) => {
    const hex = rgbToHex(labToRgb(c.lab));
    return { name: colorName(hex), hex, share: +(c.count / total).toFixed(2) };
  });
}

export function labToRgb([L, a, b]) {
  let y = (L + 16) / 116, x = a / 500 + y, z = y - b / 200;
  const f = (t) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  x = f(x) * 0.95047; y = f(y); z = f(z) * 1.08883;
  let r = x * 3.2406 + y * -1.5372 + z * -0.4986;
  let g = x * -0.9689 + y * 1.8758 + z * 0.0415;
  let bl = x * 0.0557 + y * -0.204 + z * 1.057;
  const g2 = (c) => Math.max(0, Math.min(255, 255 * (c > 0.0031308 ? 1.055 * c ** (1 / 2.4) - 0.055 : 12.92 * c)));
  return [g2(r), g2(g), g2(bl)];
}

// Rough pattern guess from how busy the subject is: share of strong edges.
export async function patternGuess(source) {
  const { data, w, h } = await pixels(source, 96);
  const lum = (x, y) => { const i = (y * w + x) * 4; return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]; };
  let edges = 0, n = 0;
  for (let y = Math.floor(h * 0.25); y < h * 0.75; y++) for (let x = Math.floor(w * 0.25); x < w * 0.75; x++) {
    n++;
    if (Math.abs(lum(x + 1, y) - lum(x, y)) + Math.abs(lum(x, y + 1) - lum(x, y)) > 40) edges++;
  }
  const busy = edges / (n || 1);
  return busy > 0.18 ? 'print' : 'solid';
}
