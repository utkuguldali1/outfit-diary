// On-device style profile: quiz answers -> style mix and levels; inspiration
// screenshots -> color palette. Text comes from templates.
import { dominantColors, hexDist, isNeutral } from './color.js';

const VIBE = {
  'Relaxed and comfy': { mix: { casual: 50, cozy: 30, minimal: 20 }, words: ['relaxed', 'comfy'], pieces: ['soft knits', 'straight jeans', 'sneakers'], formality: 2 },
  'Clean and minimal': { mix: { minimal: 50, classic: 30, casual: 20 }, words: ['clean', 'minimal'], pieces: ['plain tees', 'tailored trousers', 'white sneakers'], formality: 3 },
  'Polished and sharp': { mix: { 'smart casual': 45, classic: 35, formal: 20 }, words: ['polished', 'sharp'], pieces: ['shirts', 'blazers', 'loafers'], formality: 4 },
  'Bold and expressive': { mix: { streetwear: 40, edgy: 30, casual: 30 }, words: ['bold', 'expressive'], pieces: ['statement jackets', 'graphic pieces', 'boots'], formality: 2 },
  'Sporty and practical': { mix: { sporty: 50, casual: 35, streetwear: 15 }, words: ['sporty', 'practical'], pieces: ['hoodies', 'joggers', 'sneakers'], formality: 1 },
};
const COLORS = {
  'Neutrals (black, white, grey, beige)': { words: ['neutral'], palette: [['black', '#1E1E22'], ['white', '#F4F3EF'], ['grey', '#8E9094'], ['beige', '#CDB892']] },
  'Earth tones (olive, rust, brown)': { words: ['earthy'], palette: [['olive', '#5B6236'], ['rust', '#B5532F'], ['brown', '#6B4A33'], ['cream', '#F1EADF']] },
  'Soft pastels': { words: ['soft'], palette: [['lilac', '#B9A5D6'], ['blush', '#EBC3BF'], ['sage', '#A3B596'], ['light blue', '#A9C4E2']] },
  'Bright and saturated': { words: ['colorful'], palette: [['red', '#C0392B'], ['blue', '#3D64B0'], ['yellow', '#EBD04A'], ['green', '#3F8A4E']] },
  'Dark and moody': { words: ['moody'], palette: [['black', '#1E1E22'], ['charcoal', '#3A3A40'], ['burgundy', '#6E2233'], ['forest green', '#2F4A35']] },
};
const FIT = {
  'Fitted and tailored': 'Fitted, tailored pieces that follow your shape',
  'Regular, true to size': 'Regular fits that feel easy and true to size',
  'Relaxed and oversized': 'Relaxed, roomy fits with an easy drape',
  'A mix: one loose, one fitted': 'One loose piece balanced with one fitted piece',
};
const SETTING = {
  'Office, business dress': { add: { formal: 15, classic: 10 }, f: 1 },
  'Office, casual dress': { add: { 'smart casual': 15 }, f: 0.5 },
  'Campus or school': { add: { casual: 10, streetwear: 5 }, f: -0.5 },
  'Working from home': { add: { cozy: 15 }, f: -1 },
  'On my feet, active work': { add: { sporty: 15 }, f: -1 },
};
const RISK = { 'I stick to what works': 1, 'Small twists on basics': 2, 'I like trying new things': 3, 'I love statement pieces': 5 };

// images: inspiration blobs. quiz: [{q, a}] in QUIZ order (vibe, colors, fit, setting, risk).
export async function buildLocalStyle({ images, quiz }) {
  const a = Object.fromEntries(quiz.map((x, i) => [['vibe', 'colors', 'fit', 'setting', 'risk'][i], x.a]));
  const vibe = VIBE[a.vibe] || VIBE['Clean and minimal'];
  const col = COLORS[a.colors] || COLORS['Neutrals (black, white, grey, beige)'];
  const set = SETTING[a.setting] || { add: {}, f: 0 };
  const boldness = RISK[a.risk] || 2;

  const mix = { ...vibe.mix };
  for (const [k, v] of Object.entries(set.add)) mix[k] = (mix[k] || 0) + v;
  const styleMix = Object.entries(mix).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([style, percent]) => ({ style, percent }));

  // Palette: colors that repeat across the screenshots, then the quiz palette.
  const found = [];
  for (const img of images.slice(0, 20)) {
    try {
      for (const c of await dominantColors(img, { max: 3 })) {
        const m = found.find((f) => hexDist(f.hex, c.hex) < 15);
        if (m) m.score += c.share; else found.push({ ...c, score: c.share });
      }
    } catch { /* unreadable image */ }
  }
  const palette = [];
  const push = (name, hex) => { if (palette.length < 8 && !palette.some((p) => hexDist(p.hex, hex) < 15)) palette.push({ name, hex }); };
  found.sort((x, y) => y.score - x.score).filter((c) => c.score >= 0.6 || images.length < 4).slice(0, 5).forEach((c) => push(c.name, c.hex));
  col.palette.forEach(([n, h]) => push(n, h));

  const accent = palette.find((p) => !isNeutral(p.hex));
  const words = [...vibe.words, ...col.words, boldness >= 4 ? 'statement' : boldness <= 1 ? 'timeless' : null].filter(Boolean);
  return {
    summary: `You like ${vibe.words.join(', ')} outfits in ${col.words[0]} colors. ${FIT[a.fit] || 'Easy fits'} suit your days best.`
      + (accent ? ` ${accent.name[0].toUpperCase() + accent.name.slice(1)} is your go-to accent.` : ''),
    keywords: words.slice(0, 6),
    styleMix,
    palette,
    fits: [FIT[a.fit]].filter(Boolean),
    signaturePieces: vibe.pieces,
    avoid: boldness <= 1 ? ['Loud prints', 'Clashing colors'] : boldness >= 4 ? ['Plain head-to-toe basics'] : [],
    formality: Math.max(1, Math.min(5, Math.round(vibe.formality + set.f))),
    boldness,
    tips: [
      accent ? `Add one ${accent.name} piece to neutral looks.` : 'Pair one textured piece with smooth basics.',
      boldness >= 3 ? 'Let one statement piece lead and keep the rest simple.' : 'Repeat one color between top and shoes for an easy, put-together look.',
    ],
  };
}
