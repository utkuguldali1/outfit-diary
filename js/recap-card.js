// Draws the monthly recap as a shareable image card (1080 x 1350) on a canvas.
import { garmentSVG } from './garments.js';
import { monthLabel } from './recap.js';

const W = 1080, H = 1350;
const C = { bg: '#EFEBF7', surface: '#FFFFFF', ink: '#26213A', muted: '#5E5775', faint: '#8A84A0', chip: '#DCD5EE', accent: '#B4432A', soft: '#F4D6CC', ok: '#2F7A4F' };
const FONT = "'DM Sans', system-ui, sans-serif";

async function bitmap(blob) {
  try { return await createImageBitmap(blob); } catch { return null; }
}
async function svgImage(svg) {
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
  try { await img.decode(); return img; } catch { return null; }
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(ctx, x, y, w, h, fill = C.surface, r = 36) { rr(ctx, x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); }

// Draw an image cropped to cover the box.
function cover(ctx, img, x, y, w, h, r = 20) {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s, sh = h / s;
  const sx = (img.width - sw) / 2, sy = Math.max(0, (img.height - sh) * 0.3);
  ctx.save(); rr(ctx, x, y, w, h, r); ctx.clip();
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}
function contain(ctx, img, x, y, w, h) {
  const s = Math.min(w / img.width, h / img.height);
  ctx.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s);
}
function text(ctx, str, x, y, { size = 32, weight = 500, color = C.ink, align = 'left', max = 0 } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  let s = String(str);
  if (max) while (s.length > 1 && ctx.measureText(s).width > max) s = s.slice(0, -2) + '…';
  ctx.fillText(s, x, y);
}
function wrapLines(ctx, str, max, size, weight = 400) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  const words = String(str).split(/\s+/);
  const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

export async function drawRecapCard(r, note = null) {
  try { await document.fonts.load(`700 40px 'DM Sans'`); await document.fonts.ready; } catch { /* offline: system font */ }
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const P = 48;

  // ---- Header ----
  text(ctx, 'OUTFIT DIARY · MONTHLY RECAP', P, 86, { size: 24, weight: 700, color: C.accent });
  text(ctx, monthLabel(r.key), P, 160, { size: 72, weight: 700 });
  if (note && note.headline) text(ctx, note.headline, P, 210, { size: 34, weight: 500, color: C.muted, max: W - 2 * P });

  // ---- Collage ----
  let y = 244;
  const shots = r.collage.slice(-10);
  const colN = shots.length <= 4 ? Math.max(shots.length, 1) : 5;
  const rows = shots.length <= 4 ? 1 : 2;
  const gap = 12;
  const cw = (W - 2 * P - gap * (colN - 1)) / colN;
  const ch = rows === 1 ? 392 : 190;
  if (shots.length) {
    const imgs = await Promise.all(shots.map((s) => bitmap(s.photo.thumb || s.photo.image)));
    imgs.forEach((img, i) => {
      const x = P + (i % colN) * (cw + gap), yy = y + Math.floor(i / colN) * (ch + gap);
      if (img) cover(ctx, img, x, yy, cw, ch, 22); else panel(ctx, x, yy, cw, ch, C.chip, 22);
      const d = new Date(shots[i].date + 'T12:00:00').getDate();
      panel(ctx, x + 10, yy + 10, 50, 34, 'rgba(255,255,255,.88)', 17);
      text(ctx, d, x + 35, yy + 35, { size: 20, weight: 700, align: 'center' });
    });
    y += rows * ch + (rows - 1) * gap + 20;
  } else {
    panel(ctx, P, y, W - 2 * P, 160, C.surface);
    text(ctx, 'No mirror photos this month', W / 2, y + 92, { size: 30, color: C.faint, align: 'center' });
    y += 184;
  }

  // ---- Stat tiles ----
  const tiles = [
    [String(r.counts.days), 'outfits logged'],
    [String(r.counts.up), 'loved 👍'],
    [String(r.neverWorn), 'never worn'],
  ];
  const tw = (W - 2 * P - 2 * 16) / 3;
  tiles.forEach(([big, small], i) => {
    const x = P + i * (tw + 16);
    panel(ctx, x, y, tw, 112, C.surface, 30);
    text(ctx, big, x + 28, y + 62, { size: 50, weight: 700, color: i === 1 ? C.accent : C.ink });
    text(ctx, small, x + 28, y + 96, { size: 23, color: C.muted });
  });
  y += 128;

  // ---- Most worn + style mix ----
  const half = (W - 2 * P - 16) / 2;
  const boxH = 260;
  panel(ctx, P, y, half, boxH);
  text(ctx, 'MOST WORN UPPER PIECE', P + 28, y + 48, { size: 22, weight: 700, color: C.faint });
  const fav = r.topUpper[0];
  if (fav) {
    const img = fav.item.thumb ? await bitmap(fav.item.thumb) : await svgImage(garmentSVG(fav.item, { size: 300 }));
    panel(ctx, P + 28, y + 68, 130, 130, C.bg, 24);
    if (img) cover(ctx, img, P + 28, y + 68, 130, 130, 24);
    const lines = wrapLines(ctx, fav.item.tags.name, half - 210, 30, 700).slice(0, 2);
    lines.forEach((l, i) => text(ctx, l, P + 178, y + 104 + i * 36, { size: 30, weight: 700 }));
    text(ctx, `${fav.count}× this month`, P + 178, y + 114 + lines.length * 36, { size: 24, color: C.accent, weight: 700 });
    const more = r.topUpper.slice(1, 3).map((x) => `${x.item.tags.name} ${x.count}×`).join(' · ');
    if (more) text(ctx, more, P + 28, y + 234, { size: 22, color: C.muted, max: half - 56 });
  } else text(ctx, 'Nothing logged yet', P + 28, y + 120, { size: 28, color: C.faint });

  const sx = P + half + 16;
  panel(ctx, sx, y, half, boxH);
  text(ctx, 'STYLE MIX', sx + 28, y + 48, { size: 22, weight: 700, color: C.faint });
  const styles = r.styles.slice(0, 3);
  styles.forEach((s, i) => {
    const yy = y + 92 + i * 46;
    text(ctx, cap(s.style), sx + 28, yy, { size: 24, weight: 500, max: 170 });
    const bx = sx + 210, bw = half - 210 - 90;
    panel(ctx, bx, yy - 16, bw, 14, C.chip, 7);
    panel(ctx, bx, yy - 16, Math.max(14, (bw * s.percent) / 100), 14, i === 0 ? C.accent : C.ink, 7);
    text(ctx, s.percent + '%', sx + half - 28, yy, { size: 24, weight: 700, align: 'right' });
  });
  if (!styles.length) text(ctx, 'No data yet', sx + 28, y + 120, { size: 28, color: C.faint });
  if (r.colors.length) {
    r.colors.slice(0, 6).forEach((col, i) => {
      ctx.beginPath(); ctx.arc(sx + 44 + i * 44, y + boxH - 34, 16, 0, Math.PI * 2);
      ctx.fillStyle = col.hex; ctx.fill(); ctx.strokeStyle = 'rgba(38,33,58,.15)'; ctx.lineWidth = 2; ctx.stroke();
    });
  }
  y += boxH + 16;

  // ---- Missing piece ----
  const mp = r.missing.top;
  const mh = H - y - 112;
  panel(ctx, P, y, W - 2 * P, mh, C.soft);
  if (mp) {
    const g = await svgImage(garmentSVG(mp.item, { size: 300 }));
    const gs = Math.min(mh - 36, 150);
    panel(ctx, P + 24, y + (mh - gs) / 2, gs, gs, 'rgba(255,255,255,.7)', 24);
    if (g) contain(ctx, g, P + 36, y + (mh - gs) / 2 + 12, gs - 24, gs - 24);
    const tx = P + 24 + gs + 28, tm = W - P - tx - 24;
    const top = y + (mh - 150) / 2;
    text(ctx, 'THE ONE MISSING PIECE', tx, top + 22, { size: 22, weight: 700, color: C.accent });
    text(ctx, mp.item.tags.name, tx, top + 70, { size: 40, weight: 700, max: tm });
    text(ctx, `+${mp.gain} new outfits`, tx, top + 112, { size: 32, weight: 700, color: C.accent });
    text(ctx, `${mp.before} → ${mp.after} combos you can wear`, tx, top + 146, { size: 24, color: C.muted, max: tm });
  } else {
    text(ctx, 'THE ONE MISSING PIECE', P + 28, y + 48, { size: 22, weight: 700, color: C.accent });
    text(ctx, 'Your closet is well covered.', P + 28, y + 100, { size: 32, weight: 700 });
  }

  // ---- Footer ----
  const foot = wrapLines(ctx, note && note.note ? note.note : 'Made with Outfit Diary', W - 2 * P, 22).slice(0, 2);
  foot.forEach((l, i) => text(ctx, l, P, H - 66 + i * 30 + (foot.length === 1 ? 15 : 0), { size: 22, color: C.muted, max: W - 2 * P }));

  return c;
}

export function canvasToBlob(c) {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not make the image'))), 'image/png'));
}

// Share sheet on phones, download everywhere else.
export async function shareOrSave(blob, name) {
  const file = new File([blob], name, { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'My monthly outfit recap' });
      return 'shared';
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return 'cancelled';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'saved';
}
