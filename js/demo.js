// Demo mode (?demo=1): a filled-in app with real clothing photos, a chosen
// mannequin, a style profile and two months of logged outfits. Lives in its own
// database (see db.js) and needs no API key. Exit with ?demo=0.
// Photos: Clothing dataset by Alexey Grigorev (free for any use),
// https://github.com/alexeygrigorev/clothing-dataset
import { db, uid, settings, isDemo } from './db.js';
import { saveBody, saveMannequin, saveQuiz, saveStyle, inputsKey, QUIZ } from './profile.js';
import { presetById } from './mannequin.js';
import { setLocation } from './weather.js';
import { mockStyle, seedDemoMonth } from './mock.js';
import { monthKey, shiftMonth } from './recap.js';

export { isDemo };

const SEEDED = 'demoSeeded:v1';

async function fetchBlob(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Could not load ${path}`);
  return res.blob();
}

export async function ensureDemo(onProgress = () => {}) {
  if (await settings.get(SEEDED)) return;
  // Start clean if an earlier setup was cut off halfway.
  for (const store of ['items', 'inspo', 'outfits', 'photos']) for (const r of await db.all(store)) await db.del(store, r.id);
  const data = await (await fetch('demo/demo.json')).json();
  const total = data.items.length + data.inspo.length + 40;
  let step = 0;
  const tick = (label) => onProgress(++step, total, label);

  // Wardrobe: real photos (already sized, with thumbnails), tags already confirmed.
  const now = Date.now() - 60 * 864e5;
  const loaded = await Promise.all(data.items.map(async (it) => {
    const [photo, thumb] = await Promise.all([fetchBlob('demo/clothes/' + it.file), fetchBlob('demo/clothes/thumb/' + it.file)]);
    tick('Adding clothes');
    return { it, photo, thumb };
  }));
  let n = 0;
  for (const { it, photo, thumb } of loaded) {
    await db.put('items', { id: uid(), createdAt: now - n++ * 1000, updatedAt: now, status: 'confirmed', photo, thumb, tags: it.tags, error: null, wornCount: 0, demo: true });
  }

  // Profile: measurements, mannequin, quiz, inspiration, style profile.
  await saveBody({ unit: 'cm', frame: 'neutral', height: 174, shoulders: 43, chest: 94, waist: 79, hips: 97, inseam: 80, weight: 68 });
  await saveMannequin({ presetId: 'athletic', v: presetById('athletic').v });
  const quiz = { vibe: QUIZ[0].a[1], colors: QUIZ[1].a[0], fit: QUIZ[2].a[3], setting: QUIZ[3].a[2], risk: QUIZ[4].a[1] };
  await saveQuiz(quiz);
  const pics = await Promise.all(data.inspo.map((f) => fetchBlob('demo/inspo/' + f)));
  let k = 0;
  for (const image of pics) {
    await db.put('inspo', { id: uid(), createdAt: Date.now() + k++, image, thumb: image, demo: true });
    tick('Adding inspiration');
  }
  const inspo = (await db.all('inspo')).sort((a, b) => a.createdAt - b.createdAt);
  const style = await mockStyle();
  await saveStyle({
    ...style,
    summary: 'You keep it clean and easy: neutral basics, denim and one textured piece. Navy, grey and black do most of the work, with rust as your warm accent.',
    keywords: ['minimal', 'layered', 'denim', 'navy + grey'],
    styleMix: [{ style: 'casual', percent: 45 }, { style: 'minimal', percent: 30 }, { style: 'smart casual', percent: 25 }],
    palette: [{ name: 'navy', hex: '#1C2440' }, { name: 'heather grey', hex: '#A9A6A3' }, { name: 'rust', hex: '#9A4527' }, { name: 'denim', hex: '#3F6EA8' }],
    signaturePieces: ['turtlenecks', 'straight jeans', 'white sneakers'],
    createdAt: Date.now(), inputsKey: inputsKey(inspo, quiz),
  });

  // Weather for a fixed city, so no location prompt.
  await setLocation({ lat: 41.01, lon: 28.98, name: 'Istanbul', source: 'city' });

  // History: last month + this month, today left open to try the flow.
  const base = step;
  let days = 0;
  const dayTick = () => onProgress(Math.min(total - 1, base + ++days), total, 'Logging past outfits');
  await seedDemoMonth(shiftMonth(monthKey(), -1), dayTick, { fast: true });
  await seedDemoMonth(monthKey(), dayTick, { skipToday: true, fast: true });
  const first = (await db.all('photos')).sort((a, b) => a.takenAt - b.takenAt)[0];
  if (first) await settings.set('logRef', first.id);

  await settings.set(SEEDED, true);
  window.dispatchEvent(new CustomEvent('items-changed'));
}

// Thin bar on every screen while the demo is on.
export function demoBar() {
  const bar = document.createElement('div');
  bar.className = 'demo-bar';
  bar.innerHTML = '<span><b>Demo</b> · sample closet, nothing is saved to your real data</span><a href="./?demo=0#/wardrobe">Exit demo</a>';
  document.body.prepend(bar);
  document.body.classList.add('demo-on');
}

export function demoLoading() {
  const box = document.createElement('div');
  box.className = 'demo-loading';
  box.innerHTML = '<div><span class="spinner"></span><strong>Setting up the demo…</strong><p id="demoStep">Adding clothes</p><div class="progress"><i id="demoBar"></i></div></div>';
  document.body.append(box);
  return {
    update: (i, t, label) => {
      box.querySelector('#demoStep').textContent = label;
      box.querySelector('#demoBar').style.width = `${(i / t) * 100}%`;
    },
    done: () => box.remove(),
  };
}
