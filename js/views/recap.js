// Monthly recap: collage, most / least worn, style breakdown, best-rated outfits,
// missing-piece analysis, and a shareable image card.
import { buildRecap, monthKey, shiftMonth, monthLabel, recapNote, clearDemoMonth } from '../recap.js';
import { drawRecapCard, canvasToBlob, shareOrSave } from '../recap-card.js';
import { getBody, getMannequin } from '../profile.js';
import { presetById } from '../mannequin.js';
import { outfitSVG } from '../outfit-render.js';
import { garmentSVG } from '../garments.js';
import { settings, isDemo } from '../db.js';
import { friendlyError } from '../ai.js';
import { isMock, seedDemoMonth } from '../mock.js';
import { blobUrl } from '../image.js';
import { esc, toast, cap } from '../ui.js';

const fmtDay = (date) => new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const catLabel = (c) => ({ upper: 'Top', lower: 'Bottom', outerwear: 'Outerwear', shoes: 'Shoes', onepiece: 'One-piece', accessory: 'Accessory' }[c] || cap(c));

let lastKey = null; // remembered while the app is open

export async function renderRecap(el) {
  // In the demo, open on last month early in a month so the recap is full.
  let key = lastKey || (isDemo() && new Date().getDate() < 15 ? shiftMonth(monthKey(), -1) : monthKey());
  let alive = true;
  let r = null, note = null, noteBusy = false, noteErr = '';
  const [body, mq] = await Promise.all([getBody(), getMannequin()]);
  const variant = mq ? mq.v || presetById(mq.presetId).v : {};

  const noteKey = () => 'recapNote:' + key;
  const fingerprint = () => `${r.counts.days}|${r.counts.up}|${r.counts.down}|${r.topUpper.map((x) => x.item.id + x.count).join(',')}`;

  async function load() {
    r = await buildRecap(key);
    const saved = await settings.get(noteKey(), null);
    note = saved && saved.fp === fingerprint() ? saved : null;
  }

  async function draw() {
    lastKey = key;
    await load();
    if (!alive) return;
    const isCurrent = key === monthKey();
    el.innerHTML = `
      <div class="page-head"><div><div class="kicker">Monthly recap</div><h1>${esc(monthLabel(key))}</h1></div>
        <div class="month-nav">
          <button class="icon-btn" id="prev" aria-label="Previous month"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
          <button class="icon-btn" id="next" aria-label="Next month" ${isCurrent ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
        </div></div>
      ${isMock() && !isDemo() ? `<div class="banner"><div><strong>Mock mode</strong><span>${r.empty ? 'Fill this month with demo outfits, selfies and ratings.' : 'Demo days can be removed any time.'}</span></div>
        ${r.empty ? '<button class="btn btn-primary" id="seed">Load demo month</button>' : '<button class="btn btn-ghost" id="unseed">Remove demo</button>'}</div>` : ''}
      ${r.empty ? emptyHTML(isCurrent) : bodyHTML()}`;

    el.querySelector('#prev').onclick = () => { key = shiftMonth(key, -1); draw(); };
    el.querySelector('#next').onclick = () => { if (key < monthKey()) { key = shiftMonth(key, 1); draw(); } };
    const seed = el.querySelector('#seed');
    if (seed) seed.onclick = async () => {
      seed.disabled = true;
      const n = await seedDemoMonth(key, (i, t) => { seed.textContent = `Drawing ${i}/${t}…`; });
      toast(n ? `Added ${n} demo days` : 'No free days left in this month');
      if (alive) draw();
    };
    const unseed = el.querySelector('#unseed');
    if (unseed) unseed.onclick = async () => { await clearDemoMonth(); toast('Demo days removed'); if (alive) draw(); };
    if (r.empty) return;

    el.querySelector('#share').onclick = openCard;
    const nb = el.querySelector('#note-btn');
    if (nb) nb.onclick = getNote;
  }

  const emptyHTML = (isCurrent) => `<div class="empty">
      <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="#fff"/><path d="M34 84V58M52 84V40M70 84V64M88 84V50M28 84h66" fill="none" stroke="#B4432A" stroke-width="5" stroke-linecap="round"/></svg>
      <h2>Nothing logged ${isCurrent ? 'yet this month' : 'in ' + esc(monthLabel(key, { month: 'long' }))}</h2>
      <p>Take a mirror selfie in the Daily log and confirm what you wore. Your recap builds itself.</p>
      ${isCurrent ? '<a class="btn btn-primary" href="#/log">Open daily log</a>' : ''}
    </div>`;

  function bodyHTML() {
    const c = r.counts;
    const pct = Math.round((c.days / c.totalDays) * 100);
    const maxTop = r.topUpper[0] ? r.topUpper[0].count : 1;
    return `
      <div class="panel recap-hero">
        ${note ? `<div class="kicker">This month</div><h2>${esc(note.headline)}</h2><p class="hint">${esc(note.note)}</p>`
          : `<h2>Your month at a glance</h2>
             ${noteErr ? `<p class="small err-text">${esc(noteErr)}</p>` : ''}
             <button class="btn btn-soft btn-block" id="note-btn" ${noteBusy ? 'disabled' : ''}>${noteBusy ? '<span class="spinner"></span> Writing…' : 'Write a short note on this month'}</button>`}
        <div class="stat-row">
          <div class="stat"><b>${c.days}</b><span>outfits logged</span></div>
          <div class="stat"><b class="accent">${c.up}</b><span>loved 👍</span></div>
          <div class="stat"><b>${r.neverWorn}</b><span>never worn</span></div>
        </div>
        <div class="progress-line" title="${pct}% of days"><i style="width:${pct}%"></i></div>
        <p class="small muted" style="margin:6px 0 0">${c.days} of ${c.totalDays} days · ${c.photos} photo${c.photos === 1 ? '' : 's'} · ${c.down} 👎</p>
      </div>

      <button class="btn btn-primary btn-block share-btn" id="share">Share as image</button>

      <h2 class="sec-title">Mirror collage</h2>
      ${r.collage.length ? `<div class="collage">${r.collage.map((x) => `<a href="#/log/${x.date}" aria-label="${fmtDay(x.date)}"><img src="${blobUrl(x.photo.thumb)}" alt="" loading="lazy"><span>${+x.date.slice(8)}</span></a>`).join('')}</div>`
        : '<div class="panel"><p class="muted small" style="margin:0">No mirror photos this month.</p></div>'}

      <h2 class="sec-title">Most worn upper-body pieces</h2>
      <div class="panel">
        ${r.topUpper.length ? `<ul class="rank">${r.topUpper.map((x, i) => `<li>
          <span class="rank-n">${i + 1}</span>
          <img src="${blobUrl(x.item.thumb)}" alt="">
          <div class="grow"><b>${esc(x.item.tags.name)}</b><div class="bar"><i style="width:${(x.count / maxTop) * 100}%"></i></div></div>
          <span class="rank-c">${x.count}×</span></li>`).join('')}</ul>`
          : '<p class="muted small" style="margin:0">No upper-body pieces logged yet.</p>'}
      </div>

      <h2 class="sec-title">Least worn</h2>
      <div class="panel">
        <p class="hint">${r.neverWorn ? `${r.neverWorn} piece${r.neverWorn === 1 ? '' : 's'} sat in the closet all month. Give ${r.neverWorn === 1 ? 'it' : 'one'} a try?` : 'You wore every piece at least once. Nice!'}</p>
        <div class="least">${r.leastWorn.map((x) => `<a href="#/item/${x.item.id}"><img src="${blobUrl(x.item.thumb)}" alt=""><b>${esc(x.item.tags.name)}</b><span>${x.count ? x.count + '× worn' : 'Not worn'}</span></a>`).join('')}</div>
      </div>

      <h2 class="sec-title">Style breakdown</h2>
      <div class="panel">
        <div class="mix">${r.styles.map((s) => `<div class="mix-row"><span>${esc(cap(s.style))}</span><div class="bar"><i style="width:${s.percent}%"></i></div><b>${s.percent}%</b></div>`).join('')}</div>
        ${r.colors.length ? `<div class="kicker">Colors you wore most</div><div class="ccols">${r.colors.map((col) => `<span class="ccol"><span class="swatch" style="background:${esc(col.hex)}"></span>${esc(col.name)}</span>`).join('')}</div>` : ''}
      </div>

      <h2 class="sec-title">Best-rated outfits</h2>
      ${r.best.length ? `<div class="best">${r.best.map((b) => `<a class="best-card" href="#/log/${b.outfit.date}">
          <div class="best-fig">${b.photo ? `<img src="${blobUrl(b.photo.thumb)}" alt="">` : outfitSVG(body, variant, b.items, { width: 120 })}</div>
          <div class="best-meta"><b>👍 ${fmtDay(b.outfit.date)}</b><span>${b.items.map((i) => esc(i.tags.name)).join(', ')}</span></div></a>`).join('')}</div>`
        : '<div class="panel"><p class="muted small" style="margin:0">Rate outfits with 👍 in the Daily log to see your favorites here.</p></div>'}

      <h2 class="sec-title">The one missing piece</h2>
      ${missingHTML()}`;
  }

  function missingHTML() {
    const m = r.missing;
    if (!m.top) return '<div class="panel"><p class="muted small" style="margin:0">Your closet already covers the basics. No single piece adds many new outfits.</p></div>';
    const t = m.top;
    return `<div class="panel missing">
        <div class="missing-top">
          <div class="missing-fig">${garmentSVG(t.item, { size: 96 })}</div>
          <div class="grow"><div class="kicker">Add this next</div><h2>${esc(t.item.tags.name)}</h2>
            <p class="missing-gain">+${t.gain} new outfits</p></div>
        </div>
        <p class="hint">${esc(t.why)} You can build ${t.before} outfit${t.before === 1 ? '' : 's'} now, ${t.after} with it.</p>
        ${m.runnersUp.length ? `<div class="kicker">Also good</div><ul class="pieces">${m.runnersUp.map((x) => `<li><span class="mini-fig">${garmentSVG(x.item, { size: 44 })}</span><div class="grow"><b>${esc(x.item.tags.name)}</b><span>${esc(catLabel(x.item.tags.category))} · +${x.gain} outfits</span></div></li>`).join('')}</ul>` : ''}
      </div>`;
  }

  async function getNote() {
    noteBusy = true; noteErr = '';
    redrawHero();
    try {
      const n = await recapNote(r);
      note = { ...n, fp: fingerprint() };
      await settings.set(noteKey(), note);
    } catch (e) {
      console.error(e);
      noteErr = friendlyError(e);
    } finally {
      noteBusy = false;
      if (alive) draw();
    }
  }
  const redrawHero = () => {
    const b = el.querySelector('#note-btn');
    if (b) { b.disabled = true; b.innerHTML = '<span class="spinner"></span> Writing…'; }
  };

  async function openCard() {
    const btn = el.querySelector('#share');
    btn.disabled = true; btn.textContent = 'Making your card…';
    let canvas;
    try { canvas = await drawRecapCard(r, note); } catch (e) { console.error(e); toast('Could not draw the card'); btn.disabled = false; btn.textContent = 'Share as image'; return; }
    btn.disabled = false; btn.textContent = 'Share as image';
    const blob = await canvasToBlob(canvas);
    const name = `outfit-recap-${key}.png`;
    const sheet = document.createElement('div');
    sheet.className = 'sheet-wrap';
    sheet.innerHTML = `<div class="sheet card-sheet" role="dialog" aria-label="Recap card">
        <div class="row-between"><h2>Your recap card</h2><button class="mini" data-x>Close</button></div>
        <img class="card-preview" src="${URL.createObjectURL(blob)}" alt="Recap card for ${esc(monthLabel(key))}">
        <button class="btn btn-primary btn-block" data-share>${navigator.canShare ? 'Share' : 'Save image'}</button>
        <button class="btn btn-ghost btn-block mt" data-save>Download PNG</button>
      </div>`;
    document.body.appendChild(sheet);
    const close = () => { URL.revokeObjectURL(sheet.querySelector('img').src); sheet.remove(); };
    sheet.querySelector('[data-x]').onclick = close;
    sheet.onclick = (e) => { if (e.target === sheet) close(); };
    sheet.querySelector('[data-share]').onclick = async () => {
      const res = await shareOrSave(blob, name);
      if (res === 'saved') toast('Image saved');
    };
    sheet.querySelector('[data-save]').onclick = () => {
      const a = document.createElement('a'); a.href = sheet.querySelector('img').src; a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); toast('Image saved');
    };
  }

  const onChange = () => { if (alive && !noteBusy) draw(); };
  window.addEventListener('log-changed', onChange);
  await draw();
  return () => { alive = false; window.removeEventListener('log-changed', onChange); };
}
