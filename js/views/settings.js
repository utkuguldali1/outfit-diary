import { db } from '../db.js';
import { backHeader, toast } from '../ui.js';
import { exportBackup, importBackup, saveBackup } from '../backup.js';

export async function renderSettings(el) {
  el.innerHTML = `${backHeader('Settings', '#/profile')}
    <div class="panel">
      <h2>Free and private</h2>
      <p class="hint" style="margin:0">Tagging, style profile, suggestions and photo matching all run on this phone. No account, no API key, nothing to pay. Only the weather is fetched from Open-Meteo.</p>
    </div>
    <div class="panel">
      <h2>Backup</h2>
      <p class="hint">Saves your closet, profile, log and all photos into one file. Use it to keep a copy or move to a new phone.</p>
      <div class="row"><button class="btn btn-primary" id="bk-save">Save backup</button><button class="btn btn-ghost" id="bk-load">Restore</button></div>
      <input type="file" id="bk-file" accept="application/json,.json" hidden>
      <p class="small muted" id="bk-status" style="margin:10px 0 0"></p>
    </div>
    <div class="panel">
      <h2>Storage</h2>
      <p class="hint" id="storage">Checking…</p>
      <p class="small muted" style="margin:0">Photos and data stay in this browser. Clearing site data or uninstalling the app deletes them.</p>
    </div>
    <p class="small muted" style="text-align:center">Outfit Diary · free edition</p>`;

  const st = el.querySelector('#bk-status');
  el.querySelector('#bk-save').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const blob = await exportBackup((d, t) => { st.textContent = `Packing ${d} of ${t}…`; });
      const how = await saveBackup(blob);
      st.textContent = how === 'cancelled' ? '' : `Backup ready (${(blob.size / 1048576).toFixed(1)} MB).`;
    } catch (err) { console.error(err); st.textContent = 'Backup failed: ' + err.message; }
    finally { b.disabled = false; }
  };
  const file = el.querySelector('#bk-file');
  el.querySelector('#bk-load').onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0]; file.value = '';
    if (!f) return;
    if (!confirm('Restore replaces everything on this phone with the backup. Continue?')) return;
    st.textContent = 'Restoring…';
    try {
      const c = await importBackup(f);
      st.textContent = `Restored ${c.items || 0} items, ${c.outfits || 0} outfits, ${c.photos || 0} photos.`;
      toast('Backup restored');
    } catch (err) { console.error(err); st.textContent = err.message; }
  };

  try {
    const [items, inspo] = await Promise.all([db.all('items'), db.all('inspo')]);
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
    const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
    el.querySelector('#storage').textContent = `${items.length} items · ${inspo.length} inspiration images` + (est ? ` · ${mb(est.usage || 0)} used of ${mb(est.quota || 0)}` : '') + (persisted ? ' · protected from cleanup' : '');
  } catch { el.querySelector('#storage').textContent = ''; }
}
