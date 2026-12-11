// The front door: the building, a short film, then the layouts (Option 2 first).
// Layout and motion follow the Andheri landing (engine/andheri-experience.js).
// Loaded before app.js, so the plan behind it can start on the option the film hands over to.

/* ---- swap these in one line each ------------------------------------------------ */
const HERO_IMAGE = 'img/wilshire.jpg';    // Pardhanani Wilshire III, the founder's photo widened to 16:9 (Nano Banana Pro)
const HERO_FALLBACK = 'media/kapture_film_poster.jpg';  // used if that photo fails to load: a frame of the film
const HERO_VIDEO = '';                                              // optional short building loop (mp4); plays over the still when set
const FILM = 'media/kapture_film.mp4';                 // the final film (4:24, web copy); hands off with "Now, let's head into the layouts." and signs off "Pehle vyavahar, phir vyapar."
const FILM_POSTER = 'media/kapture_film_poster.jpg';
const AFTER_FILM = 'op2';                                           // the layout the film hands over to
/* --------------------------------------------------------------------------------- */

const SEEN = 'kapture-atlas-seen', SOUND = 'kapture-atlas-sound';
const store = {
  get(s, k) { try { return s.getItem(k); } catch { return null; } },
  set(s, k, v) { try { s.setItem(k, v); } catch { } },
};
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" fill="currentColor"/></svg>',
  on: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 9H3v6h3.5L11 19V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
  off: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 9H3v6h3.5L11 19V5Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
};

const root = document.querySelector('#land'), plan = document.querySelector('#plan');
const $ = (s) => root.querySelector(s);
const video = $('.lx-video'), filmEl = $('.lx-film'), skip = $('.lx-skip'), progress = $('.lx-progress i');

/* hero: the building photo, or the render until the photo exists; an optional loop on top */
const img = $('.lx-bg img');
img.addEventListener('error', () => { $('.lx-tag').hidden = false; img.src = HERO_FALLBACK; }, { once: true });
img.src = HERO_IMAGE;
if (HERO_VIDEO) {
  const v = Object.assign(document.createElement('video'), { src: HERO_VIDEO, muted: true, loop: true, autoplay: true, playsInline: true });
  v.setAttribute('aria-hidden', 'true'); v.addEventListener('playing', () => { img.hidden = true; }); img.after(v);
}

/* pointer parallax: the photo leans a few pixels toward the cursor, eased every frame so it never jumps */
const bg = $('.lx-bg');
if (!reduced() && matchMedia('(pointer: fine)').matches) {
  let tx = 0, ty = 0, x = 0, y = 0, raf = 0;
  const step = () => {
    x += (tx - x) * 0.06; y += (ty - y) * 0.06;
    for (const m of bg.querySelectorAll('img,video')) m.style.transform = `translate3d(${(-x * 18).toFixed(2)}px, ${(-y * 12).toFixed(2)}px, 0)`;
    raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.001 ? requestAnimationFrame(step) : 0;
  };
  root.addEventListener('pointermove', (e) => {
    if (screen !== 'open') return;
    tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5;
    if (!raf) raf = requestAnimationFrame(step);
  });
  root.addEventListener('pointerleave', () => { tx = ty = 0; if (!raf) raf = requestAnimationFrame(step); });
}

/* sound: one switch for the opening screen and the film */
let soundOn = store.get(localStorage, SOUND) !== '0';
const soundBtns = [$('.lx-sound'), $('.lx-film-btn')];
function paintSound() {
  video.muted = !soundOn;
  soundBtns[0].innerHTML = (soundOn ? ICON.on : ICON.off) + `<span>${soundOn ? 'Sound on' : 'Sound off'}</span>`;
  soundBtns[1].innerHTML = soundOn ? ICON.on : ICON.off;
  for (const b of soundBtns) { b.setAttribute('aria-pressed', String(soundOn)); b.setAttribute('aria-label', soundOn ? 'Mute sound' : 'Turn sound on'); }
}
soundBtns.forEach(b => b.addEventListener('click', () => { soundOn = !soundOn; store.set(localStorage, SOUND, soundOn ? '1' : '0'); paintSound(); }));
paintSound();
$('.lx-play-icon').innerHTML = ICON.play;
skip.insertAdjacentHTML('beforeend', ICON.arrow);

/* screens */
let screen = 'open';
function open() {
  screen = 'open'; root.dataset.screen = 'open'; filmEl.hidden = true;
  root.hidden = false; root.classList.remove('lx-leaving', 'lx-film-out'); plan.inert = true;
  requestAnimationFrame(() => $('.lx-play').focus({ preventScroll: true }));
}
function leave(option, step = true) {
  store.set(sessionStorage, SEEN, '1');
  if (step && !stepped) { history.pushState({ atlas: 'layouts' }, '', location.href); stepped = true; }
  video.pause(); screen = 'gone'; plan.inert = false;
  pick(option);
  root.classList.add('lx-leaving');
  setTimeout(() => { root.hidden = true; root.classList.remove('lx-leaving', 'lx-film-out'); filmEl.hidden = true; }, reduced() ? 0 : 520);
}
/* app.js ignores a switch while a drawing is still loading, so keep asking until it takes */
function pick(option) {
  let tries = 0;
  const go = () => {
    const b = document.querySelector(`#options button[data-o="${option}"]`);
    if (!b || b.getAttribute('aria-pressed') === 'true' || ++tries > 50) return;
    b.click(); setTimeout(go, 200);
  };
  go();
}

/* film */
let skipTimer = 0;
function playFilm() {
  screen = 'film'; root.dataset.screen = 'film'; filmEl.hidden = false;
  if (video.getAttribute('src') !== FILM) { video.poster = FILM_POSTER; video.src = FILM; }
  video.currentTime = 0; video.muted = !soundOn;
  progress.style.transform = 'scaleX(0)';
  skip.hidden = true; clearTimeout(skipTimer);
  skipTimer = setTimeout(() => { skip.hidden = false; }, 3000);
  video.play()?.catch(() => { video.muted = true; video.play().catch(() => endFilm()); });
  filmEl.tabIndex = -1; filmEl.focus({ preventScroll: true });
}
function endFilm() {
  if (screen !== 'film') return;
  clearTimeout(skipTimer); video.pause();
  root.classList.add('lx-film-out');
  setTimeout(() => leave(AFTER_FILM), reduced() ? 0 : 420);
}
video.addEventListener('timeupdate', () => { if (video.duration) progress.style.transform = `scaleX(${video.currentTime / video.duration})`; });
video.addEventListener('ended', endFilm);
video.addEventListener('error', () => { if (screen === 'film') endFilm(); });
skip.addEventListener('click', endFilm);
$('.lx-play').addEventListener('click', playFilm);
root.querySelectorAll('.lx-list button').forEach(b => b.addEventListener('click', () => leave(b.dataset.o)));

/* while the front door is up, its keys are its own (the plan uses 1, 2, arrows and Escape) */
document.addEventListener('keydown', (e) => {
  if (root.hidden || screen === 'gone') return;
  e.stopPropagation();
  if (e.key === 'Escape' && screen === 'film') { e.preventDefault(); endFilm(); }
  if (e.key === ' ' && screen === 'film' && document.activeElement === filmEl) { e.preventDefault(); video.paused ? video.play() : video.pause(); }
}, true);

/* the way back: a Back button on the plan view, and the browser's own Back to the front door
   (the building, the film and both options). Leaving the front door adds one history step for this. */
let stepped = false;
const back = document.createElement('button');
back.id = 'toland'; back.className = 'glass'; back.type = 'button'; back.setAttribute('aria-label', 'Back one step');
back.innerHTML = ICON.back + '<span>Back</span>';
/* one step at a time: an open zone closes first (back to the option's overview, whole floor in view);
   only from the overview does Back go to the front door */
back.addEventListener('click', () => {
  const cur = document.querySelector('#list .row.cur');
  if (document.querySelector('#sel.on') && cur) { cur.click(); document.querySelector('#zfit')?.click(); return; }
  if (stepped) history.back(); else open();
});
document.querySelector('#top')?.prepend(back);
addEventListener('popstate', () => {
  if (root.hidden || screen === 'gone') { stepped = false; open(); }
  else leave(document.querySelector('#options button[aria-pressed="true"]')?.dataset.o || AFTER_FILM, false);
});

/* first visit in this tab: the front door, with Option 2 already loading behind it.
   A reload later in the same visit goes straight back to the layouts. */
const params = new URLSearchParams(location.search);
if (store.get(sessionStorage, SEEN) && !params.has('start')) { root.hidden = true; screen = 'gone'; }
else {
  if (!params.has('option')) history.replaceState(null, '', `?option=${AFTER_FILM.slice(2)}`);
  open();
}
