// On-device clothing tagger. Colors and a rough pattern come from the photo;
// category/type/season/style are filled from defaults and confirmed by the user
// in the review screen (one tap per field).
import { dominantColors, patternGuess } from './color.js';
import { guessType } from './classify.js';

// Garment type -> sensible defaults. Picking a type in the editor fills the rest.
export const TYPE_DEFAULTS = {
  't-shirt': { category: 'upper', warmth: 1, seasons: ['spring', 'summer'], styles: ['casual'] },
  'tank top': { category: 'upper', warmth: 1, seasons: ['summer'], styles: ['casual', 'sporty'] },
  'polo': { category: 'upper', warmth: 1, seasons: ['spring', 'summer'], styles: ['smart casual'] },
  'shirt': { category: 'upper', warmth: 2, seasons: ['spring', 'summer', 'fall'], styles: ['smart casual', 'classic'] },
  'blouse': { category: 'upper', warmth: 2, seasons: ['spring', 'summer', 'fall'], styles: ['smart casual'] },
  'sweatshirt': { category: 'upper', warmth: 3, seasons: ['spring', 'fall'], styles: ['casual', 'sporty'] },
  'hoodie': { category: 'upper', warmth: 3, seasons: ['spring', 'fall', 'winter'], styles: ['casual', 'streetwear'] },
  'sweater': { category: 'upper', warmth: 4, seasons: ['fall', 'winter'], styles: ['cozy', 'casual'] },
  'cardigan': { category: 'upper', warmth: 3, seasons: ['spring', 'fall'], styles: ['cozy', 'classic'] },
  'jeans': { category: 'lower', warmth: 3, seasons: ['spring', 'fall', 'winter'], styles: ['casual'] },
  'trousers': { category: 'lower', warmth: 2, seasons: ['spring', 'fall', 'winter'], styles: ['smart casual', 'classic'] },
  'chinos': { category: 'lower', warmth: 2, seasons: ['spring', 'summer', 'fall'], styles: ['smart casual'] },
  'joggers': { category: 'lower', warmth: 3, seasons: ['spring', 'fall', 'winter'], styles: ['sporty', 'cozy'] },
  'shorts': { category: 'lower', warmth: 1, seasons: ['summer'], styles: ['casual'] },
  'skirt': { category: 'lower', warmth: 2, seasons: ['spring', 'summer', 'fall'], styles: ['casual', 'minimal'] },
  'dress': { category: 'onepiece', warmth: 2, seasons: ['spring', 'summer'], styles: ['casual', 'minimal'] },
  'jumpsuit': { category: 'onepiece', warmth: 2, seasons: ['spring', 'summer', 'fall'], styles: ['casual'] },
  'jacket': { category: 'outerwear', warmth: 3, seasons: ['spring', 'fall'], styles: ['casual'] },
  'denim jacket': { category: 'outerwear', warmth: 3, seasons: ['spring', 'fall'], styles: ['casual', 'streetwear'] },
  'leather jacket': { category: 'outerwear', warmth: 3, seasons: ['spring', 'fall'], styles: ['edgy'] },
  'blazer': { category: 'outerwear', warmth: 2, seasons: ['spring', 'fall', 'winter'], styles: ['smart casual', 'formal'] },
  'coat': { category: 'outerwear', warmth: 5, seasons: ['fall', 'winter'], styles: ['classic'] },
  'puffer': { category: 'outerwear', warmth: 5, seasons: ['winter'], styles: ['casual', 'sporty'] },
  'raincoat': { category: 'outerwear', warmth: 3, seasons: ['spring', 'fall'], styles: ['casual'] },
  'sneakers': { category: 'shoes', warmth: 2, seasons: ['spring', 'summer', 'fall'], styles: ['casual', 'sporty'] },
  'boots': { category: 'shoes', warmth: 4, seasons: ['fall', 'winter'], styles: ['classic', 'edgy'] },
  'loafers': { category: 'shoes', warmth: 2, seasons: ['spring', 'fall'], styles: ['smart casual', 'classic'] },
  'sandals': { category: 'shoes', warmth: 1, seasons: ['summer'], styles: ['casual'] },
  'heels': { category: 'shoes', warmth: 1, seasons: ['spring', 'summer', 'fall'], styles: ['formal'] },
  'bag': { category: 'accessory', warmth: 1, seasons: [], styles: ['minimal'] },
  'hat': { category: 'accessory', warmth: 2, seasons: [], styles: ['casual'] },
  'scarf': { category: 'accessory', warmth: 4, seasons: ['fall', 'winter'], styles: ['cozy'] },
  'belt': { category: 'accessory', warmth: 1, seasons: [], styles: ['classic'] },
};

export function applyTypeDefaults(tags, type) {
  const d = TYPE_DEFAULTS[type];
  if (!d) return { ...tags, type };
  return { ...tags, type, category: d.category, warmth: d.warmth, seasons: [...d.seasons], styles: [...d.styles] };
}

// Photo -> raw tags (same shape the editor expects). confidence 'auto' = colors
// are measured and the type is the classifier's guess; the user confirms.
export async function tagLocally(photoBlob) {
  const [colors, pattern, guess] = await Promise.all([
    dominantColors(photoBlob, { max: 3 }), patternGuess(photoBlob), guessType(photoBlob).catch(() => null),
  ]);
  const main = colors[0] ? colors[0].name : '';
  let tags = {
    name: main ? `${main[0].toUpperCase()}${main.slice(1)} piece` : 'New piece',
    category: 'upper', type: '', colors: colors.map(({ name, hex }) => ({ name, hex })),
    pattern, seasons: [], styles: [], warmth: 3, confidence: 'auto',
  };
  if (guess) {
    tags = applyTypeDefaults(tags, guess.type);
    if (guess.type === 'jeans') tags.pattern = 'denim';
    tags.name = `${main ? main[0].toUpperCase() + main.slice(1) + ' ' : ''}${guess.type}`;
  }
  return tags;
}
