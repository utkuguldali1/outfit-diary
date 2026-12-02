// One-time repair: older versions stored photos as Blobs in IndexedDB, which
// iOS Safari can lose. Rewrite every record with photos as bytes; rebuild a
// lost thumbnail from the full photo (or the other way round) when one survives.
import { db, settings, hasRawBlob, STORES } from './db.js';
import { resize } from './image.js';

const FLAG = 'repair-blobs-v1';
const PAIRS = { items: ['photo', 'thumb'], photos: ['image', 'thumb'], inspo: ['image', 'thumb'] };

async function readable(b) {
  if (!(b instanceof Blob)) return null;
  try { await b.arrayBuffer(); return b; } catch { return null; }
}

async function fixRecord(store, rec) {
  const pair = PAIRS[store];
  if (pair) {
    const [big, small] = pair;
    let a = await readable(rec[big]);
    let b = await readable(rec[small]);
    if (a && !b) { try { b = await resize(a, 400, 0.8); } catch { b = a; } }
    if (b && !a) a = b;
    rec[big] = a; rec[small] = b;
    if (store === 'items') rec.photoLost = !a;
  }
  return rec;
}

export async function repairStoredPhotos() {
  try {
    if (await settings.get(FLAG)) return 0;
    let fixed = 0;
    for (const s of STORES) {
      if (s === 'kv') {
        const [keys, vals] = await db.rawEntries('kv');
        for (let i = 0; i < keys.length; i++) {
          if (hasRawBlob(vals[i])) { await db.put('kv', vals[i], keys[i]); fixed++; }
        }
        continue;
      }
      for (const rec of await db.rawAll(s)) {
        if (!hasRawBlob(rec)) continue;
        await db.put(s, await fixRecord(s, rec));
        fixed++;
      }
    }
    await settings.set(FLAG, Date.now());
    if (fixed) window.dispatchEvent(new CustomEvent('items-changed'));
    return fixed;
  } catch (e) {
    console.warn('Photo repair failed', e);
    return 0;
  }
}
