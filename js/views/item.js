import { getItem, saveItem, deleteItem, retry, replacePhoto, STATUS } from '../items.js';
import { mountEditor } from './editor.js';
import { blobUrl } from '../image.js';
import { backHeader, esc, icons, toast } from '../ui.js';

export async function renderItem(el, id) {
  const item = await getItem(id);
  if (!item) { location.hash = '#/wardrobe'; return; }

  if (item.status === STATUS.QUEUED || item.status === STATUS.TAGGING || item.status === STATUS.ERROR) {
    const failed = item.status === STATUS.ERROR;
    el.innerHTML = `${backHeader(failed ? 'Tagging failed' : 'Tagging…')}
      <div class="photo-lg"><img src="${blobUrl(item.photo)}" alt="Photo of the item"></div>
      <div class="panel"><p class="muted" style="margin:0">${failed || item.error ? esc(item.error || 'Unknown error') : 'Reading the colors in this photo…'}</p></div>
      <div class="sticky-actions">
        <button class="btn btn-ghost" id="del">${icons.trash}Delete</button>
        ${failed ? '<button class="btn btn-primary" id="retry">Retry</button>' : '<button class="btn btn-soft" id="manual">Tag by hand</button>'}
      </div>`;
    el.querySelector('#del').onclick = async () => {
      if (!confirm('Delete this item?')) return;
      await deleteItem(id); location.hash = '#/wardrobe';
    };
    const r = el.querySelector('#retry');
    if (r) r.onclick = async () => { await retry(id); location.hash = '#/wardrobe'; };
    const m = el.querySelector('#manual');
    if (m) m.onclick = () => drawEditor(el, item);
    if (failed) {
      const extra = document.createElement('div');
      extra.style.cssText = 'text-align:center;margin-top:8px';
      extra.innerHTML = '<button class="btn btn-danger" id="manual2">Tag by hand instead</button>';
      el.appendChild(extra);
      extra.querySelector('#manual2').onclick = () => drawEditor(el, item);
    }
    return;
  }
  drawEditor(el, item);
}

function drawEditor(el, item) {
  el.innerHTML = `${backHeader(item.tags ? item.tags.name : 'New item')}
    <div id="ed"></div>
    <div class="replace-photo"><button class="btn btn-soft" id="rep">${item.photoLost || !item.photo ? 'Re-add photo' : 'Replace photo'}</button>
      <input type="file" id="repFile" accept="image/*" hidden></div>
    <div class="sticky-actions">
      <button class="btn btn-ghost" id="del">${icons.trash}Delete</button>
      <button class="btn btn-primary" id="save">Save</button>
    </div>`;
  const ed = mountEditor(el.querySelector('#ed'), item);
  const repFile = el.querySelector('#repFile');
  el.querySelector('#rep').onclick = () => repFile.click();
  repFile.onchange = async () => {
    const f = repFile.files[0];
    if (!f) return;
    try {
      const keep = ed.read(); // keep unsaved edits
      await replacePhoto(item, f);
      item.tags = keep;
      toast('Photo updated');
      drawEditor(el, item);
    } catch (e) { console.warn(e); toast('Could not read that photo'); }
  };
  el.querySelector('#save').onclick = async () => {
    item.tags = ed.read();
    item.status = STATUS.CONFIRMED;
    item.error = null;
    await saveItem(item);
    toast('Saved');
    location.hash = '#/wardrobe';
  };
  el.querySelector('#del').onclick = async () => {
    if (!confirm('Delete this item?')) return;
    await deleteItem(item.id);
    location.hash = '#/wardrobe';
  };
}
