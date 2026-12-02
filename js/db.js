// Minimal promise wrapper around IndexedDB. Everything stays on this device.
// Demo mode (?demo=1) uses its own database, so real data is never touched.
const DEMO_KEY = 'od-demo';
try {
  const q = new URLSearchParams(location.search).get('demo');
  if (q === '1') localStorage.setItem(DEMO_KEY, '1');
  if (q === '0') localStorage.removeItem(DEMO_KEY);
} catch { /* storage blocked */ }
export const isDemo = () => { try { return localStorage.getItem(DEMO_KEY) === '1'; } catch { return false; } };
const DB_NAME = isDemo() ? 'outfit-diary-demo' : 'outfit-diary';
export const DB_VERSION = 4;
export const STORES = ['items', 'kv', 'inspo', 'outfits', 'photos'];

let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      // Each later stage adds its stores here behind a version check.
      if (e.oldVersion < 1) {
        const items = db.createObjectStore('items', { keyPath: 'id' });
        items.createIndex('status', 'status');
        items.createIndex('createdAt', 'createdAt');
        db.createObjectStore('kv');
      }
      if (e.oldVersion < 2) {
        // Stage 2: Pinterest / inspiration screenshots for the style profile.
        db.createObjectStore('inspo', { keyPath: 'id' });
      }
      if (e.oldVersion < 3) {
        // Stage 3: outfits picked from daily suggestions (stage 4 adds photos + ratings).
        const o = db.createObjectStore('outfits', { keyPath: 'id' });
        o.createIndex('date', 'date');
      }
      if (e.oldVersion < 4) {
        // Stage 4: every mirror selfie is kept, one record per photo.
        const p = db.createObjectStore('photos', { keyPath: 'id' });
        p.createIndex('date', 'date');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

// iOS Safari / WebKit can lose the file behind a Blob stored in IndexedDB:
// the record survives (tags, colors) but the photo shows as a broken image.
// So photos are stored as plain bytes (ArrayBuffer) and turned back into
// in-memory Blobs on read. Code outside this file still sees Blobs.
const isBin = (v) => v && typeof v === 'object' && v.__bin instanceof ArrayBuffer;
async function enc(v) {
  if (v instanceof Blob) {
    try { return { __bin: await v.arrayBuffer(), type: v.type || 'image/jpeg' }; }
    catch { return null; } // unreadable (file already lost)
  }
  if (Array.isArray(v)) return Promise.all(v.map(enc));
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = await enc(x);
    return o;
  }
  return v;
}
function dec(v) {
  if (isBin(v)) return new Blob([v.__bin], { type: v.type });
  if (Array.isArray(v)) return v.map(dec);
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = dec(x);
    return o;
  }
  return v;
}
export function hasRawBlob(v) {
  if (v instanceof Blob) return true;
  if (Array.isArray(v)) return v.some(hasRawBlob);
  if (v && typeof v === 'object' && !isBin(v)) return Object.values(v).some(hasRawBlob);
  return false;
}

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export const db = {
  get: (store, key) => tx(store, 'readonly', (s) => wrap(s.get(key))).then(dec),
  all: (store) => tx(store, 'readonly', (s) => wrap(s.getAll())).then(dec),
  put: async (store, value, key) => {
    const v = await enc(value); // bytes are read before the transaction opens
    return tx(store, 'readwrite', (s) => wrap(key === undefined ? s.put(v) : s.put(v, key)));
  },
  // Raw read without Blob decoding (used by the one-time repair).
  rawAll: (store) => tx(store, 'readonly', (s) => wrap(s.getAll())),
  rawEntries: (store) => tx(store, 'readonly', (s) => Promise.all([wrap(s.getAllKeys()), wrap(s.getAll())])),
  del: (store, key) => tx(store, 'readwrite', (s) => wrap(s.delete(key))),
  keys: (store) => tx(store, 'readonly', (s) => wrap(s.getAllKeys())),
  clear: (store) => tx(store, 'readwrite', (s) => wrap(s.clear())),
};

// Settings live in the "kv" store.
export const settings = {
  get: (key, fallback = null) => db.get('kv', key).then((v) => (v === undefined ? fallback : v)),
  set: (key, value) => db.put('kv', value, key),
};

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Ask the browser not to evict our data when storage runs low.
export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch { /* not supported */ }
}
