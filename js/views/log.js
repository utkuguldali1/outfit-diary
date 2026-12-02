// Daily log: mirror selfie with camera guide -> on-device color match -> confirm -> thumbs up/down.
import { listItems, STATUS } from '../items.js';
import { getBody, getMannequin } from '../profile.js';
import { presetById } from '../mannequin.js';
import { listOutfits, outfitForDate, todayKey } from '../outfits.js';
import { savePhoto, photosForDate, getPhoto, updatePhoto, getReference, setReference, ensureDay, saveDay, confirmWorn, rateDay, listPhotos } from '../log.js';
import { matchPhoto } from '../matcher.js';
import { openCamera, tipsHTML } from '../camera.js';
import { friendlyError } from '../ai.js';
import { isMock, demoSelfie, seedDemo } from '../mock.js';
import { isDemo } from '../db.js';
import { blobUrl } from '../image.js';
import { esc, toast, cap, backHeader } from '../ui.js';

const CATS = [['upper', 'Tops'], ['lower', 'Bottoms'], ['outerwear', 'Outerwear'], ['shoes', 'Shoes'], ['onepiece', 'One-piece'], ['accessory', 'Accessories']];
const fmt = (date, opts) => new Date(date + 'T12:00:00').toLocaleDateString('en-GB', opts);

export async function renderLog(el, dateParam) {
  const date = dateParam || todayKey();
  const isToday = date === todayKey();
  let alive = true;
  let matching = false;
  let matchError = '';
  let editing = false;
  let sel = new Set();
  let mainId = null;

  let items = [], day = null, photos = [], ref = null, body = null, variant = {};
  const load = async () => {
    const [all, d, ph, r, b, mq] = await Promise.all([listItems(), outfitForDate(date), photosForDate(date), getReference(), getBody(), getMannequin()]);
    items = all.filter((i) => i.status === STATUS.CONFIRMED && i.tags);
    day = d; photos = ph; ref = r; body = b;
    variant = mq ? mq.v || presetById(mq.presetId).v : {};
    if (!mainId || !photos.some((p) => p.id === mainId)) mainId = (day && day.photoId) || (photos[0] && photos[0].id) || null;
  };
  await load();
  const byId = (id) => items.find((i) => i.id === id);

  el.innerHTML = `
    ${isToday
      ? `<div class="page-head"><div><div class="kicker">${fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })}</div><h1>Daily log</h1></div></div>`
      : backHeader(fmt(date, { weekday: 'long', day: 'numeric', month: 'long' }), '#/log')}
    <div id="mock"></div>
    <div id="shot"></div>
    <div id="match"></div>
    <div id="rate"></div>
    <div id="hist"></div>`;

  // ---------- Mock ----------
  if (isMock()) {
    el.querySelector('#mock').innerHTML = `<div class="banner"><div><strong>${isDemo() ? 'Demo' : 'Mock mode'}</strong><span>${isDemo() ? 'No camera needed: try a sample selfie below (normal, too dark, feet cut off).' : 'Try fake selfies: normal, too dark, or feet cut off.'}</span></div></div>`;
  }

  // ---------- Photo ----------
  const drawShot = () => {
    const box = el.querySelector('#shot');
    const demoBtns = isMock() ? `<div class="wrap-chips demo-row"><span class="small muted">Demo selfie:</span>
        <button class="chip chip-sm" data-demo="ok">Normal</button><button class="chip chip-sm" data-demo="dark">Too dark</button><button class="chip chip-sm" data-demo="cut">Feet cut off</button></div>` : '';
    if (!photos.length) {
      box.innerHTML = `<div class="panel">
        <h2>${isToday ? "Today's mirror selfie" : 'Add a mirror selfie'}</h2>
        <p class="hint">${ref ? 'Line up with the faint ghost of your reference photo.' : 'Your first photo becomes the reference for the same framing every day.'}</p>
        ${tipsHTML()}
        <button class="btn btn-primary btn-block" id="cam">Open camera guide</button>
        ${demoBtns}
      </div>`;
    } else {
      const main = photos.find((p) => p.id === mainId) || photos[0];
      const warn = photoWarnings(main);
      const isRef = ref && ref.id === main.id;
      box.innerHTML = `<div class="photo-lg log-photo">
          <img src="${blobUrl(main.image)}" alt="Mirror selfie">
          ${isRef ? '<span class="ref-tag">Reference</span>' : ''}
        </div>
        ${warn.length ? `<div class="banner warn log-warn"><div>${warn.map((w) => `<strong>${esc(w[0])}</strong><span>${esc(w[1])}</span>`).join('')}</div><button class="btn btn-primary" id="retake">Retake</button></div>` : ''}
        ${photos.length > 1 ? `<div class="strip">${photos.map((p) => `<button class="strip-it" data-ph="${p.id}" aria-pressed="${p.id === main.id}"><img src="${blobUrl(p.thumb)}" alt=""></button>`).join('')}</div>` : ''}
        <div class="row photo-actions">
          <button class="btn btn-ghost" id="cam">Add photo</button>
          ${isRef ? '' : '<button class="btn btn-ghost" id="mkref">Use as reference</button>'}
        </div>
        ${demoBtns}
        <p class="small muted keep-note">${photos.length > 1 ? 'All ' + photos.length + ' photos of this day are kept.' : 'Every photo you take is kept.'}</p>`;
      box.querySelectorAll('[data-ph]').forEach((b) => { b.onclick = () => { mainId = b.dataset.ph; drawShot(); }; });
      const mk = box.querySelector('#mkref');
      if (mk) mk.onclick = async () => { await setReference(main.id); ref = main; toast('Saved as your framing reference'); drawShot(); };
      const rt = box.querySelector('#retake');
      if (rt) rt.onclick = takePhoto;
    }
    box.querySelector('#cam').onclick = takePhoto;
    box.querySelectorAll('[data-demo]').forEach((b) => { b.onclick = () => addDemo(b.dataset.demo); });
  };

  const photoWarnings = (p) => {
    const w = [];
    if (p.quality && p.quality.tooDark) w.push(['Photo is too dark', 'Turn on a light or face the window, then retake.']);
    else if (p.framing && (p.framing.lighting === 'dark' || p.framing.lighting === 'dim')) w.push(['Lighting is dim', 'Colors may look off. More light next time helps.']);
    if (p.quality && p.quality.tooBright) w.push(['Too much light behind you', 'Avoid standing with the window behind you.']);
    if (p.framing && p.framing.person === false) w.push(['No one found in the photo', 'Stand inside the outline with your whole body in view.']);
    else if (p.framing && (p.framing.fullBody === false || (p.framing.cutOff || []).length)) {
      const parts = (p.framing.cutOff || []).join(' and ') || 'part of your body';
      w.push([`Body cut off: ${parts}`, 'Step back until your head and feet touch the lines.']);
    }
    return w;
  };

  async function takePhoto() {
    const res = await openCamera({ reference: ref, body, variant, firstTime: !ref });
    if (!res || !alive) return;
    await addPhoto(res.blob, res.source);
  }

  async function addDemo(kind) {
    if (!items.length) { await seedDemo(); await load(); toast('Demo closet added'); }
    let picks = (day && day.itemIds || []).map(byId).filter(Boolean);
    if (!picks.length) {
      const first = (c) => items.find((i) => i.tags.category === c);
      picks = [first('upper'), first('lower'), first('shoes')].filter(Boolean);
    }
    const blob = await demoSelfie(picks, { body, variant, kind });
    await addPhoto(blob, 'demo-' + kind);
  }

  async function addPhoto(blob, source) {
    const rec = await savePhoto(blob, { date, source });
    const wasFirstRef = !ref;
    await load();
    mainId = rec.id;
    if (wasFirstRef) toast('First photo saved as your reference');
    drawAll();
    // Already logged: still check the light of the new photo.
    runMatch(rec, { framingOnly: !!(day && day.status === 'worn') });
  }

  // ---------- Matching ----------
  async function runMatch(photo, { framingOnly = false } = {}) {
    if (matching) return;
    if (!items.length) { matchError = 'Add and confirm some clothes in your closet first.'; drawMatch(); return; }
    matching = !framingOnly; matchError = '';
    drawMatch();
    try {
      const d = await ensureDay(date);
      const res = await matchPhoto(photo.image, items, d.status === 'worn' ? [] : d.itemIds || [], { mockHint: photo.source || '' });
      const fresh = await getPhoto(photo.id);
      if (fresh) { fresh.framing = res.framing; await updatePhoto(fresh); }
      if (framingOnly) return;
      d.match = { ...res, photoId: photo.id };
      await saveDay(d);
      sel = new Set(res.matches.filter((m) => m.confidence !== 'low').map((m) => m.itemId));
    } catch (e) {
      console.error(e);
      if (!framingOnly) matchError = friendlyError(e);
    } finally {
      matching = false;
      if (alive) { await load(); drawAll(); }
    }
  }

  const pieceRow = (it, { toggle = false, conf = '', seen = '' } = {}) => `<li>
      <img src="${blobUrl(it.thumb)}" alt="">
      <div class="grow"><b>${esc(it.tags.name)}</b><span>${esc(cap(it.tags.category === 'onepiece' ? 'one-piece' : it.tags.category))}${conf === 'low' ? ' · not sure' : ''}${seen ? ' · saw “' + esc(seen) + '”' : ''}</span></div>
      ${toggle ? `<button type="button" class="mini tick" data-tog="${it.id}" aria-pressed="${sel.has(it.id)}" aria-label="Wore this">${sel.has(it.id) ? '✓' : '+'}</button>` : ''}
    </li>`;

  const drawMatch = () => {
    const box = el.querySelector('#match');
    if (matching) {
      box.innerHTML = `<div class="panel look-wait"><span class="spinner" style="color:var(--accent)"></span><span>Looking for your pieces…</span></div>`;
      return;
    }
    const worn = day && day.status === 'worn';
    if (worn && !editing) {
      const pieces = day.itemIds.map(byId).filter(Boolean);
      box.innerHTML = `<div class="panel">
        <div class="row-between"><div><div class="kicker"><span class="ok-tag">✓ Logged</span></div><h2>What you wore</h2></div>
          <button class="mini" id="edit">Edit</button></div>
        <ul class="pieces">${pieces.map((it) => pieceRow(it)).join('') || '<li class="muted small">No pieces picked.</li>'}</ul>
      </div>`;
      box.querySelector('#edit').onclick = () => { editing = true; sel = new Set(day.itemIds); drawMatch(); };
      return;
    }
    const m = day && day.match;
    const planned = day && day.status !== 'worn' ? (day.itemIds || []).map(byId).filter(Boolean) : [];
    if (!m && !editing) {
      if (!photos.length) {
        box.innerHTML = planned.length ? `<div class="panel">
          <div class="kicker">Planned on Today</div><h2>${esc(day.title || 'Your outfit')}</h2>
          <ul class="pieces">${planned.map((it) => pieceRow(it)).join('')}</ul>
          <button class="btn btn-ghost btn-block mt" id="noPhoto">I wore this (no photo)</button></div>` : '';
        const np = box.querySelector('#noPhoto');
        if (np) np.onclick = async () => { await confirmWorn(date, planned.map((i) => i.id)); await load(); drawAll(); toast('Logged. Rate it below.'); };
        return;
      }
      box.innerHTML = `<div class="panel">
        <h2>Match your pieces</h2>
        ${matchError ? `<p class="hint err-text">${esc(matchError)}</p>` : '<p class="hint">Find your clothes in the photo by color.</p>'}
        <div class="row"><button class="btn btn-ghost" id="manual">Pick myself</button><button class="btn btn-primary" id="retry">${matchError ? 'Try again' : 'Match now'}</button></div>
      </div>`;
      box.querySelector('#retry').onclick = () => { const p = photos.find((x) => x.id === mainId) || photos[0]; runMatch(p); };
      box.querySelector('#manual').onclick = () => { editing = true; sel = new Set(planned.map((i) => i.id)); drawMatch(); };
      return;
    }
    // Confirm / edit list
    const listed = new Map();
    if (m && !worn) for (const x of m.matches) if (byId(x.itemId)) listed.set(x.itemId, x);
    for (const id of sel) if (!listed.has(id) && byId(id)) listed.set(id, { itemId: id });
    const rows = [...listed.values()].map((x) => pieceRow(byId(x.itemId), { toggle: true, conf: x.confidence, seen: x.seen }));
    box.innerHTML = `<div class="panel">
      <div class="kicker">${editing ? 'Edit' : 'Found'}</div>
      <h2>Is this what you wore?</h2>
      ${m && m.message && !editing ? `<p class="hint">${esc(m.message)}</p>` : '<p class="hint">Tap ✓ to keep or remove a piece.</p>'}
      <ul class="pieces">${rows.join('') || '<li class="muted small">No pieces yet. Add them below.</li>'}</ul>
      ${m && m.unmatched && m.unmatched.length && !editing ? `<p class="small muted unmatched">Not in your closet: ${m.unmatched.map((u) => esc(u.description)).join(', ')} · <a href="#/wardrobe">Add to closet</a></p>` : ''}
      <button class="btn btn-ghost btn-block mt" id="add">+ Add a piece</button>
      <button class="btn btn-primary btn-block mt" id="ok" ${sel.size ? '' : 'disabled'}>Confirm outfit (${sel.size})</button>
      ${editing && worn ? '<button class="link-btn small center" id="cancel">Cancel</button>' : ''}
    </div>`;
    box.querySelectorAll('[data-tog]').forEach((b) => {
      b.onclick = () => { const id = b.dataset.tog; if (sel.has(id)) sel.delete(id); else sel.add(id); drawMatch(); };
    });
    box.querySelector('#add').onclick = () => openPicker();
    box.querySelector('#ok').onclick = async () => {
      await confirmWorn(date, [...sel]);
      editing = false;
      await load(); drawAll();
      toast('Outfit logged. How did it feel?');
      el.querySelector('#rate').scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    const cc = box.querySelector('#cancel');
    if (cc) cc.onclick = () => { editing = false; drawMatch(); };
  };

  // Bottom sheet to add pieces by hand.
  function openPicker() {
    let cat = 'upper';
    const sheet = document.createElement('div');
    sheet.className = 'sheet-wrap';
    sheet.innerHTML = `<div class="sheet" role="dialog" aria-label="Add pieces">
      <div class="row-between"><h2>Add pieces</h2><button class="mini" data-x>Done</button></div>
      <div class="wrap-chips sheet-cats">${CATS.filter(([c]) => items.some((i) => i.tags.category === c)).map(([c, l]) => `<button class="chip chip-sm" data-cat="${c}">${l}</button>`).join('')}</div>
      <div class="pick-grid"></div></div>`;
    document.body.appendChild(sheet);
    const grid = sheet.querySelector('.pick-grid');
    const draw = () => {
      sheet.querySelectorAll('[data-cat]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === cat)));
      grid.innerHTML = items.filter((i) => i.tags.category === cat).map((i) => `<button class="pick" data-id="${i.id}" aria-pressed="${sel.has(i.id)}"><img src="${blobUrl(i.thumb)}" alt=""><span>${esc(i.tags.name)}</span></button>`).join('') || '<p class="muted small">Nothing here.</p>';
      grid.querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => { const id = b.dataset.id; if (sel.has(id)) sel.delete(id); else sel.add(id); draw(); }; });
    };
    if (!items.some((i) => i.tags.category === cat) && items[0]) cat = items[0].tags.category;
    sheet.querySelectorAll('[data-cat]').forEach((b) => { b.onclick = () => { cat = b.dataset.cat; draw(); }; });
    const close = () => { sheet.remove(); drawMatch(); };
    sheet.querySelector('[data-x]').onclick = close;
    sheet.onclick = (e) => { if (e.target === sheet) close(); };
    if (!editing && !(day && day.match)) editing = true;
    draw();
  }

  // ---------- Rating ----------
  const drawRate = () => {
    const box = el.querySelector('#rate');
    if (!day || day.status !== 'worn' || editing) { box.innerHTML = ''; return; }
    const r = day.rating;
    box.innerHTML = `<div class="panel rate">
      <h2>How did this outfit feel?</h2>
      <p class="hint">Your ratings are used to pick better outfits.</p>
      <div class="row">
        <button class="rate-btn" data-r="1" aria-pressed="${r === 1}" aria-label="Thumbs up">👍<span>Loved it</span></button>
        <button class="rate-btn" data-r="-1" aria-pressed="${r === -1}" aria-label="Thumbs down">👎<span>Not really</span></button>
      </div></div>`;
    box.querySelectorAll('[data-r]').forEach((b) => {
      b.onclick = async () => {
        const v = +b.dataset.r;
        await rateDay(date, day.rating === v ? null : v);
        await load(); drawRate(); drawHist();
        if (day.rating) toast(day.rating === 1 ? 'Noted. More looks like this.' : 'Noted. Suggestions will steer away from this combo.');
      };
    });
  };

  // ---------- History ----------
  const drawHist = async () => {
    const box = el.querySelector('#hist');
    if (!isToday) { box.innerHTML = ''; return; }
    const [outfits, allPhotos] = await Promise.all([listOutfits(), listPhotos()]);
    const thumbOf = {};
    for (const p of allPhotos) if (!thumbOf[p.date]) thumbOf[p.date] = p;
    const days = outfits.filter((o) => o.date !== date && (o.status === 'worn' || thumbOf[o.date]));
    if (!alive) return;
    if (!days.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<h2 class="sec-title">Past days</h2><ul class="hist">${days.slice(0, 60).map((o) => {
      const p = (o.photoId && allPhotos.find((x) => x.id === o.photoId)) || thumbOf[o.date];
      return `<li><a href="#/log/${o.date}">
        ${p ? `<img src="${blobUrl(p.thumb)}" alt="">` : '<span class="hist-ph"></span>'}
        <div class="grow"><b>${fmt(o.date, { weekday: 'short', day: 'numeric', month: 'short' })}</b>
        <span>${o.status === 'worn' ? `${o.itemIds.length} piece${o.itemIds.length === 1 ? '' : 's'}` : 'Not confirmed'}</span></div>
        <span class="hist-r" aria-label="rating">${o.rating === 1 ? '👍' : o.rating === -1 ? '👎' : ''}</span></a></li>`;
    }).join('')}</ul>`;
  };

  const drawAll = () => { drawShot(); drawMatch(); drawRate(); drawHist(); };
  drawAll();

  // A photo saved but never matched (e.g. the app was closed): match it now.
  if (photos.length && day && day.status !== 'worn' && !day.match) {
    const p = photos.find((x) => x.id === mainId) || photos[0];
    runMatch(p);
  }

  return () => { alive = false; };
}
