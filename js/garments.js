// Flat vector garment shapes, colored from item tags. Reused by later stages
// (outfit-on-mannequin view). All shapes use a 100x100 viewBox.

const SHAPES = {
  tee: 'M30 15 L42 10 Q50 18 58 10 L70 15 L88 30 L78 42 L70 36 L70 90 L30 90 L30 36 L22 42 L12 30 Z',
  longsleeve: 'M30 14 L42 10 Q50 18 58 10 L70 14 L84 26 L90 84 L80 86 L72 42 L70 90 L30 90 L28 42 L20 86 L10 84 L16 26 Z',
  jacket: 'M30 12 L42 8 L50 22 L58 8 L70 12 L86 28 L86 86 L74 86 L72 42 L72 92 L28 92 L28 42 L26 86 L14 86 L14 28 Z',
  coat: 'M32 8 L44 6 L50 20 L56 6 L68 8 L84 24 L86 84 L76 84 L72 40 L76 96 L24 96 L28 40 L24 84 L14 84 L16 24 Z',
  pants: 'M30 10 H70 L75 92 H57 L50 38 L43 92 H25 Z',
  shorts: 'M28 22 H72 L78 70 H56 L50 46 L44 70 H22 Z',
  skirt: 'M34 18 H66 L80 82 H20 Z',
  dress: 'M38 8 L44 8 Q50 14 56 8 L62 8 L64 30 L58 34 L80 92 H20 L42 34 L36 30 Z',
  shoe: 'M8 62 Q10 46 26 47 L42 52 Q58 60 80 62 Q93 64 93 74 L93 80 L8 80 Z',
  boot: 'M22 16 H46 L48 56 Q66 60 84 66 Q92 69 92 78 V84 H20 Z',
  bag: 'M20 38 H80 L76 88 H24 Z M36 38 Q36 16 50 16 Q64 16 64 38',
  hat: 'M14 70 Q50 58 86 70 Q86 76 50 76 Q14 76 14 70 Z M30 66 Q30 30 50 30 Q70 30 70 66 Z',
};

const TYPE_MAP = [
  [/coat|parka|trench|puffer/, 'coat'],
  [/jacket|blazer|bomber|cardigan|vest|gilet/, 'jacket'],
  [/t-?shirt|\btee\b|tank|polo|camisole|crop top/, 'tee'],
  [/sweater|jumper|hoodie|sweatshirt|knit|long ?sleeve|shirt|blouse|turtleneck/, 'longsleeve'],
  [/top/, 'tee'],
  [/short/, 'shorts'],
  [/skirt/, 'skirt'],
  [/jean|trouser|chino|pant|legging|jogger/, 'pants'],
  [/dress|jumpsuit|romper/, 'dress'],
  [/boot/, 'boot'],
  [/sneaker|shoe|loafer|trainer|sandal|heel|flat|oxford|derby/, 'shoe'],
  [/bag|tote|backpack/, 'bag'],
  [/hat|cap|beanie/, 'hat'],
];

const CATEGORY_DEFAULT = { upper: 'tee', outerwear: 'jacket', lower: 'pants', shoes: 'shoe', onepiece: 'dress', accessory: 'bag' };

export function shapeFor(item) {
  const t = (item.tags && item.tags.type) || '';
  for (const [re, key] of TYPE_MAP) if (re.test(t)) return key;
  return CATEGORY_DEFAULT[item.tags && item.tags.category] || 'tee';
}

let patId = 0;
export function patternDef(id, pattern, c1, c2) {
  switch (pattern) {
    case 'striped': return `<pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${c1}"/><rect width="8" height="3" fill="${c2}"/></pattern>`;
    case 'checked': return `<pattern id="${id}" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="${c1}"/><rect width="6" height="12" fill="${c2}" opacity=".5"/><rect width="12" height="6" fill="${c2}" opacity=".5"/></pattern>`;
    case 'dotted': return `<pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${c1}"/><circle cx="4" cy="4" r="1.5" fill="${c2}"/></pattern>`;
    case 'floral': return `<pattern id="${id}" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="14" fill="${c1}"/><circle cx="7" cy="7" r="2.5" fill="${c2}"/><circle cx="0" cy="0" r="1.5" fill="${c2}"/><circle cx="14" cy="14" r="1.5" fill="${c2}"/></pattern>`;
    case 'denim': return `<pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="${c1}"/><path d="M0 4 L4 0" stroke="#fff" stroke-opacity=".15"/></pattern>`;
    case 'knit': return `<pattern id="${id}" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="${c1}"/><path d="M0 0 L3 3 L6 0" fill="none" stroke="#000" stroke-opacity=".12"/></pattern>`;
    default: return '';
  }
}

export function garmentSVG(item, { size = 64, stroke = 'rgba(38,33,58,.18)' } = {}) {
  const tags = item.tags || {};
  const colors = tags.colors && tags.colors.length ? tags.colors : [{ hex: '#BBBBBB' }];
  const c1 = colors[0].hex;
  const c2 = (colors[1] && colors[1].hex) || '#FFFFFF';
  const id = 'gp' + (++patId);
  const def = patternDef(id, tags.pattern, c1, c2);
  const fill = def ? `url(#${id})` : c1;
  const d = SHAPES[shapeFor(item)];
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">${def ? `<defs>${def}</defs>` : ''}<path d="${d}" fill="${fill}" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
}
