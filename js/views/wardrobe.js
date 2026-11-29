import { listItems, addPhotos, retryAllFailed, STATUS } from '../items.js';
import { settings } from '../db.js';
import { blobUrl } from '../image.js';
import { esc, icons, toast } from '../ui.js';

const FILTERS = [
  ['all', 'All'], ['upper', 'Upper'], ['lower', 'Lower'], ['outerwear', 'Outer'],
  ['shoes', 'Shoes'], ['onepiece', 'One-piece'], ['accessory', 'Accessories'], ['todo', 'To review'],
];

let filter = 'all';

export async function renderWardrobe(el) {
  el.innerHTML = `
    <div class="page-head">
      <div><div class="kicker" id="greet"></div><h1>My closet</h1></div>
      <a class="icon-btn" href="#/settings" aria-label="Settings">${icons.gear}</a>
    </div>
    <div id="banners"></div>
    <div class="chips" role="toolbar" aria-label="Filter" id="chips"></div>
    <div id="upload" hidden class="panel"><strong id="upText">Adding photos…</strong><div class="progress"><i id="upBar"></i></div></div>
    <div id="list"></div>
    <input type="file" id="file" accept="image/*" multiple hidden>
    <button class="fab" id="add">${icons.plus}Add photos</button>`;

  const h = new Date().getHours();
  el.querySelector('#greet').textContent = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';

  const file = el.querySelector('#file');
  el.querySelector('#add').onclick = () => file.click();
  file.onchange = async () => {
    const files = [...file.files];
    file.value = '';
    if (!files.length) return;
    const up = el.querySelector('#upload');
    up.hidden = false;
    const n = await addPhotos(files, (d, t) => {
      el.querySelector('#upText').textContent = `Adding photos… ${d} / ${t}`;
      el.querySelector('#upBar').style.width = `${(d / t) * 100}%`;
    });
    up.hidden = true;
    toast(`${n} photo${n === 1 ? '' : 's'} added. Claude is tagging them.`);
  };

  const draw = async () => {
    const [items, apiKey] = await Promise.all([listItems(), settings.get('apiKey')]);
    drawBanners(el.querySelector('#banners'), items, apiKey);
    drawChips(el.querySelector('#chips'), items, draw);
    drawGrid(el.querySelector('#list'), items, file);
  };
  await draw();
  const onChange = () => draw();
  window.addEventListener('items-changed', onChange);
  return () => window.removeEventListener('items-changed', onChange);
}

function drawBanners(box, items, apiKey) {
  const count = (s) => items.filter((i) => i.status === s).length;
  const review = count(STATUS.REVIEW);
  const busy = count(STATUS.TAGGING) + count(STATUS.QUEUED);
  const failed = count(STATUS.ERROR);
  let html = '';
  if (!apiKey) {
    html += `<div class="banner warn"><div><strong>Add your Claude API key</strong><span>Needed to tag your clothes automatically</span></div><a class="btn btn-primary" href="#/settings">Settings</a></div>`;
  }
  if (review) {
    html += `<div class="banner"><div><strong>${review} item${review === 1 ? '' : 's'} need${review === 1 ? 's' : ''} a quick check</strong><span>Claude tagged them, confirm or edit</span></div><a class="btn btn-soft" href="#/review">Review</a></div>`;
  }
  if (busy && apiKey) {
    html += `<div class="banner"><div><strong>Tagging ${busy} photo${busy === 1 ? '' : 's'}…</strong><span>You can keep using the app</span></div><span class="spinner" style="color:var(--accent)"></span></div>`;
  }
  if (failed) {
    html += `<div class="banner warn"><div><strong>${failed} photo${failed === 1 ? '' : 's'} couldn't be tagged</strong><span>${esc(items.find((i) => i.status === STATUS.ERROR).error || '')}</span></div><button class="btn btn-primary" id="retryAll">Retry</button></div>`;
  }
  box.innerHTML = html;
  const r = box.querySelector('#retryAll');
  if (r) r.onclick = () => retryAllFailed();
}

function matches(item, f) {
  if (f === 'all') return true;
  if (f === 'todo') return item.status !== STATUS.CONFIRMED;
  return item.tags && item.tags.category === f;
}

function drawChips(box, items, redraw) {
  box.innerHTML = FILTERS
    .filter(([k]) => k === 'all' || items.some((i) => matches(i, k)))
    .map(([k, label]) => {
      const n = items.filter((i) => matches(i, k)).length;
      return `<button class="chip" data-f="${k}" aria-pressed="${filter === k}">${label}${k === 'all' ? ' ' + n : ''}</button>`;
    }).join('');
  box.querySelectorAll('.chip').forEach((b) => {
    b.onclick = () => { filter = b.dataset.f; redraw(); };
  });
}

function badge(item) {
  switch (item.status) {
    case STATUS.QUEUED: return '<span class="badge busy">Waiting</span>';
    case STATUS.TAGGING: return '<span class="badge busy">Tagging…</span>';
    case STATUS.REVIEW: return '<span class="badge">Review</span>';
    case STATUS.ERROR: return '<span class="badge err">Failed</span>';
    default: return '';
  }
}

function drawGrid(box, items, file) {
  if (!items.length) {
    box.innerHTML = `<div class="empty">${icons.hanger}<h2>Your closet is empty</h2><p>Lay each piece flat or on a hanger, take a photo, then add them all at once.</p><button class="btn btn-primary" id="emptyAdd">${icons.plus}Add photos</button></div>`;
    box.querySelector('#emptyAdd').onclick = () => file.click();
    return;
  }
  let shown = items.filter((i) => matches(i, filter));
  if (!shown.length) { filter = 'all'; shown = items; }
  box.innerHTML = `<div class="grid">${shown.map((it) => {
    const t = it.tags || {};
    const sw = (t.colors || []).map((c) => `<span class="swatch" style="background:${esc(c.hex)}"></span>`).join('');
    return `<a class="card" href="#/item/${it.id}">
      <div class="thumb"><img src="${blobUrl(it.thumb)}" alt="" loading="lazy"></div>
      ${badge(it)}
      <div class="meta"><span class="name">${esc(t.name || 'New item')}</span><span class="swatches">${sw}</span></div>
    </a>`;
  }).join('')}</div>`;
}
