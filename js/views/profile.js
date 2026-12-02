// "Me" tab: overview of body, mannequin and style profile.
import { getBody, getMannequin, getStyle, listInspo, getQuiz, inputsKey } from '../profile.js';
import { mannequinSVG, presetById } from '../mannequin.js';
import { esc, icons, cap } from '../ui.js';

export async function renderProfile(el) {
  const [body, mq, style, inspo, quiz] = await Promise.all([getBody(), getMannequin(), getStyle(), listInspo(), getQuiz()]);
  const preset = mq ? presetById(mq.presetId) : null;
  const unit = (body && body.unit) || 'cm';
  const fmt = (cm) => (cm ? (unit === 'in' ? `${Math.round(cm / 2.54)}″` : `${Math.round(cm)}`) : '–');

  const bodyCard = body && mq ? `
    <a class="panel profile-card" href="#/profile/body">
      <div class="mq-mini">${mannequinSVG(body, mq.v, { width: 70 })}</div>
      <div class="grow">
        <div class="kicker">Body · ${esc(preset.label)}</div>
        <h2>Your mannequin</h2>
        <dl class="kv">
          <dt>Height</dt><dd>${fmt(body.height)}${unit === 'cm' ? ' cm' : ''}</dd>
          <dt>Chest · Waist · Hips</dt><dd>${fmt(body.chest)} · ${fmt(body.waist)} · ${fmt(body.hips)}</dd>
        </dl>
        <span class="link-more">Edit body</span>
      </div>
    </a>` : `
    <div class="panel setup-card">
      <div class="mq-mini ghost">${mannequinSVG({}, {}, { width: 60, fill: '#EFEBF7' })}</div>
      <div class="grow"><h2>Set up your body</h2><p class="hint">A few measurements give you a mannequin to dress in daily suggestions. They stay on this phone.</p>
      <a class="btn btn-primary" href="#/profile/body">Start</a></div>
    </div>`;

  const stale = style && style.inputsKey !== inputsKey(inspo, quiz);
  const styleCard = style ? `
    <a class="panel style-card" href="#/profile/style">
      <div class="kicker">Style profile${stale ? ' · <span class="accent">inputs changed</span>' : ''}</div>
      <p class="style-summary">${esc(style.summary)}</p>
      ${styleBlocks(style)}
      <span class="link-more">Edit style</span>
    </a>` : `
    <div class="panel setup-card">
      <div class="grow"><h2>Build your style profile</h2><p class="hint">Upload 10 to 20 Pinterest screenshots and answer 5 quick questions. Your style is summed up on this phone.</p>
      <a class="btn btn-primary" href="#/profile/style">Start</a></div>
    </div>`;

  el.innerHTML = `
    <div class="page-head"><div><div class="kicker">Profile</div><h1>Me</h1></div>
      <a class="icon-btn" href="#/settings" aria-label="Settings">${icons.gear}</a></div>
    ${bodyCard}
    ${styleCard}
    <a class="btn btn-ghost btn-block" href="#/settings">Settings</a>`;
}

// Shared by the overview and the style page.
export function styleBlocks(s) {
  const palette = s.palette.map((c) => `<span class="pal" style="background:${esc(c.hex)}" title="${esc(c.name)}"></span>`).join('');
  const mix = s.styleMix.map((m) => `<div class="mix-row"><span>${esc(cap(m.style))}</span><div class="bar"><i style="width:${m.percent}%"></i></div><b>${m.percent}%</b></div>`).join('');
  const dots = (n) => '<span class="dots">' + [1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('') + '</span>';
  return `
    <div class="wrap-chips kw">${s.keywords.map((k) => `<span class="chip chip-sm">${esc(k)}</span>`).join('')}</div>
    <div class="palette">${palette}</div>
    <div class="mix">${mix}</div>
    <div class="scales"><div>Formality ${dots(s.formality)}</div><div>Boldness ${dots(s.boldness)}</div></div>`;
}
