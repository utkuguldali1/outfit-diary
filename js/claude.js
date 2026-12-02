// Claude API access straight from the browser. The key never leaves this device
// except in requests to api.anthropic.com.
import Anthropic from 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.8.0/+esm';
import { settings } from './db.js';
import { blobToBase64 } from './image.js';
import { isMock, mockTags, mockStyle } from './mock.js';

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (best)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (cheaper)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (cheapest)' },
];
export const DEFAULT_MODEL = 'claude-opus-5-5';

export const CATEGORIES = ['upper', 'lower', 'outerwear', 'shoes', 'onepiece', 'accessory'];
export const PATTERNS = ['solid', 'striped', 'checked', 'floral', 'dotted', 'graphic', 'print', 'denim', 'knit', 'other'];
export const SEASONS = ['spring', 'summer', 'fall', 'winter'];
export const STYLES = ['casual', 'smart casual', 'formal', 'sporty', 'streetwear', 'minimal', 'classic', 'bohemian', 'edgy', 'cozy'];

export class MissingKeyError extends Error {
  constructor() { super('Add your Claude API key in Settings first.'); }
}

async function client() {
  if (isMock()) throw new Error('Mock mode: this call has no mock.');
  const apiKey = await settings.get('apiKey');
  if (!apiKey) throw new MissingKeyError();
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 3 });
}

async function model() {
  return (await settings.get('model')) || DEFAULT_MODEL;
}

function fallbackParams(m) {
  // Server-side fallback on refusals for the models that support it.
  if (m === 'claude-opus-5-5' || m === 'claude-sonnet-5-5') {
    return { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
  }
  return {};
}

// One JSON call: send content (or a whole conversation in `messages`), get back
// an object matching `schema`.
export async function askJSON({ system, content, messages, schema, maxTokens = 4000, effort = 'low' }) {
  const c = await client();
  const m = await model();
  const res = await c.beta.messages.create({
    model: m,
    max_tokens: maxTokens,
    system,
    messages: messages || [{ role: 'user', content }],
    output_config: { effort, format: { type: 'json_schema', schema } },
    ...fallbackParams(m),
  });
  if (res.stop_reason === 'refusal') throw new Error('Claude declined this request.');
  if (res.stop_reason === 'max_tokens') throw new Error('Claude ran out of room to answer. Try again.');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return JSON.parse(text);
}

export function friendlyError(err) {
  if (err instanceof MissingKeyError) return err.message;
  if (err instanceof Anthropic.AuthenticationError) return 'Your API key was rejected. Check it in Settings.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'This API key has no access to that model. Try another model in Settings.';
  if (err instanceof Anthropic.RateLimitError) return 'Too many requests right now. Wait a minute and retry.';
  if (err instanceof Anthropic.BadRequestError) return 'Claude rejected the request: ' + (err.message || 'bad request');
  if (err instanceof Anthropic.APIConnectionError) return 'No connection to Claude. Check your internet.';
  if (err instanceof Anthropic.APIError) return 'Claude error: ' + (err.message || err.status);
  return err && err.message ? err.message : String(err);
}

export async function testKey() {
  if (isMock()) return;
  const c = await client();
  const m = await model();
  await c.messages.create({ model: m, max_tokens: 16, messages: [{ role: 'user', content: 'Reply with OK.' }] });
}

// ---------- Stage 1: clothing tagging ----------

const TAG_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'category', 'type', 'colors', 'pattern', 'seasons', 'styles', 'warmth', 'confidence'],
  properties: {
    name: { type: 'string', description: 'Short friendly name, 2-4 words, e.g. "Rust ribbed sweater"' },
    category: { type: 'string', enum: CATEGORIES },
    type: { type: 'string', description: 'Garment type in 1-2 lowercase words, e.g. t-shirt, shirt, sweater, hoodie, jeans, chinos, shorts, skirt, dress, jacket, coat, blazer, sneakers, boots, loafers, bag, hat' },
    colors: {
      type: 'array',
      description: 'Main colors, dominant first, 1 to 3 entries',
      items: {
        type: 'object', additionalProperties: false, required: ['name', 'hex'],
        properties: { name: { type: 'string' }, hex: { type: 'string', description: '#RRGGBB as it looks in daylight' } },
      },
    },
    pattern: { type: 'string', enum: PATTERNS },
    seasons: { type: 'array', items: { type: 'string', enum: SEASONS } },
    styles: { type: 'array', description: '1 to 3 entries', items: { type: 'string', enum: STYLES } },
    warmth: { type: 'integer', description: '1 = very light, 5 = very warm' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'], description: 'How sure you are about the tags overall' },
  },
};

const TAG_SYSTEM = `You tag clothing photos for a personal wardrobe app.
Each photo shows one main clothing item, often on a bed, hanger or floor. Tag only that main item and ignore background objects.
Categories: upper = tops worn as a base or mid layer (t-shirts, shirts, sweaters, hoodies); outerwear = jackets, coats, blazers worn over other tops; lower = trousers, jeans, shorts, skirts; onepiece = dresses, jumpsuits; shoes; accessory = bags, hats, belts, scarves.
Colors: give the real fabric color corrected for indoor lighting, as hex.
If you are unsure, still give your best guess and set confidence to low.`;

export async function tagItem(photoBlob) {
  if (isMock()) return normalizeTags(await mockTags());
  const data = await blobToBase64(photoBlob);
  const out = await askJSON({
    system: TAG_SYSTEM,
    schema: TAG_SCHEMA,
    content: [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
      { type: 'text', text: 'Tag this clothing item.' },
    ],
  });
  return normalizeTags(out);
}

export function normalizeTags(t) {
  const hex = (h) => (/^#[0-9a-f]{6}$/i.test(h || '') ? h.toUpperCase() : '#999999');
  return {
    name: (t.name || 'Item').slice(0, 40),
    category: CATEGORIES.includes(t.category) ? t.category : 'upper',
    type: (t.type || '').toLowerCase().slice(0, 30),
    colors: (t.colors || []).slice(0, 3).map((c) => ({ name: c.name || '', hex: hex(c.hex) })),
    pattern: PATTERNS.includes(t.pattern) ? t.pattern : 'solid',
    seasons: (t.seasons || []).filter((s) => SEASONS.includes(s)),
    styles: (t.styles || []).filter((s) => STYLES.includes(s)).slice(0, 3),
    warmth: Math.min(5, Math.max(1, Math.round(Number(t.warmth) || 3))),
    confidence: t.confidence || 'medium',
  };
}

// ---------- Stage 2: style profile ----------
// Only inspiration screenshots and quiz answers are sent. Body measurements and
// the body photo are never part of this request.

const STYLE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'keywords', 'styleMix', 'palette', 'fits', 'signaturePieces', 'avoid', 'formality', 'boldness', 'tips'],
  properties: {
    summary: { type: 'string', description: '2 to 3 short sentences in second person ("You..."), concrete and warm' },
    keywords: { type: 'array', description: '3 to 6 short style words', items: { type: 'string' } },
    styleMix: {
      type: 'array', description: '2 to 4 entries whose percents add up to 100, biggest first',
      items: { type: 'object', additionalProperties: false, required: ['style', 'percent'], properties: { style: { type: 'string', enum: STYLES }, percent: { type: 'integer' } } },
    },
    palette: {
      type: 'array', description: '4 to 8 colors that define their look, most important first',
      items: { type: 'object', additionalProperties: false, required: ['name', 'hex'], properties: { name: { type: 'string' }, hex: { type: 'string', description: '#RRGGBB' } } },
    },
    fits: { type: 'array', description: '1 to 3 short notes on preferred fits and silhouettes', items: { type: 'string' } },
    signaturePieces: { type: 'array', description: '3 to 6 garment types that recur, e.g. "wide-leg trousers"', items: { type: 'string' } },
    avoid: { type: 'array', description: '0 to 4 things that clearly do not fit their taste', items: { type: 'string' } },
    formality: { type: 'integer', description: '1 = very casual, 5 = very formal' },
    boldness: { type: 'integer', description: '1 = safe basics, 5 = statement looks' },
    tips: { type: 'array', description: '2 to 3 short practical styling tips for daily outfits', items: { type: 'string' } },
  },
};

const STYLE_SYSTEM = `You are a personal stylist building a short style profile for a wardrobe app.
You get screenshots the user saved from Pinterest and their answers to a 5-question quiz.
Screenshots may include app UI, captions or several looks at once: focus on the clothing, colors, fits and overall mood that repeat across them.
Weigh the images and the quiz together; when they disagree, trust the images for taste and the quiz for daily practicality.
Never comment on anyone's body, face or attractiveness. Keep every text field short and specific.`;

export async function buildStyleProfile({ images, quiz }) {
  if (isMock()) return normalizeStyle(await mockStyle());
  const content = [];
  for (const blob of images) {
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await blobToBase64(blob) } });
  }
  const answers = quiz.map((x) => `- ${x.q} ${x.a}`).join('\n');
  content.push({ type: 'text', text: `These are ${images.length} inspiration screenshots I saved.\nMy quiz answers:\n${answers}\n\nBuild my style profile.` });
  const out = await askJSON({ system: STYLE_SYSTEM, schema: STYLE_SCHEMA, content, maxTokens: 3000, effort: 'medium' });
  return normalizeStyle(out);
}

export function normalizeStyle(s) {
  const hex = (h) => (/^#[0-9a-f]{6}$/i.test(h || '') ? h.toUpperCase() : '#999999');
  const strs = (a, n) => (Array.isArray(a) ? a : []).map((x) => String(x).trim()).filter(Boolean).slice(0, n);
  const lvl = (n) => Math.min(5, Math.max(1, Math.round(Number(n) || 3)));
  let mix = (s.styleMix || []).filter((m) => STYLES.includes(m.style)).slice(0, 4);
  const total = mix.reduce((a, m) => a + Math.max(0, m.percent || 0), 0) || 1;
  mix = mix.map((m) => ({ style: m.style, percent: Math.round((Math.max(0, m.percent || 0) / total) * 100) }));
  return {
    summary: String(s.summary || '').trim(),
    keywords: strs(s.keywords, 6),
    styleMix: mix,
    palette: (s.palette || []).slice(0, 8).map((c) => ({ name: String(c.name || ''), hex: hex(c.hex) })),
    fits: strs(s.fits, 3),
    signaturePieces: strs(s.signaturePieces, 6),
    avoid: strs(s.avoid, 4),
    formality: lvl(s.formality),
    boldness: lvl(s.boldness),
    tips: strs(s.tips, 3),
  };
}
