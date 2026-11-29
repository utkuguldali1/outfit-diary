import { icons } from '../ui.js';

const INFO = {
  today: ['Today', 'Daily outfit suggestions based on weather and your style arrive in stage 3.'],
  log: ['Daily log', 'The mirror selfie guide and outfit matching arrive in stage 4.'],
  recap: ['Monthly recap', 'Your monthly collage and stats arrive in stage 5.'],
};

export function renderSoon(el, key) {
  const [title, text] = INFO[key] || ['Coming soon', ''];
  el.innerHTML = `
    <div class="page-head"><div><div class="kicker">Coming soon</div><h1>${title}</h1></div>
      ${key === 'profile' ? `<a class="icon-btn" href="#/settings" aria-label="Settings">${icons.gear}</a>` : ''}</div>
    <div class="panel"><p class="muted" style="margin:0">${text}</p></div>
    ${key === 'profile' ? '<a class="btn btn-ghost btn-block" href="#/settings">Open settings</a>' : ''}`;
}
