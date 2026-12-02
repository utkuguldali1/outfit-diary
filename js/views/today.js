// Today: weather + Claude outfit suggestion on the mannequin, refined by chat.
import { listItems, STATUS } from '../items.js';
import { getBody, getMannequin, getStyle, getQuiz } from '../profile.js';
import { presetById } from '../mannequin.js';
import { outfitSVG } from '../outfit-render.js';
import { getWeather, describe, searchCity, setLocation, locate } from '../weather.js';
import { stylistTurn } from '../stylist.js';
import { listOutfits, saveDayOutfit, outfitForDate, todayKey, getSession, saveSession, clearSession } from '../outfits.js';
import { friendlyError } from '../claude.js';
import { settings } from '../db.js';
import { isMock, seedDemo } from '../mock.js';
import { blobUrl } from '../image.js';
import { esc, toast, cap } from '../ui.js';

const QUICK = ['Something warmer', 'Lighter, please', 'More casual', 'Dressier', 'Different shoes'];

export async function renderToday(el) {
  let alive = true;
  let busy = false;
  let weather = null;
  let wxError = '';
  let session = (await getSession()) || { log: [], excluded: [], kept: [] };

  el.innerHTML = `
    <div class="page-head"><div><div class="kicker">${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</div><h1>Today</h1></div></div>
    <div id="mock"></div>
    <div id="wx"></div>
    <div id="setup"></div>
    <div id="look"></div>
    <div id="chat"></div>`;

  const ctx = async () => {
    const [all, body, mq, style, quiz, history, apiKey] = await Promise.all([
      listItems(), getBody(), getMannequin(), getStyle(), getQuiz(), listOutfits(), settings.get('apiKey'),
    ]);
    const items = all.filter((i) => i.status === STATUS.CONFIRMED && i.tags);
    return { items, body, mq, style, quiz, history: history.filter((o) => o.date !== todayKey()), apiKey };
  };
  let c = await ctx();

  // ---------- Mock banner ----------
  if (isMock()) {
    el.querySelector('#mock').innerHTML = `<div class="banner"><div><strong>Mock mode</strong><span>Claude answers are fake. Open with ?mock=0 to turn off.</span></div>
      ${c.items.some((i) => i.demo) ? '' : '<button class="btn btn-soft" id="seed">Demo closet</button>'}</div>`;
    const seed = el.querySelector('#seed');
    if (seed) seed.onclick = async () => { seed.disabled = true; await seedDemo(); seed.remove(); c = await ctx(); toast('Demo closet added'); drawAll(); autoStart(); };
  }

  // ---------- Weather ----------
  const drawWeather = () => {
    const box = el.querySelector('#wx');
    if (!weather) {
      box.innerHTML = wxError
        ? `<div class="panel wx"><div class="grow"><strong>No weather yet</strong><p class="small muted" style="margin:4px 0 10px">${esc(wxError)}</p>
            <form class="row" id="cityForm"><input class="input" id="city" placeholder="Type your city" autocomplete="off"><button class="btn btn-soft" style="flex:none">Find</button></form>
            <div id="cities" class="wrap-chips" style="margin-top:8px"></div></div></div>`
        : '<div class="panel wx"><span class="spinner" style="color:var(--accent)"></span><span class="muted">Checking the weather…</span></div>';
      bindCity(box);
      return;
    }
    const d = describe(weather.now.code);
    const p = weather.parts || {};
    const part = (n, x) => (x ? `<div><span>${n}</span><b>${x.temp}°</b><i>${x.rain}%</i></div>` : '');
    box.innerHTML = `<div class="panel wx">
      <div class="wx-main"><span class="wx-icon" aria-hidden="true">${d.icon}</span>
        <div class="grow"><div class="wx-temp">${weather.now.temp}°<small> feels ${weather.now.feels}°</small></div>
        <div class="small muted">${d.label} · ${weather.day.min}° to ${weather.day.max}° · rain ${weather.day.rainChance}%</div></div>
        <button class="link-btn" id="place" aria-label="Change location">${esc(weather.place || 'Location')}${weather.stale ? ' · offline' : ''}</button></div>
      <div class="wx-parts">${part('Morning', p.morning)}${part('Afternoon', p.afternoon)}${part('Evening', p.evening)}</div>
      <div id="placeBox" hidden>
        <form class="row" id="cityForm" style="margin-top:12px"><input class="input" id="city" placeholder="Type a city" autocomplete="off"><button class="btn btn-soft" style="flex:none">Find</button></form>
        <div id="cities" class="wrap-chips" style="margin-top:8px"><button type="button" class="chip chip-sm" id="gps">Use my location</button></div>
      </div></div>`;
    box.querySelector('#place').onclick = () => { const pb = box.querySelector('#placeBox'); pb.hidden = !pb.hidden; };
    bindCity(box);
  };

  const bindCity = (box) => {
    const form = box.querySelector('#cityForm');
    if (!form) return;
    const list = box.querySelector('#cities');
    const gps = box.querySelector('#gps');
    if (gps) gps.onclick = async () => { try { await setLocation(await locate()); await loadWeather(true); } catch (e) { toast(e.message); } };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const q = box.querySelector('#city').value.trim();
      if (!q) return;
      try {
        const found = await searchCity(q);
        if (!found.length) { list.innerHTML = '<span class="small muted">No match. Try another spelling.</span>'; return; }
        list.innerHTML = found.map((f, i) => `<button type="button" class="chip chip-sm" data-i="${i}">${esc(f.name)}</button>`).join('');
        list.querySelectorAll('[data-i]').forEach((b) => { b.onclick = async () => { await setLocation(found[+b.dataset.i]); await loadWeather(true); autoStart(); }; });
      } catch (err) { toast(err.message); }
    };
  };

  const loadWeather = async (force = false) => {
    try { weather = await getWeather({ force }); wxError = ''; } catch (e) { weather = null; wxError = e.message + ' Type your city instead.'; }
    if (alive) drawWeather();
  };

  // ---------- Setup checks ----------
  const missing = () => {
    const has = (cat) => c.items.some((i) => i.tags.category === cat);
    const out = [];
    if (!c.apiKey && !isMock()) out.push(['Add your Claude API key', 'Needed for suggestions', '#/settings', 'Settings']);
    if (!(has('onepiece') || (has('upper') && has('lower')))) out.push(['Add a few clothes first', 'At least one top and one bottom, confirmed', '#/wardrobe', 'Closet']);
    return out;
  };
  const drawSetup = () => {
    const m = missing();
    const tips = [];
    if (!c.mq) tips.push('<a href="#/profile/body">Pick a mannequin</a> to see outfits on your shape.');
    if (!c.style) tips.push('<a href="#/profile/style">Build your style profile</a> for better picks.');
    el.querySelector('#setup').innerHTML = m.map(([t, s, href, b]) => `<div class="banner warn"><div><strong>${t}</strong><span>${s}</span></div><a class="btn btn-primary" href="${href}">${b}</a></div>`).join('')
      + (tips.length && !m.length ? `<p class="small muted setup-tip">${tips.join(' ')}</p>` : '');
  };

  // ---------- Suggestion ----------
  const byId = (id) => c.items.find((i) => i.id === id);

  const drawLook = async () => {
    const box = el.querySelector('#look');
    const saved = await outfitForDate(todayKey());
    if (busy) {
      box.innerHTML = `<div class="panel look-wait"><span class="spinner" style="color:var(--accent)"></span><span>Claude is putting an outfit together…</span></div>`;
      return;
    }
    if (session.question) {
      const q = session.question;
      box.innerHTML = `<div class="panel ask"><div class="kicker">Quick question</div><h2>${esc(q.text)}</h2>
        <div class="quiz-opts">${q.options.map((o) => `<button type="button" class="quiz-opt" data-a="${esc(o)}">${esc(o)}</button>`).join('')}</div></div>`;
      box.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => send(b.dataset.a); });
      return;
    }
    if (!session.outfit) {
      box.innerHTML = missing().length ? '' : `<button class="btn btn-primary btn-block" id="go">Suggest today's outfit</button>`;
      const go = box.querySelector('#go');
      if (go) go.onclick = () => send('');
      return;
    }
    const o = session.outfit;
    const pieces = o.itemIds.map(byId).filter(Boolean);
    const isSaved = saved && saved.itemIds.length && same(saved.itemIds, o.itemIds);
    const preset = c.mq ? presetById(c.mq.presetId) : null;
    box.innerHTML = `<div class="panel look">
      <div class="look-top">
        <div class="look-fig">${outfitSVG(c.body, c.mq ? c.mq.v || preset.v : {}, pieces, { width: 150 })}</div>
        <div class="grow">
          <div class="kicker">${isSaved ? '<span class="ok-tag">✓ Today\'s outfit</span>' : 'Suggestion'}</div>
          <h2>${esc(o.title || 'Today\'s look')}</h2>
          <p class="small look-reason">${esc(o.reason || '')}</p>
          ${o.tip ? `<p class="small muted look-tip">💡 ${esc(o.tip)}</p>` : ''}
        </div>
      </div>
      <ul class="pieces">${pieces.map((it) => {
        const kept = (session.kept || []).includes(it.id);
        return `<li><img src="${blobUrl(it.thumb)}" alt=""><div class="grow"><b>${esc(it.tags.name)}</b><span>${esc(cap(it.tags.category === 'onepiece' ? 'one-piece' : it.tags.category))}</span></div>
          <button type="button" class="mini" data-keep="${it.id}" aria-pressed="${kept}">${kept ? 'Kept' : 'Keep'}</button>
          <button type="button" class="mini" data-swap="${it.id}">Swap</button></li>`;
      }).join('')}</ul>
      ${session.excluded.length ? `<p class="small muted pool">Pool: ${c.items.length - session.excluded.length} of ${c.items.length} pieces · <button class="link-btn" id="resetPool">Reset</button></p>` : ''}
    </div>
    <div class="row look-actions">
      <button class="btn btn-ghost" id="again">Another idea</button>
      ${isSaved ? `<a class="btn btn-soft" href="#/log">${saved.status === 'worn' ? 'See your log' : 'Log it with a selfie'}</a>` : '<button class="btn btn-primary" id="wear">Wear this</button>'}
    </div>`;
    box.querySelectorAll('[data-keep]').forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.keep;
        session.kept = session.kept.includes(id) ? session.kept.filter((x) => x !== id) : [...session.kept, id];
        await saveSession(session); drawLook();
      };
    });
    box.querySelectorAll('[data-swap]').forEach((b) => {
      b.onclick = () => {
        const it = byId(b.dataset.swap);
        session.excluded.push(it.id);
        session.kept = session.kept.filter((x) => x !== it.id);
        send(`Swap the ${it.tags.name}.`);
      };
    });
    const rp = box.querySelector('#resetPool');
    if (rp) rp.onclick = async () => { session.excluded = []; await saveSession(session); drawLook(); toast('All pieces are back in the pool'); };
    box.querySelector('#again').onclick = () => send('Show me a different idea.');
    const wear = box.querySelector('#wear');
    if (wear) wear.onclick = async () => {
      await saveDayOutfit({ itemIds: o.itemIds, title: o.title, reason: o.reason, weather });
      toast('Saved as today\'s outfit');
      drawLook();
    };
  };

  // ---------- Chat ----------
  const drawChat = () => {
    const box = el.querySelector('#chat');
    if (missing().length || (!session.outfit && !session.question)) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="panel chat">
      <div class="bubbles">${(session.log || []).slice(-8).map((m) => `<div class="bubble ${m.who}">${esc(m.text)}</div>`).join('')}</div>
      <div class="chips quick">${QUICK.map((q) => `<button type="button" class="chip chip-sm" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <form class="row" id="say"><input class="input" id="msg" placeholder="Tell Claude what to change…" autocomplete="off" enterkeyhint="send"><button class="btn btn-primary" style="flex:none" aria-label="Send">Send</button></form>
      <button class="link-btn small" id="restart">Start over</button>
    </div>`;
    box.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => send(b.dataset.q); });
    box.querySelector('#say').onsubmit = (e) => { e.preventDefault(); const v = box.querySelector('#msg').value.trim(); if (v) send(v); };
    box.querySelector('#restart').onclick = async () => { session = { log: [], excluded: [], kept: [] }; await clearSession(); send(''); };
    const bub = box.querySelector('.bubbles');
    bub.scrollTop = bub.scrollHeight;
  };

  const drawAll = () => { drawSetup(); drawLook(); drawChat(); };

  async function send(text) {
    if (busy || missing().length) return;
    busy = true;
    drawLook();
    try {
      if (!weather) await loadWeather();
      c = await ctx();
      session = await stylistTurn(session, { ...c, weather, userText: text });
      await saveSession(session);
    } catch (e) {
      console.error(e);
      // Drop the unanswered user turn so the conversation stays valid.
      if (session.messages && session.messages.length && session.messages[session.messages.length - 1].role === 'user') session.messages.pop();
      if (session.messages && !session.messages.length) session.messages = null;
      toast(friendlyError(e), 5000);
    } finally {
      busy = false;
      if (alive) { drawAll(); el.querySelector('#look').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }
  }

  // Start automatically once per day when everything is ready.
  async function autoStart() {
    if (!session.outfit && !session.question && !busy && !missing().length && weather && !((await outfitForDate(todayKey())) || { itemIds: [] }).itemIds.length) send('');
  }

  drawWeather();
  drawAll();
  // Show today's saved outfit if the session was cleared but an outfit exists.
  if (!session.outfit) {
    const saved = await outfitForDate(todayKey());
    if (saved && saved.itemIds.length) { session.outfit = { itemIds: saved.itemIds, title: saved.title, reason: saved.reason, tip: '' }; drawAll(); }
  }
  await loadWeather();
  if (alive) autoStart();

  const onItems = async () => { c = await ctx(); if (alive && !busy) drawAll(); };
  window.addEventListener('items-changed', onItems);
  return () => { alive = false; window.removeEventListener('items-changed', onItems); };
}

const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
