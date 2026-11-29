// Walks through every item Claude tagged, one at a time.
import { listItems, saveItem, deleteItem, STATUS } from '../items.js';
import { mountEditor } from './editor.js';
import { backHeader, icons, toast } from '../ui.js';

export async function renderReview(el) {
  const skipped = new Set();
  let total = (await listItems()).filter((i) => i.status === STATUS.REVIEW).length;

  const next = async () => {
    const queue = (await listItems()).filter((i) => i.status === STATUS.REVIEW && !skipped.has(i.id)).reverse();
    total = Math.max(total, queue.length);
    if (!queue.length) {
      el.innerHTML = `${backHeader('Review')}
        <div class="empty">${icons.hanger}<h2>All caught up</h2><p>Every tagged item has been checked.</p>
        <a class="btn btn-primary" href="#/wardrobe">Back to closet</a></div>`;
      return;
    }
    const item = queue[0];
    el.innerHTML = `${backHeader('Review')}
      <p class="review-progress">${queue.length} left to check</p>
      <div id="ed"></div>
      <div class="sticky-actions">
        <button class="btn btn-ghost" id="skip">Skip</button>
        <button class="btn btn-primary" id="ok">Looks good</button>
      </div>
      <div style="text-align:center;margin-top:8px"><button class="btn btn-danger" id="del">${icons.trash}Not clothing, delete</button></div>`;
    window.scrollTo(0, 0);
    const ed = mountEditor(el.querySelector('#ed'), item);
    el.querySelector('#ok').onclick = async () => {
      item.tags = ed.read();
      item.status = STATUS.CONFIRMED;
      await saveItem(item);
      toast(`Saved "${item.tags.name}"`);
      next();
    };
    el.querySelector('#skip').onclick = () => { skipped.add(item.id); next(); };
    el.querySelector('#del').onclick = async () => {
      if (!confirm('Delete this photo?')) return;
      await deleteItem(item.id);
      next();
    };
  };
  await next();
}
