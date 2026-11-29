// Body measurements, optional photo (device only) and mannequin picker.
import { getBody, saveBody, getBodyPhoto, setBodyPhoto, getMannequin, saveMannequin } from '../profile.js';
import { mannequinSVG, PRESETS, FRAMES } from '../mannequin.js';
import { blobUrl } from '../image.js';
import { backHeader, icons, toast, cap } from '../ui.js';

const FIELDS = [
  ['height', 'Height', true, 'Barefoot, top of head to floor'],
  ['shoulders', 'Shoulder width', false, 'Straight across the back, shoulder tip to tip'],
  ['chest', 'Chest / bust', false, 'Around the fullest part'],
  ['waist', 'Waist', false, 'Around the narrowest part, usually above the navel'],
  ['hips', 'Hips', false, 'Around the widest part of the hips and seat'],
  ['inseam', 'Inseam', false, 'Crotch to floor along the inside of the leg'],
];

export async function renderBody(el) {
  const [saved, photo0, mq] = await Promise.all([getBody(), getBodyPhoto(), getMannequin()]);
  // b holds values in cm / kg; the form shows the chosen unit.
  const b = { unit: 'cm', frame: 'neutral', ...(saved || {}) };
  let photo = photo0;
  let presetId = (mq && mq.presetId) || 'measured';

  const toUnit = (cm) => (cm ? (b.unit === 'in' ? +(cm / 2.54).toFixed(1) : Math.round(cm * 10) / 10) : '');
  const toUnitW = (kg) => (kg ? (b.unit === 'in' ? Math.round(kg * 2.2046) : Math.round(kg)) : '');

  el.innerHTML = `${backHeader('Body & mannequin', '#/profile')}
    <div class="panel">
      <h2>Measurements</h2>
      <p class="hint">Only height is required. Blanks are filled with typical proportions. Nothing here is sent to Claude.</p>
      <div class="field"><span class="label">Units</span>
        <div class="wrap-chips" id="unit">${['cm', 'in'].map((u) => `<button type="button" class="chip chip-sm" data-v="${u}" aria-pressed="${b.unit === u}">${u === 'cm' ? 'cm / kg' : 'in / lb'}</button>`).join('')}</div></div>
      <div class="field"><span class="label">Base shape</span>
        <div class="wrap-chips" id="frame">${FRAMES.map((f) => `<button type="button" class="chip chip-sm" data-v="${f}" aria-pressed="${b.frame === f}">${cap(f)}</button>`).join('')}</div></div>
      <div class="body-form">
        <div class="mq-live" id="live"></div>
        <div class="grow" id="fields"></div>
      </div>
      <details class="howto"><summary>How to measure</summary>
        <p class="small muted">Use a soft tape over light clothing, standing relaxed. Keep the tape level and snug, not tight.</p>
        <ul class="small muted">${FIELDS.map(([, l, , h]) => `<li><b>${l}:</b> ${h}</li>`).join('')}</ul></details>
    </div>

    <div class="panel">
      <h2>Body photo <span class="muted small">(optional)</span></h2>
      <p class="hint">A full-body photo to compare against the mannequins. It stays on this device and is never sent to Claude.</p>
      <div id="photoBox"></div>
      <input type="file" id="photoFile" accept="image/*" hidden>
    </div>

    <div class="panel">
      <h2>Pick your mannequin</h2>
      <p class="hint">Generated from your measurements. Choose the one that looks most like you.</p>
      <div class="mq-pick" id="pick"></div>
    </div>

    <div class="sticky-actions"><button class="btn btn-primary" id="save">Save</button></div>`;

  const fieldsBox = el.querySelector('#fields');
  const drawFields = () => {
    const u = b.unit === 'in' ? 'in' : 'cm';
    fieldsBox.innerHTML = FIELDS.map(([k, label, req]) => `
      <div class="field compact"><label for="m-${k}">${label}${req ? ' *' : ''}</label>
        <div class="unit-input"><input class="input" id="m-${k}" data-k="${k}" type="number" inputmode="decimal" min="0" step="0.5" value="${toUnit(b[k])}"><span>${u}</span></div></div>`).join('') + `
      <div class="field compact"><label for="m-weight">Weight</label>
        <div class="unit-input"><input class="input" id="m-weight" data-k="weight" type="number" inputmode="decimal" min="0" step="0.5" value="${toUnitW(b.weight)}"><span>${b.unit === 'in' ? 'lb' : 'kg'}</span></div></div>`;
  };

  const live = el.querySelector('#live');
  const pick = el.querySelector('#pick');
  const drawFigures = () => {
    live.innerHTML = mannequinSVG(b, {}, { width: 96, guides: true });
    pick.innerHTML = PRESETS.map((p) => `
      <button type="button" class="mq-opt" data-id="${p.id}" aria-pressed="${p.id === presetId}">
        ${mannequinSVG(b, p.v, { width: 78, fill: p.id === presetId ? '#F4D6CC' : '#DCD5EE' })}
        <span>${p.label}</span>
      </button>`).join('');
  };

  const photoBox = el.querySelector('#photoBox');
  const photoFile = el.querySelector('#photoFile');
  const drawPhoto = () => {
    photoBox.innerHTML = photo
      ? `<div class="body-photo"><img src="${blobUrl(photo)}" alt="Your body photo"><span class="lock">On device only</span></div>
         <div class="row"><button class="btn btn-ghost" id="phChange">Replace</button><button class="btn btn-danger" id="phDel">${icons.trash}Remove</button></div>`
      : `<button class="btn btn-soft btn-block" id="phAdd">${icons.plus}Add photo</button>`;
    const add = photoBox.querySelector('#phAdd') || photoBox.querySelector('#phChange');
    add.onclick = () => photoFile.click();
    const del = photoBox.querySelector('#phDel');
    if (del) del.onclick = async () => { if (!confirm('Remove the body photo?')) return; photo = await setBodyPhoto(null); drawPhoto(); };
  };
  photoFile.onchange = async () => {
    const f = photoFile.files[0];
    photoFile.value = '';
    if (!f) return;
    try { photo = await setBodyPhoto(f); drawPhoto(); toast('Photo saved on this device'); } catch (e) { toast('Could not read that photo'); }
  };

  drawFields(); drawFigures(); drawPhoto();

  fieldsBox.addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    const n = parseFloat(e.target.value);
    const ok = Number.isFinite(n) && n > 0;
    if (k === 'weight') b.weight = ok ? (b.unit === 'in' ? n / 2.2046 : n) : null;
    else b[k] = ok ? (b.unit === 'in' ? n * 2.54 : n) : null;
    drawFigures();
  });

  const chipGroup = (id, fn) => {
    const box = el.querySelector(id);
    box.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === btn));
      fn(btn.dataset.v);
    });
  };
  chipGroup('#unit', (u) => { b.unit = u; drawFields(); });
  chipGroup('#frame', (f) => { b.frame = f; drawFigures(); });

  pick.addEventListener('click', (e) => {
    const btn = e.target.closest('.mq-opt');
    if (!btn) return;
    presetId = btn.dataset.id;
    drawFigures();
  });

  el.querySelector('#save').onclick = async () => {
    const h = b.height;
    if (!h || h < 120 || h > 220) { toast('Enter a height between 120 and 220 cm (47–87 in)'); el.querySelector('#m-height').focus(); return; }
    const body = { unit: b.unit, frame: b.frame, weight: b.weight || null };
    for (const [k] of FIELDS) body[k] = b[k] ? Math.round(b[k] * 10) / 10 : null;
    await saveBody(body);
    const p = PRESETS.find((x) => x.id === presetId);
    await saveMannequin({ presetId: p.id, v: p.v });
    toast('Saved');
    location.hash = '#/profile';
  };
}

