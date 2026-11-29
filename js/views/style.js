// Inspiration screenshots + 5-question quiz -> Claude style profile.
import { listInspo, addInspo, deleteInspo, QUIZ, getQuiz, saveQuiz, quizDone, getStyle, saveStyle, inputsKey, MAX_INSPO, MIN_INSPO, GOOD_INSPO } from '../profile.js';
import { buildStyleProfile, friendlyError } from '../claude.js';
import { styleBlocks } from './profile.js';
import { blobUrl } from '../image.js';
import { backHeader, esc, icons, toast } from '../ui.js';

export async function renderStyle(el) {
  let quiz = await getQuiz();
  let busy = false;

  el.innerHTML = `${backHeader('Style profile', '#/profile')}
    <div class="panel">
      <h2>1. Inspiration</h2>
      <p class="hint">Screenshot outfits you love on Pinterest and add ${GOOD_INSPO} to ${MAX_INSPO} of them. Images are resized on this phone and sent to Claude only when you build the profile.</p>
      <div class="inspo-grid" id="inspo"></div>
      <p class="small muted" id="count" style="margin:10px 0 0"></p>
      <div id="upload" hidden><div class="progress"><i id="upBar"></i></div></div>
      <input type="file" id="file" accept="image/*" multiple hidden>
    </div>

    <div class="panel">
      <h2>2. Quick quiz</h2>
      <p class="hint">Pick the closest answer.</p>
      <div id="quiz"></div>
    </div>

    <div id="result"></div>

    <div class="sticky-actions"><button class="btn btn-primary" id="build"></button></div>`;

  const file = el.querySelector('#file');
  file.onchange = async () => {
    const files = [...file.files];
    file.value = '';
    if (!files.length) return;
    const up = el.querySelector('#upload');
    up.hidden = false;
    const r = await addInspo(files, (d, t) => { el.querySelector('#upBar').style.width = `${(d / t) * 100}%`; });
    up.hidden = true;
    if (r.dropped) toast(`Limit is ${MAX_INSPO} images, ${r.dropped} skipped`);
    await drawInspo();
  };

  const drawInspo = async () => {
    const list = await listInspo();
    const box = el.querySelector('#inspo');
    box.innerHTML = list.map((i) => `
      <div class="inspo"><img src="${blobUrl(i.thumb)}" alt="" loading="lazy">
        <button type="button" class="inspo-del" data-id="${i.id}" aria-label="Remove image">✕</button></div>`).join('')
      + (list.length < MAX_INSPO ? `<button type="button" class="inspo add" id="addInspo">${icons.plus}<span>Add</span></button>` : '');
    const n = list.length;
    el.querySelector('#count').textContent = `${n} / ${MAX_INSPO}` + (n < GOOD_INSPO ? ` · ${GOOD_INSPO}+ recommended` : ' · great');
    const add = box.querySelector('#addInspo');
    if (add) add.onclick = () => file.click();
    box.querySelectorAll('.inspo-del').forEach((b) => { b.onclick = async () => { await deleteInspo(b.dataset.id); drawInspo(); }; });
    await refresh();
  };

  const quizBox = el.querySelector('#quiz');
  quizBox.innerHTML = QUIZ.map((x, n) => `
    <div class="quiz-q"><div class="quiz-title"><b>${n + 1}.</b> ${esc(x.q)}</div>
      <div class="quiz-opts" data-q="${x.id}">${x.a.map((a) => `<button type="button" class="quiz-opt" aria-pressed="${quiz[x.id] === a}" data-v="${esc(a)}">${esc(a)}</button>`).join('')}</div></div>`).join('');
  quizBox.addEventListener('click', async (e) => {
    const b = e.target.closest('.quiz-opt');
    if (!b) return;
    const q = b.parentElement.dataset.q;
    b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    quiz = { ...quiz, [q]: b.dataset.v };
    await saveQuiz(quiz);
    refresh();
  });

  const buildBtn = el.querySelector('#build');
  const refresh = async () => {
    const [list, style] = await Promise.all([listInspo(), getStyle()]);
    const ready = list.length >= MIN_INSPO && quizDone(quiz);
    const stale = style && style.inputsKey !== inputsKey(list, quiz);
    if (!busy) {
      buildBtn.disabled = !ready;
      buildBtn.textContent = !ready
        ? (list.length < MIN_INSPO ? `Add at least ${MIN_INSPO} images` : 'Answer all 5 questions')
        : style ? (stale ? 'Rebuild with new inputs' : 'Rebuild profile') : 'Build my style profile';
    }
    drawResult(style, stale);
  };

  const drawResult = (s, stale) => {
    const box = el.querySelector('#result');
    if (!s) { box.innerHTML = ''; return; }
    const list = (title, arr) => (arr.length ? `<h3>${title}</h3><ul>${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
    box.innerHTML = `
      <div class="panel style-result">
        <div class="kicker">Your style profile${stale ? ' · <span class="accent">inputs changed, rebuild to update</span>' : ''}</div>
        <textarea class="input style-edit" id="summary" rows="4" aria-label="Summary">${esc(s.summary)}</textarea>
        ${styleBlocks(s)}
        ${list('Signature pieces', s.signaturePieces)}
        ${list('Fits', s.fits)}
        ${list('Usually not you', s.avoid)}
        ${list('Tips', s.tips)}
        <p class="small muted" style="margin:8px 0 0">You can edit the summary. Daily suggestions use this profile.</p>
      </div>`;
    const ta = box.querySelector('#summary');
    ta.onchange = async () => { const cur = await getStyle(); cur.summary = ta.value.trim(); await saveStyle(cur); toast('Summary saved'); };
  };

  buildBtn.onclick = async () => {
    const list = await listInspo();
    busy = true;
    buildBtn.disabled = true;
    buildBtn.innerHTML = '<span class="spinner"></span> Claude is studying your looks…';
    try {
      const s = await buildStyleProfile({
        images: list.map((i) => i.image),
        quiz: QUIZ.map((x) => ({ q: x.q, a: quiz[x.id] })),
      });
      s.inputsKey = inputsKey(list, quiz);
      s.createdAt = Date.now();
      await saveStyle(s);
      toast('Style profile ready');
    } catch (e) {
      console.error(e);
      toast(friendlyError(e), 5000);
    } finally {
      busy = false;
      await refresh();
      if (!buildBtn.disabled) el.querySelector('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  await drawInspo();
}
