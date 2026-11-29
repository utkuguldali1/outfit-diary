import { settings, db } from '../db.js';
import { MODELS, DEFAULT_MODEL, testKey, friendlyError } from '../claude.js';
import { unpause } from '../items.js';
import { backHeader, esc, toast } from '../ui.js';

export async function renderSettings(el) {
  const [apiKey, model] = await Promise.all([settings.get('apiKey', ''), settings.get('model', DEFAULT_MODEL)]);
  el.innerHTML = `${backHeader('Settings', '#/profile')}
    <div class="panel">
      <h2>Claude API key</h2>
      <p class="hint">Stored only on this device and sent only to Anthropic. Get one at console.anthropic.com.</p>
      <div class="field"><label for="key">API key</label>
        <div class="row"><input class="input" id="key" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-…" value="${esc(apiKey)}">
        <button class="btn btn-ghost" id="show" style="flex:none">Show</button></div></div>
      <div class="field"><label for="model">Model</label>
        <select class="input" id="model">${MODELS.map((m) => `<option value="${m.id}" ${m.id === model ? 'selected' : ''}>${m.label}</option>`).join('')}</select></div>
      <div class="row"><button class="btn btn-ghost" id="test">Test</button><button class="btn btn-primary" id="save">Save</button></div>
      <p class="small muted" id="status" style="margin:10px 0 0"></p>
    </div>
    <div class="panel">
      <h2>Storage</h2>
      <p class="hint" id="storage">Checking…</p>
      <p class="small muted" style="margin:0">Photos and data stay in this browser. Clearing site data or uninstalling the app deletes them.</p>
    </div>
    <p class="small muted" style="text-align:center">Outfit Diary · stage 2</p>`;

  const key = el.querySelector('#key');
  const status = el.querySelector('#status');
  el.querySelector('#show').onclick = (e) => {
    const hidden = key.type === 'password';
    key.type = hidden ? 'text' : 'password';
    e.target.textContent = hidden ? 'Hide' : 'Show';
  };
  const save = async () => {
    await settings.set('apiKey', key.value.trim());
    await settings.set('model', el.querySelector('#model').value);
  };
  el.querySelector('#save').onclick = async () => {
    await save();
    unpause();
    toast('Saved');
  };
  el.querySelector('#test').onclick = async (e) => {
    const b = e.target;
    b.disabled = true; status.textContent = 'Testing…';
    try {
      await save();
      await testKey();
      status.textContent = 'Works. Your key and model are ready.';
      unpause();
    } catch (err) {
      status.textContent = friendlyError(err);
    } finally { b.disabled = false; }
  };

  try {
    const [items, inspo] = await Promise.all([db.all('items'), db.all('inspo')]);
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
    const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
    el.querySelector('#storage').textContent = `${items.length} items · ${inspo.length} inspiration images` + (est ? ` · ${mb(est.usage || 0)} used of ${mb(est.quota || 0)}` : '') + (persisted ? ' · protected from cleanup' : '');
  } catch { el.querySelector('#storage').textContent = ''; }
}
