// Stage 4: Claude looks at the mirror selfie and matches visible pieces to wardrobe items.
// Only this photo and the item tags (text) are sent. The body profile photo and
// measurements are never part of this request.
import { askJSON } from './claude.js';
import { blobToBase64, resize } from './image.js';
import { isMock, mockMatch } from './mock.js';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['framing', 'matches', 'unmatched', 'message'],
  properties: {
    framing: {
      type: 'object', additionalProperties: false, required: ['fullBody', 'cutOff', 'lighting'],
      properties: {
        fullBody: { type: 'boolean', description: 'true if the whole body from head to feet is inside the photo' },
        cutOff: { type: 'array', description: 'Body parts cut off by the photo edge. Empty if none.', items: { type: 'string', enum: ['head', 'feet', 'left side', 'right side'] } },
        lighting: { type: 'string', enum: ['good', 'dim', 'dark', 'harsh', 'backlit'] },
      },
    },
    matches: {
      type: 'array', description: 'One entry per visible garment that matches a wardrobe ref',
      items: {
        type: 'object', additionalProperties: false, required: ['ref', 'confidence', 'seen'],
        properties: {
          ref: { type: 'string', description: 'Wardrobe ref like "i4"' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          seen: { type: 'string', description: 'What you see, 2-5 words, e.g. "grey crew-neck tee"' },
        },
      },
    },
    unmatched: {
      type: 'array', description: 'Visible garments that match no wardrobe item',
      items: {
        type: 'object', additionalProperties: false, required: ['description', 'category'],
        properties: { description: { type: 'string' }, category: { type: 'string', enum: ['upper', 'lower', 'outerwear', 'shoes', 'onepiece', 'accessory'] } },
      },
    },
    message: { type: 'string', description: 'One short friendly sentence for the user. Never about their body.' },
  },
};

const SYSTEM = `You match clothes in a mirror selfie to items in the user's wardrobe list.
- Look only at garments the person is wearing. Ignore clothes lying around, the phone and the room.
- Each visible garment maps to at most one wardrobe ref, and each ref is used at most once. Use only refs from the list.
- Judge by garment type, color, pattern and details. Mirror photos flip left and right and indoor light shifts colors, so allow for that.
- The planned outfit is only a hint: confirm a planned piece only if you can actually see it.
- If a garment is visible but no item fits, list it under unmatched. If a piece is hidden (e.g. shoes out of frame), leave it out.
- Report framing honestly: is the full body from head to feet in the photo, and which parts are cut off.
- Never comment on the person's body, face or looks.`;

// items: confirmed wardrobe items. plannedIds: today's planned outfit (hint).
export async function matchPhoto(photoBlob, items, plannedIds = [], { mockHint = '' } = {}) {
  const refs = {};
  const refOf = {};
  const lines = items.map((it, n) => {
    const ref = 'i' + (n + 1);
    refs[ref] = it.id; refOf[it.id] = ref;
    const t = it.tags;
    return `${ref} | ${t.name} | ${t.category}, ${t.type || '?'} | ${(t.colors || []).map((c) => `${c.name || ''} ${c.hex}`.trim()).join(', ')} | ${t.pattern}`;
  });
  let out;
  if (isMock()) {
    out = await mockMatch({ items, refOf, plannedIds, hint: mockHint });
  } else {
    const small = await resize(photoBlob, 1280, 0.85);
    const planned = plannedIds.map((id) => refOf[id]).filter(Boolean);
    out = await askJSON({
      system: SYSTEM,
      schema: SCHEMA,
      maxTokens: 2000,
      effort: 'low',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await blobToBase64(small) } },
        { type: 'text', text: `WARDROBE (ref | name | category, type | colors | pattern):\n${lines.join('\n')}\n\nPlanned outfit for today: ${planned.length ? planned.join(', ') : 'none'}\n\nWhich wardrobe items am I wearing in this mirror selfie?` },
      ],
    });
  }
  // Keep only valid refs, one entry per item.
  const seen = new Set();
  const matches = [];
  for (const m of out.matches || []) {
    const id = refs[m.ref];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    matches.push({ itemId: id, confidence: m.confidence || 'medium', seen: m.seen || '' });
  }
  return {
    matches,
    unmatched: (out.unmatched || []).slice(0, 6),
    framing: out.framing || { fullBody: true, cutOff: [], lighting: 'good' },
    message: out.message || '',
    at: Date.now(),
  };
}
