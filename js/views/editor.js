// Tag editor used by both the review flow and the item detail page.
import { CATEGORIES, PATTERNS, SEASONS, STYLES } from '../ai.js';
import { TYPE_DEFAULTS, applyTypeDefaults } from '../local/tagger.js';
import { garmentSVG } from '../garments.js';
import { blobUrl } from '../image.js';
import { esc, cap } from '../ui.js';

const CAT_LABEL = { upper: 'Upper', lower: 'Lower', outerwear: 'Outerwear', shoes: 'Shoes', onepiece: 'One-piece', accessory: 'Accessory' };

export function emptyTags() {
  return { name: '', category: 'upper', type: '', colors: [{ name: '', hex: '#999999' }], pattern: 'solid', seasons: [], styles: [], warmth: 3, confidence: 'high' };
}

// Renders into `el`; returns { read } to collect the edited tags.
export function mountEditor(el, item) {
  const t = structuredClone(item.tags || emptyTags());
  if (!t.colors.length) t.colors.push({ name: '', hex: '#999999' });

  const single = (name, options, value, labels = {}) => `
    <div class="wrap-chips" data-single="${name}">
      ${options.map((o) => `<button type="button" class="chip chip-sm" data-v="${esc(o)}" aria-pressed="${o === value}">${esc(labels[o] || cap(o))}</button>`).join('')}
    </div>`;
  const multi = (name, options, values) => `
    <div class="wrap-chips" data-multi="${name}">
      ${options.map((o) => `<button type="button" class="chip chip-sm" data-v="${esc(o)}" aria-pressed="${values.includes(o)}">${esc(cap(o))}</button>`).join('')}
    </div>`;

  el.innerHTML = `
    <div class="photo-lg${item.photo ? '' : ' lost'}">
      ${item.photo ? `<img src="${blobUrl(item.photo)}" alt="Photo of the item" onerror="this.parentNode.classList.add('lost');this.remove()">` : ''}<span class="lost-note">Photo missing</span>
      <div class="svgprev" id="prev" title="Preview used on the mannequin"></div>
    </div>
    ${t.confidence === 'auto' ? '<div class="banner"><div><strong>Colors came from the photo</strong><span>Type is a guess, tap the right one if needed</span></div></div>' : ''}
    <div class="panel">
      <div class="field"><label for="f-name">Name</label><input class="input" id="f-name" value="${esc(t.name)}" maxlength="40"></div>
      <div class="field"><span class="label">Category</span>${single('category', CATEGORIES, t.category, CAT_LABEL)}</div>
      <div class="field"><label for="f-type">Type</label><input class="input" id="f-type" value="${esc(t.type)}" placeholder="e.g. sweater, jeans, sneakers" maxlength="30">
        <div class="chips type-picks" id="typePicks">${Object.keys(TYPE_DEFAULTS).map((k) => `<button type="button" class="chip chip-sm" data-type="${esc(k)}" aria-pressed="${k === t.type}">${esc(cap(k))}</button>`).join('')}</div></div>
      <div class="field"><span class="label">Colors</span><div id="colors"></div>
        <button type="button" class="chip chip-sm" id="addColor">+ Add color</button></div>
      <div class="field"><span class="label">Pattern</span>${single('pattern', PATTERNS, t.pattern)}</div>
      <div class="field"><span class="label">Seasons</span>${multi('seasons', SEASONS, t.seasons)}</div>
      <div class="field"><span class="label">Style</span>${multi('styles', STYLES, t.styles)}</div>
      <div class="field"><label for="f-warmth">Warmth: <span id="wv">${t.warmth}</span> / 5</label>
        <input type="range" id="f-warmth" min="1" max="5" step="1" value="${t.warmth}"></div>
    </div>`;

  const colorsBox = el.querySelector('#colors');
  const drawColors = () => {
    colorsBox.innerHTML = t.colors.map((c, i) => `
      <div class="color-row">
        <input type="color" value="${esc(c.hex)}" data-i="${i}" aria-label="Color ${i + 1}">
        <input class="input" value="${esc(c.name)}" data-n="${i}" placeholder="Color name" aria-label="Color ${i + 1} name">
        ${t.colors.length > 1 ? `<button type="button" class="chip chip-sm" data-rm="${i}" aria-label="Remove color">✕</button>` : ''}
      </div>`).join('');
    el.querySelector('#addColor').hidden = t.colors.length >= 3;
  };
  drawColors();

  const preview = () => { el.querySelector('#prev').innerHTML = garmentSVG({ tags: t }, { size: 60 }); };
  preview();

  el.addEventListener('input', (e) => {
    const x = e.target;
    if (x.dataset.i !== undefined) t.colors[x.dataset.i].hex = x.value.toUpperCase();
    if (x.dataset.n !== undefined) t.colors[x.dataset.n].name = x.value;
    if (x.id === 'f-type') t.type = x.value.toLowerCase();
    if (x.id === 'f-name') t.name = x.value;
    if (x.id === 'f-warmth') { t.warmth = Number(x.value); el.querySelector('#wv').textContent = x.value; }
    preview();
  });

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'addColor') { t.colors.push({ name: '', hex: '#FFFFFF' }); drawColors(); preview(); return; }
    if (b.dataset.rm !== undefined) { t.colors.splice(Number(b.dataset.rm), 1); drawColors(); preview(); return; }
    if (b.dataset.type) {
      // One tap fills category, warmth, seasons and styles from the type.
      const autoName = !t.name || / piece$/i.test(t.name) || t.name === 'New piece' || t.name.toLowerCase() === `${(t.colors[0] && t.colors[0].name) || ''} ${t.type}`.trim().toLowerCase();
      Object.assign(t, applyTypeDefaults(t, b.dataset.type));
      if (autoName) { t.name = cap(`${(t.colors[0] && t.colors[0].name) || ''} ${t.type}`.trim()); el.querySelector('#f-name').value = t.name; }
      el.querySelector('#f-type').value = t.type;
      el.querySelector('#f-warmth').value = t.warmth; el.querySelector('#wv').textContent = t.warmth;
      el.querySelectorAll('#typePicks button').forEach((x) => x.setAttribute('aria-pressed', x === b));
      el.querySelectorAll('[data-single="category"] button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.v === t.category));
      for (const k of ['seasons', 'styles']) el.querySelectorAll(`[data-multi="${k}"] button`).forEach((x) => x.setAttribute('aria-pressed', t[k].includes(x.dataset.v)));
      preview();
      return;
    }
    const s = b.parentElement.dataset.single;
    const m = b.parentElement.dataset.multi;
    if (s) {
      t[s] = b.dataset.v;
      b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    } else if (m) {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', on);
      t[m] = on ? [...t[m], b.dataset.v] : t[m].filter((v) => v !== b.dataset.v);
    }
    preview();
  });

  return {
    read() {
      const out = structuredClone(t);
      out.name = out.name.trim() || cap(out.type) || 'Item';
      out.confidence = 'high';
      return out;
    },
  };
}
