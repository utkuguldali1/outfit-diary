// On-device body check for mirror selfies (MediaPipe Pose Landmarker, lite).
// Loaded lazily the first time a selfie is checked (~6 MB wasm + ~6 MB model,
// cached by the browser afterwards). The photo never leaves the phone.
import { vision, createTask } from './vision.js';

const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

let loading = null;
function load() {
  if (!loading) {
    loading = vision().then(({ lib }) => createTask(lib.PoseLandmarker, { baseOptions: { modelAssetPath: MODEL }, runningMode: 'IMAGE', numPoses: 1 }))
      .catch((e) => { loading = null; throw e; });
  }
  return loading;
}

const seen = (p) => p && (p.visibility === undefined || p.visibility > 0.5);
const inside = (p, m = 0.01) => p.x > m && p.x < 1 - m && p.y > m && p.y < 1 - m;

// Returns { person, fullBody, cutOff[], box } or null when the model can't load (offline).
// box: normalized y of shoulders, hips, ankles and x span, used to place color regions.
export async function checkBody(blob) {
  let lm;
  try { lm = await load(); } catch (e) { console.warn('Pose model unavailable', e); return null; }
  const bmp = await createImageBitmap(blob);
  let res;
  try { res = lm.detect(bmp); } finally { if (bmp.close) bmp.close(); }
  const L = res && res.landmarks && res.landmarks[0];
  if (!L) return { person: false, fullBody: false, cutOff: [], box: null };
  const cutOff = [];
  const head = [L[0], L[7], L[8]];
  if (!head.some(seen) || head.some((p) => p.y < 0.01)) cutOff.push('head');
  const feet = [L[27], L[28], L[29], L[30], L[31], L[32]];
  if (!feet.filter(seen).length || feet.some((p) => seen(p) && !inside(p))) cutOff.push('feet');
  const all = L.filter(seen);
  if (all.some((p) => p.x < 0.005)) cutOff.push('left side');
  if (all.some((p) => p.x > 0.995)) cutOff.push('right side');
  const avgY = (a, b) => (L[a].y + L[b].y) / 2;
  const xs = [11, 12, 23, 24].map((i) => L[i].x);
  return {
    person: true, fullBody: !cutOff.length, cutOff,
    box: { shoulder: avgY(11, 12), hip: avgY(23, 24), knee: avgY(25, 26), ankle: avgY(27, 28), x0: Math.min(...xs), x1: Math.max(...xs) },
  };
}
