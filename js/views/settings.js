import { db } from '../db.js';
import { backHeader } from '../ui.js';

export async function renderSettings(el) {
  el.innerHTML = `${backHeader('Settings', '#/profile')}
    <div class="panel">
      <h2>Free and private</h2>
      <p class="hint" style="margin:0">Tagging, style profile, suggestions and photo matching all run on this phone. No account, no API key, nothing to pay. Only the weather is fetched from Open-Meteo.</p>
    </div>
    <div class="panel">
      <h2>Storage</h2>
      <p class="hint" id="storage">Checking…</p>
      <p class="small muted" style="margin:0">Photos and data stay in this browser. Clearing site data or uninstalling the app deletes them.</p>
    </div>
    <p class="small muted" style="text-align:center">Outfit Diary · free edition</p>`;

  try {
    const [items, inspo] = await Promise.all([db.all('items'), db.all('inspo')]);
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
    const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
    el.querySelector('#storage').textContent = `${items.length} items · ${inspo.length} inspiration images` + (est ? ` · ${mb(est.usage || 0)} used of ${mb(est.quota || 0)}` : '') + (persisted ? ' · protected from cleanup' : '');
  } catch { el.querySelector('#storage').textContent = ''; }
}
