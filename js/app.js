import { requestPersistence, isDemo } from './db.js';
import { resumeQueue } from './items.js';
import { renderWardrobe } from './views/wardrobe.js';
import { renderReview } from './views/review.js';
import { renderItem } from './views/item.js';
import { renderSettings } from './views/settings.js';
import { renderSoon } from './views/soon.js';
import { renderProfile } from './views/profile.js';
import { renderBody } from './views/body.js';
import { renderStyle } from './views/style.js';
import { renderToday } from './views/today.js';
import { renderLog } from './views/log.js';
import { renderRecap } from './views/recap.js';

const routes = [
  [/^\/wardrobe$/, renderWardrobe, 'wardrobe'],
  [/^\/review$/, renderReview, 'wardrobe'],
  [/^\/item\/([\w-]+)$/, renderItem, 'wardrobe'],
  [/^\/settings$/, renderSettings, 'profile'],
  [/^\/profile$/, renderProfile, 'profile'],
  [/^\/profile\/body$/, renderBody, 'profile'],
  [/^\/profile\/style$/, renderStyle, 'profile'],
  [/^\/today$/, renderToday, 'today'],
  [/^\/log$/, renderLog, 'log'],
  [/^\/log\/(\d{4}-\d{2}-\d{2})$/, renderLog, 'log'],
  [/^\/recap$/, renderRecap, 'recap'],
];

const view = document.getElementById('view');
let cleanup = null;

async function route() {
  const path = (location.hash || '#/today').slice(1);
  let match = null;
  for (const [re, fn, tab] of routes) {
    const m = path.match(re);
    if (m) { match = { fn, tab: tab || m[1], params: m.slice(1) }; break; }
  }
  if (!match) { location.hash = '#/today'; return; }
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  document.querySelectorAll('#tabbar a').forEach((a) => {
    if (a.dataset.tab === match.tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  view.innerHTML = '';
  window.scrollTo(0, 0);
  try {
    cleanup = await match.fn(view, ...match.params);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="soon"><h1>Something went wrong</h1><p>${String(e.message || e)}</p></div>`;
  }
}

if (isDemo()) {
  const { ensureDemo, demoBar, demoLoading } = await import('./demo.js');
  demoBar();
  const ui = demoLoading();
  try { await ensureDemo(ui.update); } catch (e) { console.error('Demo setup failed', e); }
  ui.done();
}

const { repairStoredPhotos } = await import('./repair.js');
await repairStoredPhotos();
window.addEventListener('hashchange', route);
route();
requestPersistence();
resumeQueue();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW failed', e));
}
