// On-device garment type guess with a small image classifier
// (EfficientNet-Lite0 int8, ~5 MB, ImageNet labels). Fetched once, then cached.
import { vision, createTask } from './vision.js';

const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_classifier/efficientnet_lite0/int8/1/efficientnet_lite0.tflite';

// ImageNet label -> wardrobe type (see TYPE_DEFAULTS in tagger.js).
const MAP = {
  'jersey': 't-shirt', 'sweatshirt': 'sweatshirt', 'cardigan': 'cardigan', 'wool': 'sweater',
  'brassiere': 'tank top', 'maillot': 'tank top', 'bikini': 'tank top',
  'jean': 'jeans', 'miniskirt': 'skirt', 'overskirt': 'skirt', 'hoopskirt': 'skirt', 'sarong': 'skirt',
  'swimming trunks': 'shorts', 'pajama': 'joggers',
  'gown': 'dress', 'abaya': 'dress', 'kimono': 'dress',
  'trench coat': 'coat', 'fur coat': 'coat', 'lab coat': 'coat', 'cloak': 'coat', 'vestment': 'coat',
  'suit': 'blazer', 'poncho': 'raincoat', 'military uniform': 'jacket', 'bulletproof vest': 'puffer',
  'running shoe': 'sneakers', 'loafer': 'loafers', 'clog': 'loafers', 'sandal': 'sandals', 'cowboy boot': 'boots',
  'purse': 'bag', 'backpack': 'bag', 'mailbag': 'bag', 'wallet': 'bag',
  'cowboy hat': 'hat', 'sombrero': 'hat', 'bonnet': 'hat', 'stole': 'scarf', 'feather boa': 'scarf',
};

let loading = null;
function load() {
  if (!loading) {
    loading = vision().then(({ lib }) => createTask(lib.ImageClassifier, { baseOptions: { modelAssetPath: MODEL }, runningMode: 'IMAGE', maxResults: 10 }, { cpuOnly: true }))
      .catch((e) => { loading = null; throw e; });
  }
  return loading;
}

// Returns { type, score } or null (unsure, or model unavailable offline).
export async function guessType(blob) {
  let task;
  try { task = await load(); } catch (e) { console.warn('Classifier unavailable', e); return null; }
  const bmp = await createImageBitmap(blob);
  let res;
  try { res = task.classify(bmp); } finally { if (bmp.close) bmp.close(); }
  const cats = (res && res.classifications && res.classifications[0] && res.classifications[0].categories) || [];
  const sum = {};
  for (const c of cats) {
    const t = MAP[(c.categoryName || c.displayName || '').toLowerCase()];
    if (t) sum[t] = (sum[t] || 0) + c.score;
  }
  const best = Object.entries(sum).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 0.12 ? { type: best[0], score: +best[1].toFixed(2), labels: cats.slice(0, 3).map((c) => c.categoryName) } : null;
}
