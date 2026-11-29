// Full-screen mirror-selfie camera with a framing guide.
// Overlay: body outline + head/feet distance markers, tip card, live light meter,
// and the reference photo as a faint ghost so every day is framed the same way.
// Resolves with { blob, source } or null if closed.
import { geometry, mannequinShapes, f1, VB } from './mannequin.js';
import { lightStats, analyzeLight } from './log.js';
import { blobUrl } from './image.js';
import { esc } from './ui.js';

const TIPS = [
  ['📍', 'Same spot', 'Stand in the same place in front of the mirror every day.'],
  ['📏', 'Same distance', 'Step back until your head and feet touch the two lines.'],
  ['💡', 'Same lighting', 'Face the window or turn on the same lights. Avoid light behind you.'],
  ['🧍', 'Full body in frame', 'Head to shoes inside the outline, phone at chest height.'],
];

const ic = {
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  flip: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><path d="M9 13a3 3 0 0 1 5.2-2M15 13a3 3 0 0 1-5.2 2M14 9v2h-2M10 17v-2h2"/></svg>',
  ghost: '<svg viewBox="0 0 24 24"><path d="M6 20V10a6 6 0 0 1 12 0v10l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5z"/><path d="M10 11h.01M14 11h.01"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg>',
  timer: '<svg viewBox="0 0 24 24"><path d="M12 8v5l3 2M9 2h6M12 22a8 8 0 1 0 0-16a8 8 0 1 0 0 16"/></svg>',
  info: '<svg viewBox="0 0 24 24"><path d="M12 11v6M12 7h.01M12 22a10 10 0 1 0 0-20a10 10 0 1 0 0 20"/></svg>',
};

export const tipsHTML = () => `<ul class="tips">${TIPS.map(([e, t, d]) => `<li><span aria-hidden="true">${e}</span><div><b>${t}</b><small>${d}</small></div></li>`).join('')}</ul>`;

function guideSVG(body, variant) {
  const g = geometry(body || {}, variant || {});
  const line = (y, label) => `<line x1="10" x2="190" y1="${f1(y)}" y2="${f1(y)}" class="cam-mark"/><text x="100" y="${f1(label === 'head' ? y - 5 : y + 13)}" text-anchor="middle" class="cam-mark-t">${label === 'head' ? 'top of head' : 'feet'}</text>`;
  return `<svg class="cam-guide" viewBox="0 -20 ${VB.w} ${VB.h + 40}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <g class="cam-outline">${mannequinShapes(g, 'none', 'rgba(255,255,255,.92)')}</g>
    ${line(g.top - 1, 'head')}${line(g.bottom + 2, 'feet')}
  </svg>`;
}

export function openCamera({ reference = null, body = null, variant = {}, firstTime = false } = {}) {
  return new Promise((resolve) => {
    let stream = null;
    let facing = 'environment';
    let timer = 0; // seconds
    let ghostOn = !!reference;
    let meter = null;
    let closed = false;
    let counting = null;

    // Tip card opens by itself for the first few sessions, then on demand.
    let seen = 0;
    try { seen = +localStorage.getItem('od-cam-tips') || 0; localStorage.setItem('od-cam-tips', String(seen + 1)); } catch { /* storage blocked */ }
    const showTips = firstTime || seen < 3;

    const el = document.createElement('div');
    el.className = 'cam';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Mirror selfie camera');
    el.innerHTML = `
      <div class="cam-stage">
        <video playsinline muted autoplay></video>
        ${reference ? `<img class="cam-ghost" src="${blobUrl(reference.image)}" alt="">` : ''}
        ${guideSVG(body, variant)}
        <div class="cam-count" hidden></div>
        <div class="cam-msg" hidden></div>
      </div>
      <div class="cam-top">
        <button class="cam-btn" data-act="close" aria-label="Close">${ic.close}</button>
        <span class="cam-light" aria-live="polite">Checking light…</span>
        <span class="grow"></span>
        ${reference ? `<button class="cam-btn" data-act="ghost" aria-pressed="true" aria-label="Show reference photo">${ic.ghost}</button>` : ''}
        <button class="cam-btn" data-act="tips" aria-label="Tips">${ic.info}</button>
        <button class="cam-btn" data-act="flip" aria-label="Switch camera">${ic.flip}</button>
      </div>
      <div class="cam-tipcard" ${showTips ? '' : 'hidden'}>
        <h3>${firstTime ? 'Your first photo sets the frame' : 'Quick check'}</h3>
        ${tipsHTML()}
        ${firstTime ? '<p class="small">This first photo is saved as your reference. On later days it shows as a faint ghost so you can line up the same way.</p>' : ''}
        <button class="btn btn-primary btn-block" data-act="tipsok">Got it</button>
      </div>
      <div class="cam-bottom">
        <button class="cam-btn cam-side" data-act="timer" aria-label="Self-timer">${ic.timer}<small>${timer ? timer + 's' : 'off'}</small></button>
        <button class="cam-shutter" data-act="shoot" aria-label="Take photo"><span></span></button>
        <label class="cam-btn cam-side" aria-label="Upload a photo">${ic.upload}<small>upload</small><input type="file" accept="image/*" hidden></label>
      </div>
      <div class="cam-review" hidden></div>`;
    document.body.appendChild(el);
    document.body.classList.add('cam-open');

    const video = el.querySelector('video');
    const ghost = el.querySelector('.cam-ghost');
    const lightEl = el.querySelector('.cam-light');
    const msg = el.querySelector('.cam-msg');
    const review = el.querySelector('.cam-review');
    const q = (a) => el.querySelector(`[data-act="${a}"]`);

    history.pushState({ cam: 1 }, '');
    const onPop = () => finish(null, true);
    window.addEventListener('popstate', onPop);

    function stop() {
      clearInterval(meter); meter = null;
      if (stream) stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    function finish(result, fromPop = false) {
      if (closed) return;
      closed = true;
      clearInterval(counting);
      stop();
      window.removeEventListener('popstate', onPop);
      if (!fromPop) history.back();
      document.body.classList.remove('cam-open');
      el.remove();
      resolve(result);
    }

    async function start() {
      stop();
      msg.hidden = true;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showMsg('This browser cannot open the camera here. Use upload instead.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (closed) { stop(); return; }
        video.srcObject = stream;
        await video.play().catch(() => {});
        const isFront = (stream.getVideoTracks()[0].getSettings().facingMode || facing) === 'user';
        el.classList.toggle('mirrored', isFront);
        meter = setInterval(checkLight, 700);
      } catch (e) {
        console.warn(e);
        showMsg(e && e.name === 'NotAllowedError'
          ? 'Camera permission was blocked. Allow it in the browser settings, or upload a photo.'
          : 'No camera found. You can upload a photo instead.');
      }
    }
    function showMsg(t) { msg.textContent = t; msg.hidden = false; lightEl.hidden = true; }

    function checkLight() {
      if (!video.videoWidth) return;
      const s = lightStats(video, video.videoWidth, video.videoHeight);
      lightEl.hidden = false;
      lightEl.className = 'cam-light ' + (s.tooDark || s.tooBright ? 'bad' : 'good');
      lightEl.textContent = s.tooDark ? 'Too dark: turn on a light' : s.tooBright ? 'Too bright: avoid the window behind you' : 'Light OK';
    }

    function grab() {
      const w = video.videoWidth, h = video.videoHeight;
      if (!w) return Promise.resolve(null);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      // Save what the user saw: the front camera preview is mirrored.
      if (el.classList.contains('mirrored')) { ctx.translate(w, 0); ctx.scale(-1, 1); }
      ctx.drawImage(video, 0, 0, w, h);
      return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
    }

    async function shoot() {
      if (counting) return;
      if (!stream) { el.querySelector('input[type=file]').click(); return; }
      const countEl = el.querySelector('.cam-count');
      if (timer) {
        let left = timer;
        countEl.hidden = false; countEl.textContent = left;
        await new Promise((done) => {
          counting = setInterval(() => {
            left--;
            if (left <= 0) { clearInterval(counting); counting = null; countEl.hidden = true; done(); } else countEl.textContent = left;
          }, 1000);
        });
        if (closed) return;
      }
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 200);
      const blob = await grab();
      if (blob) showReview(blob, 'camera');
    }

    async function showReview(blob, source) {
      clearInterval(meter);
      if (video.srcObject) video.pause();
      const s = await analyzeLight(blob);
      const warn = [];
      if (s.tooDark) warn.push('This photo looks too dark. Turn on a light or face the window, then retake.');
      if (s.tooBright) warn.push('Strong light washes out the colors. Avoid standing with the window behind you.');
      review.innerHTML = `
        <img src="${URL.createObjectURL(blob)}" alt="Your photo">
        <div class="cam-review-bar">
          ${warn.map((w) => `<p class="cam-warn">⚠️ ${esc(w)}</p>`).join('')}
          ${!warn.length ? '<p class="cam-okline">Light looks good. Claude will also check that your whole body is in the frame.</p>' : ''}
          <div class="row">
            <button class="btn btn-ghost" data-act="retake">Retake</button>
            <button class="btn btn-primary" data-act="use">${warn.length ? 'Use anyway' : 'Use photo'}</button>
          </div>
        </div>`;
      review.hidden = false;
      review.querySelector('[data-act="retake"]').onclick = () => {
        review.hidden = true; review.innerHTML = '';
        if (stream) { video.play().catch(() => {}); meter = setInterval(checkLight, 700); } else start();
      };
      review.querySelector('[data-act="use"]').onclick = () => finish({ blob, source, quality: s });
    }

    // ---- events ----
    q('close').onclick = () => finish(null);
    q('shoot').onclick = shoot;
    q('flip').onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; start(); };
    q('tips').onclick = () => { el.querySelector('.cam-tipcard').hidden = false; };
    q('tipsok').onclick = () => { el.querySelector('.cam-tipcard').hidden = true; };
    q('timer').onclick = () => {
      timer = timer === 0 ? 3 : timer === 3 ? 10 : 0;
      q('timer').querySelector('small').textContent = timer ? timer + 's' : 'off';
    };
    if (ghost) {
      q('ghost').onclick = () => {
        ghostOn = !ghostOn;
        ghost.hidden = !ghostOn;
        q('ghost').setAttribute('aria-pressed', String(ghostOn));
      };
    }
    el.querySelector('input[type=file]').onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) showReview(f, 'upload');
      e.target.value = '';
    };

    start();
  });
}
