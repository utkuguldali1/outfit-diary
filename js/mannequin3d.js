// 3D mannequin + outfit, built on the device with Three.js (no downloads, no API).
// The body is generated from the same measurements as the 2D silhouette
// (mannequin.js fillDefaults), so it follows the user's proportions.
// Garments are shells grown from the body surface and tinted from item tags.
// Units are centimetres, y is up, the floor is y = 0, the figure faces +z.
import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { fillDefaults } from './mannequin.js';
import { shapeFor } from './garments.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- body proportions ----------

// Half width of an ellipse with depth ratio d whose circumference is C (Ramanujan).
function halfWidth(C, d) {
  const h = ((1 - d) / (1 + d)) ** 2;
  return C / (Math.PI * (1 + d) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h))));
}

export function bodyDims(m = {}, v = {}) {
  const b = fillDefaults(m);
  const H = b.height, f = b.f; // f: 0 feminine .. 1 masculine
  const W = v.width || 1;
  const s = H / 172;
  const crotchY = clamp(b.inseam * (1 + (v.leg || 0)), H * 0.42, H * 0.53);
  const ls = crotchY / (H * 0.455);
  const chestC = b.chest * W * (v.chest || 1), waistC = b.waist * W * (v.waist || 1), hipC = b.hips * W * (v.hips || 1);
  const chestD = lerp(0.74, 0.68, f), waistD = lerp(0.72, 0.74, f), hipD = lerp(0.74, 0.7, f);
  const d = {
    H, f, s, frame: b.frame,
    shoulderHW: (b.shoulders / 2) * W * (v.shoulders || 1),
    chestA: halfWidth(chestC, chestD), chestB: halfWidth(chestC, chestD) * chestD,
    waistA: halfWidth(waistC, waistD), waistB: halfWidth(waistC, waistD) * waistD,
    hipA: halfWidth(hipC, hipD), hipB: halfWidth(hipC, hipD) * hipD,
    neckR: (5.2 + 0.9 * f) * s,
    headTop: H,
    chinY: H * 0.868,
    shoulderY: H * 0.818,
    armpitY: H * 0.758,
    chestY: H * 0.722,
    waistY: H * 0.612,
    crotchY,
    kneeY: H * 0.285 * ls,
    calfY: H * 0.205 * ls,
    ankleY: H * 0.042,
  };
  d.hipY = lerp(d.waistY, crotchY, 0.62);
  d.armR = Math.max(3.6 * s, (chestC * lerp(0.315, 0.345, f)) / (2 * Math.PI));
  d.thighR = Math.max(7 * s, (hipC * 0.59) / (2 * Math.PI));
  return d;
}

// Control rings for each body part: { p: center, a: half width (side), b: half depth (front), n: squareness }.
function torsoCtrl(d) {
  const { shoulderY: sy, chestA, chestB, waistA, waistB, hipA, hipB } = d;
  const fem = 1 - d.f;
  return [
    { p: V(0, sy + 3.2, -0.6), a: d.neckR * 1.2, b: d.neckR * 1.05 },
    { p: V(0, sy + 1.6, -0.6), a: d.shoulderHW * 0.5, b: chestB * 0.55 },
    { p: V(0, sy - 1.0, -0.4), a: d.shoulderHW * 0.84, b: chestB * 0.7, n: 2.3 },
    { p: V(0, sy - 4.5, -0.1), a: d.shoulderHW * 1.0, b: chestB * 0.82, n: 2.4 },
    { p: V(0, d.armpitY, 0.4), a: Math.max(chestA * 1.02, d.shoulderHW * 0.86), b: chestB * 0.95, n: 2.5 },
    { p: V(0, d.chestY, 0.8 + fem * 0.8), a: chestA, b: chestB * (1 + fem * 0.05), n: 2.3 },
    { p: V(0, lerp(d.chestY, d.waistY, 0.5), 0.3), a: lerp(chestA, waistA, 0.55), b: lerp(chestB, waistB, 0.55), n: 2.2 },
    { p: V(0, d.waistY, 0), a: waistA, b: waistB, n: 2.2 },
    { p: V(0, d.hipY, -0.8), a: hipA, b: hipB, n: 2.3 },
    { p: V(0, d.crotchY + 4, -1.2), a: hipA * 0.88, b: hipB * 0.74, n: 2.2 },
    { p: V(0, d.crotchY + 1, -1.2), a: hipA * 0.55, b: hipB * 0.45 },
  ];
}

function legCtrl(d, side) {
  const r = d.thighR;
  const legX = Math.max(r * 0.94, d.hipA - r * 1.02);
  const kneeX = legX * 0.74, ankleX = Math.max(legX * 0.6, r * 0.62);
  const x = (v) => side * v;
  return [
    { p: V(x(legX * 0.84), d.hipY + 4, -0.9), a: r * 0.92, b: r * 1.02 },
    { p: V(x(legX), d.crotchY - 2, -0.4), a: r, b: r * 1.04 },
    { p: V(x(lerp(legX, kneeX, 0.5)), lerp(d.crotchY, d.kneeY, 0.5), 0), a: r * 0.82, b: r * 0.85 },
    { p: V(x(kneeX), d.kneeY + 3, 0.2), a: r * 0.6, b: r * 0.62 },
    { p: V(x(kneeX * 0.98), d.kneeY - 4, 0), a: r * 0.58, b: r * 0.6 },
    { p: V(x(lerp(kneeX, ankleX, 0.4)), d.calfY, -0.9), a: r * 0.6, b: r * 0.66 },
    { p: V(x(ankleX), d.ankleY + 6, -0.6), a: r * 0.4, b: r * 0.42 },
    { p: V(x(ankleX), d.ankleY + 1.5, -0.6), a: r * 0.36, b: r * 0.38 },
  ];
}

function footCtrl(d, side) {
  const s = d.s, x = side * Math.max(d.thighR * 0.62, d.thighR * 0.94 * 0.6) + side * 0.6;
  const L = 25.5 * s;
  return [
    { p: V(x, 4.2 * s, -4.6 * s), a: 3.0 * s, b: 3.4 * s },
    { p: V(x, 4.3 * s, -2.5 * s), a: 3.6 * s, b: 4.0 * s },
    { p: V(x + side * 0.5, 3.5 * s, L * 0.25), a: 4.1 * s, b: 3.1 * s },
    { p: V(x + side * 0.9, 2.3 * s, L * 0.55), a: 4.5 * s, b: 2.1 * s, n: 2.4 },
    { p: V(x + side * 0.6, 1.7 * s, L * 0.72), a: 3.8 * s, b: 1.5 * s },
  ];
}

function armCtrl(d, side) {
  const r = d.armR, s = d.s;
  const S = V(side * (d.shoulderHW - r * 0.62), d.shoulderY - r * 1.25, -0.4);
  const upper = 30.5 * s, fore = 25 * s;
  const ex = Math.max(Math.abs(S.x) + 1.2, d.waistA + r * 0.95 + 1.2);
  const E = V(side * ex, S.y - upper, -1.6);
  const wx = Math.max(ex + 1.5, d.hipA + r * 0.62 + 2.2);
  const Wr = V(side * wx, E.y - fore * 0.97, 3.2);
  return [
    { p: S, a: r * 1.04, b: r * 1.06 },
    { p: S.clone().lerp(E, 0.45), a: r, b: r * 1.02 },
    { p: S.clone().lerp(E, 0.92), a: r * 0.8, b: r * 0.84 },
    { p: E.clone().lerp(Wr, 0.25), a: r * 0.84, b: r * 0.86 },
    { p: E.clone().lerp(Wr, 0.7), a: r * 0.66, b: r * 0.7 },
    { p: Wr, a: r * 0.48, b: r * 0.6 },
  ];
}

function handCtrl(d, side) {
  const arm = armCtrl(d, side);
  const w = arm[arm.length - 1].p, e = arm[arm.length - 3].p;
  const dir = w.clone().sub(e).normalize();
  const s = d.s;
  const at = (k) => w.clone().addScaledVector(dir, k * s);
  return [
    { p: at(0.5), a: 2.0 * s, b: 2.9 * s },
    { p: at(4.5).add(V(0, 0, 0.3)), a: 1.9 * s, b: 4.3 * s },
    { p: at(9).add(V(-side * 0.3, 0, 0.6)), a: 1.4 * s, b: 3.9 * s },
    { p: at(14).add(V(-side * 0.9, 0, 1.1)), a: 1.0 * s, b: 3.0 * s },
  ];
}

function thumbCtrl(d, side) {
  const arm = armCtrl(d, side);
  const w = arm[arm.length - 1].p, e = arm[arm.length - 3].p;
  const dir = w.clone().sub(e).normalize();
  const s = d.s;
  const at = (k, x, z) => w.clone().addScaledVector(dir, k * s).add(V(-side * x * s, 0, z * s));
  return [
    { p: at(2.2, 0.2, 2.2), a: 1.35 * s, b: 1.5 * s },
    { p: at(5.2, 0.7, 3.9), a: 1.15 * s, b: 1.2 * s },
    { p: at(8.2, 1.3, 4.3), a: 0.95 * s, b: 1.0 * s },
  ];
}

// ---------- tube surface builder ----------

const cr = (p0, p1, p2, p3, t) => {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
};

// Smoothly sample control rings at parameter t in [0, 1].
function ringAt(ctrl, t) {
  const n = ctrl.length;
  const x = clamp(t, 0, 1) * (n - 1);
  const i = Math.min(n - 2, Math.floor(x)), u = x - i;
  const g = (k) => ctrl[clamp(k, 0, n - 1)];
  const q = [g(i - 1), g(i), g(i + 1), g(i + 2)];
  const c = (f) => cr(f(q[0]), f(q[1]), f(q[2]), f(q[3]), u);
  const lin = (f) => lerp(f(q[1]), f(q[2]), u);
  return {
    p: V(c((r) => r.p.x), c((r) => r.p.y), c((r) => r.p.z)),
    a: Math.max(0, c((r) => r.a)),
    b: Math.max(0, c((r) => r.b)),
    n: lin((r) => r.n || 2),
  };
}

const spow = (v, e) => Math.sign(v) * Math.abs(v) ** e;

// Parameter where the tube's centre crosses height y (tubes running up or down).
function tAtY(ctrl, y) {
  let best = 0, bd = Infinity;
  for (let i = 0; i <= 400; i++) {
    const t = i / 400, dy = Math.abs(ringAt(ctrl, t).p.y - y);
    if (dy < bd) { bd = dy; best = t; }
  }
  return best;
}

// Build a smooth skinned tube through control rings.
// opts: t0/t1 (range), ease (cm added to radii), caps (round ends), gap (open-front half angle, rad),
// steps (rings per control segment), seg (points per ring), period (pattern repeat, cm).
function tube(ctrl, opts = {}) {
  const { t0 = 0, t1 = 1, ease = 0, capStart = false, capEnd = false, capLen = 0.9, gap = 0, range = null, seg = 40, period = 6, scaleA = 1, scaleB = 1 } = opts;
  const steps = Math.max(6, Math.round((opts.steps || 10) * (ctrl.length - 1) * (t1 - t0)));
  const rings = [];
  for (let i = 0; i <= steps; i++) {
    const r = ringAt(ctrl, lerp(t0, t1, i / steps));
    rings.push({ ...r, a: (r.a + ease) * scaleA, b: (r.b + ease) * scaleB });
  }
  // Tangents and frames.
  for (let i = 0; i < rings.length; i++) {
    const a = rings[Math.max(0, i - 1)].p, b = rings[Math.min(rings.length - 1, i + 1)].p;
    rings[i].t = b.clone().sub(a).normalize();
  }
  const capRings = (r, dir) => {
    const out = [], len = Math.min(r.a, r.b) * capLen;
    for (let k = 1; k <= 5; k++) {
      const phi = (k / 5) * Math.PI / 2;
      out.push({ ...r, p: r.p.clone().addScaledVector(r.t, dir * len * Math.sin(phi)), a: r.a * Math.cos(phi), b: r.b * Math.cos(phi) });
    }
    return out;
  };
  let all = rings;
  if (capStart) all = [...capRings(rings[0], -1).reverse(), ...all];
  if (capEnd) all = [...all, ...capRings(rings[rings.length - 1], 1)];

  const pos = [], uv = [], idx = [];
  let vlen = 0;
  const perim = rings.reduce((s, r) => s + Math.PI * (r.a + r.b), 0) / rings.length;
  for (let i = 0; i < all.length; i++) {
    const r = all[i];
    if (i > 0) vlen += r.p.distanceTo(all[i - 1].p);
    const t = r.t;
    const ref = Math.abs(t.z) > 0.8 ? V(0, 1, 0) : V(0, 0, 1);
    const front = ref.sub(t.clone().multiplyScalar(t.dot(ref))).normalize();
    const side = new THREE.Vector3().crossVectors(front, t).normalize();
    // Keep "side" pointing to +x for vertical tubes so pattern and winding stay consistent.
    if (Math.abs(t.z) <= 0.8 && side.x * Math.sign(-t.y || 1) < 0) side.negate();
    const e = 2 / (r.n || 2);
    const gp = typeof gap === 'function' ? gap(r.p.y) : gap;
    let th0 = gp ? Math.PI / 2 + gp : 0, th1 = gp ? Math.PI / 2 + 2 * Math.PI - gp : 2 * Math.PI;
    if (range) [th0, th1] = range(r.p.y);
    for (let j = 0; j <= seg; j++) {
      const th = lerp(th0, th1, j / seg);
      const x = r.a * spow(Math.cos(th), e), z = r.b * spow(Math.sin(th), e);
      pos.push(r.p.x + side.x * x + front.x * z, r.p.y + side.y * x + front.y * z, r.p.z + side.z * x + front.z * z);
      uv.push(((th - Math.PI / 2) / (2 * Math.PI) * perim) / period, vlen / period);
    }
  }
  const row = seg + 1;
  for (let i = 0; i < all.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (!gap && !range) {
    // Weld the seam normals so there is no visible crease.
    const n = geo.attributes.normal;
    for (let i = 0; i < all.length; i++) {
      const a = i * row, b = a + seg;
      const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
    }
  }
  return geo;
}

// Make sure the surface faces outward: flip winding if normals point inward on average.
function orient(geo, center) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  let s = 0;
  const c = center || new THREE.Vector3();
  if (!center) { geo.computeBoundingBox(); geo.boundingBox.getCenter(c); }
  for (let i = 0; i < p.count; i += 7) s += (p.getX(i) - c.x) * n.getX(i) + (p.getZ(i) - c.z) * n.getZ(i) + (p.getY(i) - c.y) * n.getY(i) * 0.2;
  if (s < 0) {
    const ix = geo.index.array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  }
  return geo;
}

// ---------- materials ----------

let fabricBump = null;
function fabricBumpTexture() {
  if (fabricBump) return fabricBump;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const img = x.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) {
    const px = i % 128, py = (i / 128) | 0;
    const weave = ((px >> 1) + (py >> 1)) % 2 ? 150 : 110;
    const v = weave + (Math.random() - 0.5) * 60;
    img.data.set([v, v, v, 255], i * 4);
  }
  x.putImageData(img, 0, 0);
  fabricBump = new THREE.CanvasTexture(c);
  fabricBump.wrapS = fabricBump.wrapT = THREE.RepeatWrapping;
  fabricBump.repeat.set(4, 4);
  return fabricBump;
}

function patternTexture(pattern, c1, c2) {
  const S = 128;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = c1; x.fillRect(0, 0, S, S);
  switch (pattern) {
    case 'striped':
      x.fillStyle = c2; x.fillRect(0, 0, S, S * 0.38); break;
    case 'checked':
      x.globalAlpha = 0.45; x.fillStyle = c2;
      x.fillRect(0, 0, S * 0.5, S); x.fillRect(0, 0, S, S * 0.5);
      x.globalAlpha = 0.35; x.fillStyle = '#000';
      x.fillRect(S * 0.72, 0, S * 0.05, S); x.fillRect(0, S * 0.72, S, S * 0.05);
      break;
    case 'dotted':
      x.fillStyle = c2;
      for (const [px, py] of [[0.25, 0.25], [0.75, 0.75]]) { x.beginPath(); x.arc(px * S, py * S, S * 0.08, 0, 7); x.fill(); }
      break;
    case 'floral':
      x.fillStyle = c2;
      for (const [px, py] of [[0.3, 0.3], [0.8, 0.75]]) for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        x.beginPath(); x.arc(px * S + Math.cos(a) * S * 0.07, py * S + Math.sin(a) * S * 0.07, S * 0.05, 0, 7); x.fill();
      }
      break;
    case 'denim': {
      x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 2;
      for (let k = -S; k < S * 2; k += 6) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + S, S); x.stroke(); }
      for (let k = 0; k < 300; k++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`; x.fillRect(Math.random() * S, Math.random() * S, 6, 2); }
      break;
    }
    case 'knit': {
      x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 5;
      for (let col = 0; col < 4; col++) for (let k = -1; k < 9; k++) {
        const cx = col * S / 4, cy = k * S / 8;
        x.beginPath(); x.moveTo(cx + 3, cy); x.lineTo(cx + S / 8, cy + S / 10); x.lineTo(cx + S / 4 - 3, cy); x.stroke();
      }
      x.fillStyle = 'rgba(255,255,255,.08)';
      for (let col = 0; col < 4; col++) x.fillRect(col * S / 4 + S / 8 - 1, 0, 2, S);
      break;
    }
    case 'quilted': {
      const g = x.createLinearGradient(0, 0, 0, S);
      g.addColorStop(0, 'rgba(0,0,0,.35)'); g.addColorStop(0.12, 'rgba(255,255,255,.10)');
      g.addColorStop(0.5, 'rgba(255,255,255,.16)'); g.addColorStop(0.88, 'rgba(0,0,0,.05)'); g.addColorStop(1, 'rgba(0,0,0,.35)');
      x.fillStyle = g; x.fillRect(0, 0, S, S);
      break;
    }
    default: return null;
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function fabricMaterial(item) {
  const tags = item.tags || {};
  const cols = tags.colors && tags.colors.length ? tags.colors : [{ hex: '#BBBBBB' }];
  const c1 = cols[0].hex, c2 = (cols[1] && cols[1].hex) || (tags.pattern === 'striped' ? '#F4F1EA' : '#FFFFFF');
  const t = ((tags.type || '') + ' ' + (tags.name || '')).toLowerCase();
  const leather = /leather|patent/.test(t), puffer = /puffer|quilted/.test(t);
  const tex = patternTexture(puffer ? 'quilted' : tags.pattern, c1, c2);
  if (puffer && tex) tex.repeat.set(1, 0.6); // channels about 10 cm apart
  const mat = new THREE.MeshPhysicalMaterial({
    color: tex ? 0xffffff : c1,
    map: tex || null,
    roughness: leather ? 0.42 : puffer ? 0.55 : tags.pattern === 'knit' ? 0.95 : 0.86,
    sheen: leather ? 0 : 0.6,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color(c1).lerp(new THREE.Color('#ffffff'), 0.5),
    clearcoat: leather ? 0.5 : 0,
    clearcoatRoughness: 0.4,
    bumpMap: leather ? null : fabricBumpTexture(),
    bumpScale: tags.pattern === 'knit' ? 1.6 : 0.7,
    side: THREE.DoubleSide,
  });
  return mat;
}

// ---------- garments ----------

const LAYER = { shoes: 0, lower: 1, onepiece: 2, upper: 2, outerwear: 4, accessory: 5 };
const typeOf = (it) => (((it.tags && it.tags.type) || '') + ' ' + ((it.tags && it.tags.name) || '')).toLowerCase();
const catOf = (it) => (it.tags && it.tags.category) || 'upper';

// Upper-body shell from the neckline to hemY. Rings are rebuilt so none sit too close
// together near the hem (close rings make the spline ripple).
function torsoShellCtrl(d, hemY, flare = 1) {
  const tc = torsoCtrl(d);
  const hip = tc[8];
  const ctrl = tc.filter((r) => r.p.y > d.hipY + 1).map((r) => ({ ...r, p: r.p.clone() }));
  if (hemY >= d.hipY - 7) {
    // Short top: drop rings too close to the hem and end on the body shape at hemY.
    while (ctrl.length > 2 && ctrl[ctrl.length - 1].p.y < hemY + 5) ctrl.pop();
    const r = ringAt(tc, tAtY(tc, hemY));
    const a = hemY < d.hipY ? Math.max(r.a, hip.a) : r.a, b = hemY < d.hipY ? Math.max(r.b, hip.b) : r.b;
    ctrl.push({ ...r, p: V(0, hemY, -0.8), a: a * flare + 0.3, b: b * flare + 0.3 });
  } else {
    // Longer: keep the hip shape, then hang straight / flare to the hem.
    ctrl.push({ ...hip, p: hip.p.clone(), a: hip.a + 0.3, b: hip.b + 0.3 });
    if (d.hipY - hemY > 14) ctrl.push({ p: V(0, lerp(d.hipY, hemY, 0.5), -0.8), a: d.hipA * lerp(1, flare, 0.5) + 0.5, b: d.hipB * lerp(1, flare, 0.5) + 0.5, n: 2.15 });
    ctrl.push({ p: V(0, hemY, -0.8), a: d.hipA * flare + 0.8, b: d.hipB * flare + 0.8, n: 2.1 });
  }
  return ctrl;
}

function torsoGarment(d, { ease, hemY, gap = 0, flare = 1, collar = 0 }) {
  const ctrl = torsoShellCtrl(d, hemY, flare);
  if (collar) ctrl.unshift({ p: V(0, d.shoulderY + 3 + collar, -0.4), a: d.neckR * 1.05, b: d.neckR * 1.0 });
  // Less ease at the neckline, a bit more over the shoulders.
  const grown = ctrl.map((r, i) => {
    const e = i === 0 ? ease * 0.35 : r.p.y > d.armpitY && r.p.y < d.shoulderY ? ease * 1.1 : ease;
    return { ...r, a: r.a + e, b: r.b + e };
  });
  return tube(grown, { gap, period: 6 });
}

// Open-front jacket: V opening from the neck to the button at the waist.
const jacketGap = (d, low) => (y) => y > d.waistY
  ? lerp(0.05, 0.6, clamp((y - d.waistY) / (d.shoulderY + 3 - d.waistY), 0, 1) ** 1.9)
  : lerp(0.07, low, clamp((d.waistY - y) / 30, 0, 1));

function sleeve(d, side, t1, ease) {
  const arm = armCtrl(d, side);
  const n = arm.length - 1;
  // Sleeve cap: starts over the top of the shoulder so no bare joint shows.
  const cap = { p: arm[0].p.clone().add(V(-side * d.armR * 0.9, -d.armR * 0.1, 0)), a: d.armR * 0.8, b: d.armR * 0.9 };
  const flare = t1 < 0.6 ? 1.4 : 0.4;
  const ctrl = [cap, ...arm.map((r, i) => ({ ...r, a: r.a + 0.6 + (i / n) * flare, b: r.b + 0.6 + (i / n) * flare }))];
  return tube(ctrl, { t1: t1 * n / (n + 1) + 1 / (n + 1), ease, period: 6 });
}

function legsGarment(d, side, hemY, { ease, wide = 1 }) {
  const ctrl = legCtrl(d, side).map((r, i) => ({ ...r, a: (r.a + ease) * (i > 2 ? wide : 1), b: (r.b + ease) * (i > 2 ? wide : 1) }));
  return tube(ctrl, { t1: tAtY(ctrl, hemY), period: 6 });
}

function pelvisGarment(d, ease) {
  const ctrl = torsoCtrl(d);
  const t0 = tAtY(ctrl, d.waistY + 1.5);
  return tube(ctrl, { t0, ease, capEnd: true, capLen: 0.4, period: 6 });
}

function skirtGeo(d, hemY, flare, ease = 0.5) {
  const ctrl = [
    { p: V(0, d.waistY + 1.5, 0), a: d.waistA + ease, b: d.waistB + ease, n: 2.2 },
    { p: V(0, d.hipY, -0.8), a: d.hipA + ease + 0.4, b: d.hipB + ease + 0.4, n: 2.2 },
    { p: V(0, lerp(d.hipY, hemY, 0.5), -0.6), a: lerp(d.hipA + ease, d.hipA * flare, 0.55), b: lerp(d.hipB + ease, d.hipB * flare, 0.55), n: 2.1 },
    { p: V(0, hemY, -0.4), a: d.hipA * flare + ease, b: d.hipB * flare + ease, n: 2 },
  ];
  return tube(ctrl, { period: 6, steps: 12 });
}

function addGarment(group, d, item, upperIndex) {
  const mat = fabricMaterial(item);
  const shape = shapeFor(item);
  const t = typeOf(item), c = catOf(item);
  const add = (geo, m = mat) => {
    const mesh = new THREE.Mesh(orient(geo), m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh); return mesh;
  };
  if (c === 'shoes' || shape === 'shoe' || shape === 'boot') {
    const sole = new THREE.MeshStandardMaterial({ color: /sneaker|trainer/.test(t) ? '#F3F1EC' : '#2A2522', roughness: 0.7 });
    const heel = /heel/.test(t) ? 1.2 : 0;
    for (const s of [1, -1]) {
      const f = footCtrl(d, s);
      add(tube(f, { ease: 0.75, capStart: true, capEnd: true, period: 6 }));
      const soleCtrl = f.map((r) => ({ ...r, p: V(r.p.x, 0.55 + heel * (r.p.z < 0 ? 1 : 0), r.p.z), a: r.a + 1.0, b: 0.6 }));
      add(tube(soleCtrl, { capStart: true, capEnd: true }), sole);
      if (shape === 'boot') {
        const leg = legCtrl(d, s);
        add(tube(leg, { t0: tAtY(leg, d.calfY + 6), ease: 0.9, capEnd: false, period: 6 }));
      }
    }
    return;
  }
  if (shape === 'pants' || shape === 'shorts') {
    const wide = /wide|flare|cargo|relaxed/.test(t) ? 1.28 : /jogger|slim|legging|skinny/.test(t) ? 1.0 : 1.1;
    const ease = /slim|legging|skinny/.test(t) ? 0.6 : 1.1;
    const hem = shape === 'shorts' ? lerp(d.crotchY, d.kneeY, 0.35) : d.ankleY + 2.4;
    add(pelvisGarment(d, 0.35));
    const tcw = torsoCtrl(d);
    const band = tube(tcw, { t0: tAtY(tcw, d.waistY + 1.6), t1: tAtY(tcw, d.waistY - 2.2), ease: 0.6, steps: 20 });
    const bm = mat.clone(); bm.color = new THREE.Color(mat.map ? 0xdedede : mat.color).multiplyScalar(mat.map ? 1 : 0.9);
    add(band, bm);
    for (const s of [1, -1]) add(legsGarment(d, s, hem, { ease, wide: shape === 'shorts' ? 1.12 : wide }));
    if (/jogger/.test(t)) for (const s of [1, -1]) {
      const leg = legCtrl(d, s);
      add(tube(leg, { t0: tAtY(leg, d.ankleY + 7), t1: tAtY(leg, d.ankleY + 2.4), ease: ease + 0.2 }));
    }
    return;
  }
  if (shape === 'skirt') {
    const long = /maxi|long|midi/.test(t);
    const pencil = /pencil/.test(t);
    const hem = long ? lerp(d.kneeY, d.ankleY, 0.55) : d.kneeY + 4;
    add(skirtGeo(d, hem, pencil ? 1.0 : long ? 1.35 : 1.22));
    return;
  }
  if (shape === 'dress') {
    if (/jumpsuit/.test(t)) {
      add(pelvisGarment(d, 1)); for (const s of [1, -1]) add(legsGarment(d, s, d.ankleY + 2.4, { ease: 1, wide: 1.15 }));
    } else {
      add(skirtGeo(d, lerp(d.kneeY, d.calfY, 0.25), /sheath|pencil|bodycon/.test(t) ? 1.04 : 1.12, 0.9));
    }
    add(torsoGarment(d, { ease: 0.7, hemY: d.waistY - 0.5 }));
    for (const s of [1, -1]) add(sleeve(d, s, /sleeveless|slip/.test(t) ? 0.08 : 0.3, 0.6));
    if (/belt/.test(t)) {
      const ctrl = [{ p: V(0, d.waistY + 1.6, 0), a: d.waistA + 1.1, b: d.waistB + 1.1 }, { p: V(0, d.waistY - 1.6, 0), a: d.waistA + 1.1, b: d.waistB + 1.1 }];
      add(tube(ctrl, { steps: 2 }), new THREE.MeshStandardMaterial({ color: new THREE.Color((item.tags.colors[0] || {}).hex || '#333').multiplyScalar(0.6), roughness: 0.5 }));
    }
    return;
  }
  if (shape === 'jacket' || shape === 'coat') {
    const coat = shape === 'coat';
    const long = coat && /long|trench|maxi/.test(t) || /parka/.test(t);
    const hemY = long ? lerp(d.kneeY, d.crotchY, coat && /long/.test(t) ? 0.1 : 0.5) : coat ? d.crotchY - 3 : /bomber/.test(t) ? d.hipY + 3 : d.hipY - 2;
    const ease = /puffer|quilted|parka/.test(t) ? 3.4 : coat ? 2.8 : 2.4;
    const open = !/puffer|bomber|parka|hoodie/.test(t);
    add(torsoGarment(d, { ease, hemY, gap: open ? jacketGap(d, coat ? 0.1 : 0.16) : 0, flare: coat ? 1.12 : 1.02, collar: /parka|puffer|bomber/.test(t) ? 2 : 0 }));
    for (const s of [1, -1]) add(sleeve(d, s, 0.985, ease * 0.75));
    if (open) addLapels(add, d, mat, ease, jacketGap(d, coat ? 0.1 : 0.16));
    if (/bomber/.test(t)) {
      const rib = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(item.tags.colors[0].hex).multiplyScalar(0.7), roughness: 0.95, bumpMap: fabricBumpTexture(), bumpScale: 1.5 });
      const tc = torsoCtrl(d);
      add(tube(tc, { t0: tAtY(tc, hemY + 3.5), t1: tAtY(tc, hemY), ease: ease - 0.4 }), rib);
    }
    return;
  }
  if (shape === 'hat') {
    const R = 9.6 * d.s;
    const headY = d.headTop - 11.8 * d.s;
    const dome = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.52);
    dome.scale(R * 0.86, R * 1.05, R * 1.02);
    const m = add(dome); m.position.set(0, headY + 2.2 * d.s, 0.2);
    if (!/beanie/.test(t)) {
      const brim = new THREE.CylinderGeometry(1, 1, 0.7, 40, 1, false, -Math.PI * 0.2, Math.PI * 1.4);
      brim.scale(R * 0.95, 1, R * 1.25);
      const b = add(brim); b.position.set(0, headY + 2.6 * d.s, 3.2 * d.s); b.rotation.set(-0.12, Math.PI * 0.5, 0, 'YXZ');
    } else {
      const cuff = new THREE.CylinderGeometry(R * 0.9, R * 0.88, 3.5 * d.s, 40, 1, true);
      const m2 = add(cuff); m2.position.set(0, headY + 2.6 * d.s, 0.2); m2.scale.set(1, 1, 1.12);
    }
    return;
  }
  if (shape === 'bag') {
    const arm = armCtrl(d, 1), w = arm[arm.length - 1].p;
    const box = new THREE.BoxGeometry(5, 22 * d.s, 28 * d.s, 2, 4, 4);
    const m = add(box); m.position.set(w.x + 4.5, w.y - 14 * d.s, w.z);
    return;
  }
  if (c === 'accessory') return;

  // Base layer tops. A second top sits a little looser over the first.
  const extra = upperIndex * 0.9;
  const long = shape === 'longsleeve';
  const crop = /crop/.test(t);
  const tucked = /shirt/.test(t) && !/t-?shirt|flannel/.test(t);
  const hemY = crop ? d.waistY + 3 : tucked ? d.hipY - 1 : lerp(d.waistY, d.crotchY, 0.72);
  const ease = (/hoodie|sweater|sweatshirt|knit/.test(t) ? 1.5 : /fitted/.test(t) ? 0.45 : 0.85) + extra;
  const turtle = /turtle/.test(t);
  const collared = /polo|shirt|blouse/.test(t) && !/t-?shirt|sweatshirt/.test(t);
  add(torsoGarment(d, { ease, hemY, collar: turtle ? 6.5 * d.s : 0 }));
  if (collared) addShirtCollar(add, d, mat, ease);
  for (const s of [1, -1]) add(sleeve(d, s, long ? (tucked ? 0.97 : 0.96) : /tank|camisole/.test(t) ? 0.06 : 0.36, ease * 0.8));
  if (/hoodie/.test(t)) {
    // Hood resting on the upper back, plus a rim around the neck.
    const s = d.s;
    const hood = new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2);
    const m = add(hood);
    m.scale.set(12 * s, 6 * s, 14 * s);
    m.rotation.x = -Math.PI / 2 + 0.3;
    m.position.set(0, d.shoulderY - 5 * s, -d.chestB * 0.55);
    const rim = [
      { p: V(0, d.shoulderY + 2.2, -0.9), a: d.neckR * 1.35 + ease, b: d.neckR * 1.25 + ease },
      { p: V(0, d.shoulderY + 4.6, -1.3), a: d.neckR * 1.45 + ease, b: d.neckR * 1.3 + ease },
    ];
    add(tube(rim, { steps: 3, capLen: 0.3 }));
    if (/zip/.test(t)) {
      const zip = new THREE.MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.4, metalness: 0.5 });
      const tc = torsoShellCtrl(d, hemY);
      add(tube(tc.map((r) => ({ ...r, a: r.a + ease + 0.15, b: r.b + ease + 0.15 })), { range: () => [Math.PI / 2 - 0.018, Math.PI / 2 + 0.018], seg: 2 }), zip);
    }
  }
}

function darker(mat, k = 0.86) {
  const m = mat.clone();
  m.color = mat.color.clone().multiplyScalar(k);
  return m;
}

// Notched lapels that fold back along the jacket opening, and a collar around the back of the neck.
function addLapels(add, d, mat, ease, gapFn) {
  const tc = torsoShellCtrl(d, d.waistY - 2).filter((r) => r.p.y > d.waistY - 3);
  const ctrl = tc.map((r) => ({ ...r, a: r.a + ease + 0.45, b: r.b + ease + 0.45 }));
  const top = d.shoulderY + 3;
  const width = (y) => 0.42 * Math.sin(Math.PI * clamp((y - d.waistY) / (top - d.waistY), 0, 1) ** 0.8) ** 0.9;
  const lm = darker(mat, 0.9);
  for (const side of [1, -1]) {
    add(tube(ctrl, { range: (y) => {
      const g = gapFn(y), w = width(y);
      return side > 0 ? [Math.PI / 2 - g - w, Math.PI / 2 - g] : [Math.PI / 2 + g, Math.PI / 2 + g + w];
    }, seg: 12, steps: 14 }), lm);
  }
  const collar = [
    { p: V(0, d.shoulderY + 2.6, -0.8), a: d.neckR * 1.3 + ease * 0.6, b: d.neckR * 1.2 + ease * 0.6 },
    { p: V(0, d.shoulderY + 6.2, -1.4), a: d.neckR * 1.25 + ease * 0.5, b: d.neckR * 1.12 + ease * 0.5 },
  ];
  add(tube(collar, { range: () => [Math.PI / 2 + 0.75, Math.PI / 2 + 2 * Math.PI - 0.75], steps: 3, seg: 30 }), lm);
}

// Shirt / polo collar: a stand plus a fold that falls over it with two points at the front.
function addShirtCollar(add, d, mat, ease) {
  const nr = d.neckR, sy = d.shoulderY;
  const stand = [
    { p: V(0, sy + 2.4, -0.6), a: nr * 1.22 + ease * 0.4, b: nr * 1.12 + ease * 0.4 },
    { p: V(0, sy + 5.4, -0.5), a: nr * 1.12 + 0.35, b: nr * 1.04 + 0.35 },
  ];
  add(tube(stand, { range: () => [Math.PI / 2 + 0.03, Math.PI / 2 + 2 * Math.PI - 0.03], steps: 3, seg: 36 }));
  const fall = [
    { p: V(0, sy + 5.8, -0.5), a: nr * 1.2 + 0.4, b: nr * 1.1 + 0.4 },
    { p: V(0, sy + 3.2, -0.3), a: nr * 1.48 + ease * 0.5, b: nr * 1.38 + ease * 0.5 },
    { p: V(0, sy + 1.2, 0.3), a: nr * 1.7 + ease * 0.5, b: nr * 1.6 + ease * 0.5 },
  ];
  // The fold reaches lower at the front: points are cut by a narrowing gap.
  add(tube(fall, { range: (y) => {
    const g = y < sy + 2.4 ? 0.5 : 0.04;
    return [Math.PI / 2 + g, Math.PI / 2 + 2 * Math.PI - g];
  }, steps: 4, seg: 40 }), darker(mat, 0.97));
}

// ---------- body ----------

function mannequinMaterial(tone) {
  const tones = { ivory: '#ECE5DC', blush: '#E8CFC2', graphite: '#5A5A60' };
  return new THREE.MeshPhysicalMaterial({
    color: tones[tone] || tones.ivory, roughness: 0.42, metalness: 0,
    clearcoat: 0.45, clearcoatRoughness: 0.32,
  });
}

function buildBody(d, mat) {
  const g = new THREE.Group();
  const add = (geo) => { const m = new THREE.Mesh(orient(geo), mat); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  add(tube(torsoCtrl(d), { capStart: false, capEnd: true, capLen: 0.4, steps: 12, seg: 48 }));
  // Neck
  const neck = [
    { p: V(0, d.shoulderY - 2, -0.8), a: d.neckR * 1.25, b: d.neckR * 1.15 },
    { p: V(0, d.shoulderY + 4, -0.6), a: d.neckR * 1.02, b: d.neckR },
    { p: V(0, d.chinY + 3.5 * d.s, 0.3), a: d.neckR * 0.95, b: d.neckR * 0.98 },
  ];
  add(tube(neck, { capEnd: true }));
  // Head: smooth abstract egg, slightly forward.
  // Head: smooth egg (rounder crown, tapered chin), tilted slightly forward.
  const s = d.s;
  const prof = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 32, ang = t * Math.PI;
    const r = Math.sin(ang) ** 0.9 * (1 - 0.13 * Math.cos(ang));
    prof.push(new THREE.Vector2(Math.max(0.0001, r * 7.8 * s), -Math.cos(ang) * 11.8 * s));
  }
  const egg = new THREE.LatheGeometry(prof.reverse(), 56);
  egg.scale(1, 1, 1.2);
  const hm = add(egg);
  hm.position.set(0, d.headTop - 11.8 * s, 1.2 * s);
  hm.rotation.x = 0.14;
  // Shoulders, arms, hands, legs, feet.
  for (const side of [1, -1]) {
    const arm = armCtrl(d, side);
    const ball = new THREE.SphereGeometry(arm[0].a * 0.98, 32, 20);
    const bm = add(ball); bm.position.copy(arm[0].p);
    add(tube(arm, { capEnd: true, steps: 10 }));
    add(tube(handCtrl(d, side), { capStart: true, capEnd: true, steps: 8 }));
    add(tube(thumbCtrl(d, side), { capStart: true, capEnd: true, steps: 6, seg: 20 }));
    add(tube(legCtrl(d, side), { capStart: true, capEnd: true, steps: 12 }));
    add(tube(footCtrl(d, side), { capStart: true, capEnd: true, steps: 8 }));
  }
  return g;
}

// ---------- scene ----------

export function createMannequinScene(container, { body = {}, variant = {}, items = [], tone = 'ivory', autoRotate = false, interactive = true, angle = 0 } = {}) {
  const w = container.clientWidth || 300, h = container.clientHeight || 450;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.touchAction = 'none';

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.75;

  const key = new THREE.DirectionalLight('#fff6ec', 1.9);
  key.position.set(-90, 260, 160);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -70, right: 70, top: 210, bottom: -10, near: 50, far: 600 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.6; key.shadow.radius = 6;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#dfe6ff', 1.1);
  rim.position.set(140, 160, -180);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight('#ffffff', '#d9cfc6', 0.5));

  // Display plinth + contact shadow.
  const base = new THREE.Mesh(new THREE.CylinderGeometry(34, 35, 2.4, 72), new THREE.MeshPhysicalMaterial({ color: '#F4EFEA', roughness: 0.5, clearcoat: 0.3 }));
  base.position.y = -1.2; base.receiveShadow = true; scene.add(base);
  const shadowFloor = new THREE.Mesh(new THREE.CircleGeometry(160, 48), new THREE.ShadowMaterial({ opacity: 0.12 }));
  shadowFloor.rotation.x = -Math.PI / 2; shadowFloor.position.y = -2.41; shadowFloor.receiveShadow = true; scene.add(shadowFloor);

  const root = new THREE.Group();
  scene.add(root);
  let d = bodyDims(body, variant);
  let bodyGroup = null, outfitGroup = null;
  const bodyMat = mannequinMaterial(tone);

  const camera = new THREE.PerspectiveCamera(26, w / h, 10, 2000);
  const target = V(0, 0, 0);
  function frameCamera() {
    target.set(0, d.H * 0.5, 0);
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const needH = d.H * 1.12, needW = 80;
    const dist = Math.max(needH / 2 / Math.tan(fov / 2), needW / 2 / Math.tan(fov / 2) / camera.aspect);
    const a = THREE.MathUtils.degToRad(angle);
    camera.position.set(Math.sin(a) * dist, d.H * 0.56, Math.cos(a) * dist);
    camera.lookAt(target);
    if (controls) { controls.target.copy(target); controls.minDistance = dist * 0.45; controls.maxDistance = dist * 1.4; controls.update(); }
  }

  let controls = null;
  if (interactive) {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minPolarAngle = Math.PI * 0.3;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 1.2;
    controls.addEventListener('change', () => (dirty = true));
    controls.addEventListener('start', () => (controls.autoRotate = false));
  }

  function disposeGroup(g) {
    if (!g) return;
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material !== bodyMat) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
    root.remove(g);
  }

  function setBody(b, v) {
    d = bodyDims(b, v);
    disposeGroup(bodyGroup);
    bodyGroup = buildBody(d, bodyMat);
    root.add(bodyGroup);
    frameCamera();
    setOutfit(currentItems);
  }

  let currentItems = items;
  function setOutfit(list) {
    currentItems = list || [];
    disposeGroup(outfitGroup);
    outfitGroup = new THREE.Group();
    const sorted = [...currentItems].sort((a, b) => (LAYER[catOf(a)] ?? 3) - (LAYER[catOf(b)] ?? 3));
    let uppers = 0;
    for (const it of sorted) {
      const isUpper = catOf(it) === 'upper';
      addGarment(outfitGroup, d, it, isUpper ? uppers : 0);
      if (isUpper) uppers++;
    }
    root.add(outfitGroup);
    dirty = true;
  }

  let dirty = true, raf = 0, alive = true;
  function loop() {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    if (controls) controls.update();
    if (dirty || (controls && controls.autoRotate)) { renderer.render(scene, camera); dirty = false; }
  }

  const ro = new ResizeObserver(() => {
    const W = container.clientWidth, H = container.clientHeight;
    if (!W || !H) return;
    renderer.setSize(W, H); camera.aspect = W / H; camera.updateProjectionMatrix(); frameCamera(); dirty = true;
  });
  ro.observe(container);

  setBody(body, variant);
  loop();

  return {
    setOutfit,
    setBody,
    setAngle(deg) { angle = deg; frameCamera(); dirty = true; },
    setTone(t) { bodyMat.color.set({ ivory: '#ECE5DC', blush: '#E8CFC2', graphite: '#5A5A60' }[t] || '#ECE5DC'); dirty = true; },
    render() { renderer.render(scene, camera); },
    toDataURL(type = 'image/png') { renderer.render(scene, camera); return renderer.domElement.toDataURL(type); },
    dispose() {
      alive = false; cancelAnimationFrame(raf); ro.disconnect();
      disposeGroup(bodyGroup); disposeGroup(outfitGroup);
      if (controls) controls.dispose();
      env.dispose(); pmrem.dispose(); renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
