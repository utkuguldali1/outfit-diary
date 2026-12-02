// Backup / restore: the whole closet, profile, log and photos in one file.
// The file stays wherever you save it (Files, Drive, a chat with yourself);
// it is the only way to move data to a new phone, since nothing is in the cloud.
import { db, STORES, DB_VERSION } from './db.js';

const FORMAT = 'outfit-diary-backup';

async function blobToB64(b) {
  const buf = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64ToBlob(data, type) {
  const bin = atob(data);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return new Blob([buf], { type });
}

// Deep-encode Blobs as { __blob: type, d: base64 }.
async function enc(v) {
  if (v instanceof Blob) return { __blob: v.type || 'image/jpeg', d: await blobToB64(v) };
  if (Array.isArray(v)) return Promise.all(v.map(enc));
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = await enc(x);
    return o;
  }
  return v;
}
function dec(v) {
  if (Array.isArray(v)) return v.map(dec);
  if (v && typeof v === 'object') {
    if (typeof v.__blob === 'string' && typeof v.d === 'string') return b64ToBlob(v.d, v.__blob);
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = dec(x);
    return o;
  }
  return v;
}

// Builds the backup as a Blob, one record at a time to keep memory low.
export async function exportBackup(onProgress = () => {}) {
  const parts = [`{"format":"${FORMAT}","version":${DB_VERSION},"createdAt":${Date.now()},"stores":{`];
  let total = 0, done = 0;
  const data = {};
  for (const s of STORES) { data[s] = s === 'kv' ? await db.keys('kv') : await db.all(s); total += data[s].length; }
  for (const [si, s] of STORES.entries()) {
    parts.push(`${si ? ',' : ''}"${s}":[`);
    for (const [i, rec] of data[s].entries()) {
      const row = s === 'kv' ? { k: rec, v: await enc(await db.get('kv', rec)) } : await enc(rec);
      parts.push((i ? ',' : '') + JSON.stringify(row));
      onProgress(++done, total);
    }
    parts.push(']');
  }
  parts.push('}}');
  return new Blob(parts, { type: 'application/json' });
}

export function backupName() {
  return `outfit-diary-${new Date().toLocaleDateString('en-CA')}.json`;
}

// Replaces everything on this device with the backup's contents.
export async function importBackup(file) {
  const json = JSON.parse(await file.text());
  if (!json || json.format !== FORMAT || !json.stores) throw new Error('This is not an Outfit Diary backup file.');
  const counts = {};
  for (const s of STORES) {
    const rows = json.stores[s];
    if (!Array.isArray(rows)) continue;
    await db.clear(s);
    for (const r of rows) {
      if (s === 'kv') await db.put('kv', dec(r.v), r.k);
      else await db.put(s, dec(r));
    }
    counts[s] = rows.length;
  }
  for (const ev of ['items-changed', 'profile-changed', 'log-changed']) window.dispatchEvent(new CustomEvent(ev));
  return counts;
}

// Shares the file on phones that support it, otherwise downloads it.
export async function saveBackup(blob) {
  const file = new File([blob], backupName(), { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Outfit Diary backup' }); return 'shared'; }
  } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return 'downloaded';
}
