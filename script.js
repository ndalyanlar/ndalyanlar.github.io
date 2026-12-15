// Page behaviour: language, lettering, scroll → planet position, map and gallery.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 4);

// Safari can run this before the stylesheet has arrived; measuring letters then gives nonsense
const styled = () => getComputedStyle(root).getPropertyValue('--wide') !== '';
if (!styled()) await new Promise(done => {
  $('link[rel=stylesheet]').addEventListener('load', done); addEventListener('load', done);
  if (styled() || document.readyState === 'complete') done();
});

const stops = $$('.stop');
const deep = $('.deep');
let world = null;

/* ---------------------------------------------------------------- language
   English is in the HTML, Turkish sits next to it in data-tr attributes. */
const saved = () => { try { return localStorage.getItem('language'); } catch { return null; } };
let lang = saved() || (navigator.language?.toLowerCase().startsWith('tr') ? 'tr' : 'en');

const texts = $$('[data-tr]').map(el => ({ el, en: el.textContent, tr: el.dataset.tr }));
const labels = $$('[data-tr-label]').map(el => ({ el, en: el.getAttribute('aria-label'), tr: el.dataset.trLabel }));
const titles = { en: document.title, tr: 'Nihatcan Dalyanlar, mobil uygulama geliştiricisi' };

function setLang(next) {
  lang = next === 'tr' ? 'tr' : 'en';
  root.lang = lang;
  document.title = titles[lang];
  for (const t of texts) { t.el.textContent = t[lang]; if ('own' in t.el.dataset) t.el.lang = lang; }
  for (const l of labels) l.el.setAttribute('aria-label', l[lang]);
  for (const img of $$('img[data-loc]')) img.src = img.getAttribute('src').replace(/(-tr)?\.webp$/, lang === 'tr' ? '-tr.webp' : '.webp');
  for (const b of $$('.lang button')) b.setAttribute('aria-pressed', b.dataset.lang === lang);
  if (squashed) countAnts(squashed);
  posters();
  layout();
}
for (const b of $$('.lang button')) b.addEventListener('click', () => {
  try { localStorage.setItem('language', b.dataset.lang); } catch { /* private mode */ }
  setLang(b.dataset.lang);
});

// The boards on the planet use the portrait screenshots only
const shotsOf = s => $$('.shot img', s).map(i => ({ src: i.getAttribute('src'), wide: +i.getAttribute('width') > 1000 }));
function posters() { if (world) stops.forEach((s, i) => world.setPosters(i, shotsOf(s).filter(x => !x.wide).map(x => x.src))); }

/* --------------------------------------------------------------- lettering
   Anybody has a width axis (50–150), so any name can be drawn to fill the line exactly. */
const ruler = document.createElement('span');
ruler.style.cssText = 'position:fixed;visibility:hidden;white-space:pre;font:900 100px/1 var(--wide);letter-spacing:.005em;top:0;left:0';
const STEPS = [50, 62, 75, 85, 100, 125, 150];
const cache = new Map();
// Condensed letters get a lighter weight so they don't run into each other
const heft = w => Math.round(lerp(740, 900, clamp((w - 50) / 35, 0, 1)));
const draw = (el, w) => { el.style.fontVariationSettings = `'wdth' ${w.toFixed(1)}`; el.style.fontWeight = heft(w); };

function widths(text) {
  if (!cache.has(text)) {
    ruler.textContent = text;
    cache.set(text, STEPS.map(s => { draw(ruler, s); return ruler.getBoundingClientRect().width; }));
  }
  return cache.get(text);
}
// Width setting and size that make `w` (widths at 100px) span `room`, no taller than `max`.
function solve(w, room, max) {
  const need = room * 100 / max;
  if (need <= w[0]) return { wdth: 50, size: room * 100 / w[0] };
  for (let i = 1; i < w.length; i++) if (need <= w[i]) return { wdth: lerp(STEPS[i - 1], STEPS[i], (need - w[i - 1]) / (w[i] - w[i - 1])), size: max };
  return { wdth: 150, size: Math.min(max * 1.2, room * 100 / w.at(-1)) };
}
// Width at any setting, read off the measured steps
function widthAt(w, wdth) {
  let i = 1; while (i < STEPS.length - 1 && wdth > STEPS[i]) i++;
  return lerp(w[i - 1], w[i], (wdth - STEPS[i - 1]) / (STEPS[i] - STEPS[i - 1]));
}

const h1 = $('h1');
const lines = $$('.line', h1).map(el => {
  const text = el.textContent; el.textContent = '';
  const letters = [...text].map(ch => { const s = document.createElement('span'); s.textContent = ch; el.append(s); return { s, ch: ch.toLocaleUpperCase('tr'), w: 0 }; });
  return { el, letters, wdth: 100, size: 100, room: 0 };
});
const names = stops.map(s => ({ el: $('.name', s), info: $('.info', s), words: $$('.w', s), fits: [], shown: -1 }));
const mail = $('.mail');
let vw = root.clientWidth, vh = root.clientHeight, narrow = false, marks = [];

function layout() {
  // clientWidth, not innerWidth: phones widen innerWidth while anything pokes out of the page
  vw = root.clientWidth; vh = root.clientHeight; narrow = vw < 820 || vh < 560;
  const tall = narrow && vh >= vw;
  document.body.append(ruler);
  const room = h1.clientWidth - parseFloat(getComputedStyle(h1).paddingLeft) * 2;
  const top = tall ? Math.min(vh * 0.15, room * 0.25) : Math.min(vh * 0.255, room * 0.235);
  for (const l of lines) {
    // letters are separate boxes, so they are measured one by one, plus a sliver of air between them
    for (const c of l.letters) c.at = widths(c.ch);
    l.room = room - top * 0.02 * (l.letters.length - 1);
    Object.assign(l, solve(STEPS.map((_, i) => l.letters.reduce((sum, c) => sum + c.at[i], 0)), l.room, top));
    l.el.style.fontSize = l.size + 'px';
    for (const c of l.letters) { c.w = 0; c.v = ''; }
  }
  drawHero(0);
  for (const n of names) {
    const all = n.words.length > 1 && tall ? n.words.map(w => [w]) : [n.words];
    const max = tall ? Math.min(vh * 0.16, room * 0.36) / Math.sqrt(all.length) : vh * 0.265;
    n.fits = all.map(group => ({ group, ...solve(widths(group.map(w => w.textContent.toLocaleUpperCase(w.lang || lang)).join(' ')), room, max) }));
    for (const f of n.fits) for (const w of f.group) w.style.fontSize = f.size + 'px';
    n.el.style.fontSize = n.fits[0].size + 'px';
    n.shown = -1;
  }
  const parts = $$('span', mail), mroom = mail.parentElement.clientWidth - parseFloat(getComputedStyle(h1).paddingLeft) * 2;
  for (const p of parts) { const f = tall ? solve(widths(p.textContent), mroom, 76) : solve(widths(mail.textContent.trim()), Math.min(mroom, 1500) * 0.99, Math.max(vh * 0.16, 76)); p.style.fontSize = f.size + 'px'; draw(p, f.wdth); }
  ruler.remove();

  // where each region holds still, in page pixels
  const y = el => el.getBoundingClientRect().top + scrollY;
  marks = [{ a: 0, b: vh * 0.06 }];
  for (const s of stops) { const top = y(s), h = s.offsetHeight; marks.push({ a: top, b: Math.max(top, top + h - vh * (narrow ? 0.62 : 1)) }); }
  const d = y(deep); marks.push({ a: d, b: 1e9 });
  if (world) world.resize();
  onScroll();
  drawNames(true);
}

/* ------------------------------------------------------------------ scroll */
function position(y) {
  for (let i = 0; i < marks.length; i++) {
    if (y <= marks[i].b) {
      if (i === 0 || y >= marks[i].a) return i;
      return i - 1 + (y - marks[i - 1].b) / (marks[i].a - marks[i - 1].b);
    }
  }
  return marks.length - 1;
}
let goal = 0, t = 0;
const bar = $('.bar'), tint = $('meta[name=theme-color]'), dots = $('.dots');
let current = -2;

function onScroll() {
  goal = position(scrollY);
  if (world) {
    world.setTarget(goal);
    const buried = deep.getBoundingClientRect().top < -vh * 0.12;
    buried || document.hidden ? world.stop() : world.start();
  } else t = goal;
  // header colours follow whatever is behind the header
  const top = deep.getBoundingClientRect().top;
  let i = Math.round(goal);
  let key = i < 1 ? null : stops[Math.min(i, stops.length) - 1].dataset.k;
  if (top < 20) { key = 'soil'; if ($('.mantle').getBoundingClientRect().top < 20) key = 'mantle'; if ($('.core').getBoundingClientRect().top < -20) key = 'core'; }
  if (key !== current) {
    current = key;
    const dark = { soil: ['#ffffff', '#4a1a3a'], mantle: ['#ffffff', '#b01c3c'], core: ['#1d1206', '#ffc629'] }[key];
    const cs = key && !dark && getComputedStyle(stops.find(s => s.dataset.k === key));
    bar.style.setProperty('--now', dark ? dark[0] : cs ? cs.getPropertyValue('--ink') : '#1d1206');
    bar.style.setProperty('--now-sky', dark ? dark[1] : cs ? cs.getPropertyValue('--sky') : '#ffc629');
  }
  // name and language step aside while text passes underneath them
  root.classList.toggle('scrolled', scrollY > vh * 0.55);
  root.classList.toggle('quiet', top < vh * 0.2 || (goal > 1 && Math.abs(goal - Math.round(goal)) > 0.16));
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('visibilitychange', onScroll);
let rz; const relayout = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(layout); };
let lastW = vw;
// phones fire resize whenever the address bar slides; only a new width matters there
addEventListener('resize', () => { const w = root.clientWidth; if (w !== lastW || matchMedia('(pointer: fine)').matches) { lastW = w; relayout(); } });
new ResizeObserver(relayout).observe(deep);

// Names stretch open as their region arrives
function drawNames(force) {
  names.forEach((n, i) => {
    const off = Math.abs(t - (i + 1));
    if (off > 1.05 && !force) return;
    const open = still || !world ? 1 : 1 - clamp((off - 0.06) / 0.6, 0, 1), k = open * open * (3 - 2 * open);
    // text clears the view while the planet is turning
    if (world) n.info.style.opacity = narrow || still ? '' : clamp(1.65 - off * 3.4, 0, 1).toFixed(2);
    if (Math.abs(k - n.shown) < 0.002 && !force) return;
    n.shown = k;
    draw(n.el, lerp(50, n.fits[0].wdth, k));
    for (const f of n.fits) for (const w of f.group) draw(w, lerp(50, f.wdth, k));
  });
}

// Hero letters swell near the pointer, or under a slow wave when there is none
const mouse = { x: -1, on: 0 };
let age = 0; // seconds shown so far; a stall while the planet loads doesn't skip the opening
function drawHero(dt) {
  if (dt && scrollY > vh * 1.1) return;
  age += dt;
  const wave = ((age / 5.2) % 1.5 - 0.25) * vw;
  mouse.on = lerp(mouse.on, mouse.x >= 0 ? 1 : 0, 1 - Math.exp(-dt * 4));
  for (const [row, l] of lines.entries()) {
    const n = l.letters.length, step = vw / n, focus = lerp(row ? vw - wave : wave, mouse.x < 0 ? wave : mouse.x, mouse.on);
    const g = l.letters.map((_, i) => Math.exp(-((((i + 0.5) * step - focus) / (step * 1.5)) ** 2)));
    const mean = g.reduce((a, b) => a + b, 0) / n, amp = still ? 0 : Math.min(lerp(26, 62, mouse.on), Math.max(0, l.wdth - Math.min(58, l.wdth)) / (mean + 0.01)) * ease(age - 1.1);
    l.letters.forEach((c, i) => {
      const open = still ? 1 : ease((age - 0.05 * i - row * 0.12) / 1.2);
      const want = clamp(lerp(50, l.wdth, open) + amp * (g[i] - mean), 50, 150);
      c.w = c.w && age > 1.6 ? lerp(c.w, want, 1 - Math.exp(-dt * 9)) : want;
    });
    // never wider than the line, so no letter can land on its neighbour
    let show = l.letters.map(c => c.w);
    for (let k = 0; k < 4; k++) {
      const total = show.reduce((sum, w, i) => sum + widthAt(l.letters[i].at, w), 0) * l.size / 100;
      if (total <= l.room + 0.1) break;
      const free = show.reduce((sum, w, i) => w > 50 ? sum + (widthAt(l.letters[i].at, w) - widthAt(l.letters[i].at, 50)) / (w - 50) : sum, 0) * l.size / 100;
      show = show.map(w => Math.max(50, w - (total - l.room) / (free || 1)));
    }
    l.letters.forEach((c, i) => { const v = show[i].toFixed(1); if (v !== c.v) { c.v = v; draw(c.s, show[i]); } });
  }
}
let before = 0;
function tick(now) {
  const dt = clamp((now - before) / 1000, 0.001, 0.05); before = now;
  drawHero(dt); drawNames();
  requestAnimationFrame(tick);
}

/* ------------------------------------------------------------------- planet */
const hex = c => '#' + c.getHexString();
async function launch() {
  try {
    const { createWorld } = await import('./world.js');
    const small = matchMedia('(pointer: coarse)').matches || vw < 820;
    world = createWorld($('#world'), { still, lite: small });
  } catch (err) {
    console.warn('3D scene unavailable, showing the flat version.', err);
    layout(); return;
  }
  let lastSky = '', chrome = 0;
  world.onFrame(f => {
    t = f.t;
    const s = hex(f.sky);
    if (s !== lastSky) { document.body.style.backgroundColor = lastSky = s; if (performance.now() - chrome > 200 || t === goal) { chrome = performance.now(); tint.content = s; } }
    dots.style.transform = `rotate(${(-f.turn * 180 / Math.PI).toFixed(1)}deg)`;
  });
  root.classList.add('live');
  posters(); layout();
  world.jump(goal);
  if (new URLSearchParams(location.search).has('debug')) window.world = world;
}

const point = e => { if (e.pointerType === 'touch') return; mouse.x = e.clientX; world?.setPointer(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); };
addEventListener('pointermove', point, { passive: true });
root.addEventListener('pointerleave', () => { mouse.x = -1; world?.setPointer(0, 0); });

let squashed = 0;
function countAnts(n) { squashed = n; $('#ants-and-bugs output').textContent = lang === 'tr' ? `${n} karınca ezildi` : `${n} squashed`; }
addEventListener('click', e => {
  if (!world || e.target.closest('a, button, dialog, .deep') || (narrow && e.target.closest('.info'))) return;
  if (String(getSelection())) return;
  if (e.pointerType === 'touch') world.setPointer(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  const r = world.poke(e.clientX, e.clientY);
  if (r?.kind === 'ant') {
    countAnts(r.count);
    const p = document.createElement('span'); p.className = 'pop'; p.textContent = '+10'; p.style.left = e.clientX + 'px'; p.style.top = e.clientY + 'px';
    p.setAttribute('aria-hidden', 'true'); document.body.append(p); setTimeout(() => p.remove(), 800);
  }
});

/* ---------------------------------------------------------- map and gallery */
const map = $('.map'), gallery = $('.gallery'), reel = $('.reel');
function open(dialog, from) {
  const r = from.getBoundingClientRect();
  dialog.style.setProperty('--ox', r.left + r.width / 2 + 'px'); dialog.style.setProperty('--oy', r.top + r.height / 2 + 'px');
  dialog.showModal();
}
for (const d of [map, gallery]) $('.x', d).addEventListener('click', () => d.close());

const peek = $('.peek');
const paint = k => {
  if (k) map.dataset.k = k; else delete map.dataset.k;
  const s = stops.find(x => x.dataset.k === k);
  peek.hidden = !s; if (!s) return;
  const src = $('.who img', s).getAttribute('src');
  if (peek.getAttribute('src') !== src) { peek.src = src; peek.getAnimations().forEach(a => { a.cancel(); a.play(); }); }
};
$('.mapbtn').addEventListener('click', e => { const i = Math.round(goal); paint(i >= 1 && i <= stops.length ? stops[i - 1].dataset.k : null); open(map, e.currentTarget); });
for (const a of $$('a', map)) {
  a.addEventListener('pointerenter', () => paint(a.dataset.k));
  a.addEventListener('focus', () => a.matches(':focus-visible') && paint(a.dataset.k));
  a.addEventListener('click', () => map.close());
}

for (const s of stops) for (const b of $$('.shot', s)) b.addEventListener('click', () => {
  gallery.dataset.k = s.dataset.k;
  const name = $('.name', s).textContent.trim();
  reel.replaceChildren(...$$('.shot img', s).map((img, i) => { const c = new Image(+img.getAttribute('width'), +img.getAttribute('height')); c.src = img.getAttribute('src'); c.alt = `${name}, ${i + 1}`; return c; }));
  open(gallery, b);
  const go = reel.children[b.dataset.n - 1];
  reel.scrollLeft = go.offsetLeft + go.offsetWidth / 2 - reel.clientWidth / 2;
  reel.focus({ preventScroll: true });
});
gallery.addEventListener('click', e => { if (e.target === reel) gallery.close(); });
gallery.addEventListener('keydown', e => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
  e.preventDefault();
  const mid = reel.scrollLeft + reel.clientWidth / 2, kids = [...reel.children];
  const at = kids.reduce((b, k, i) => Math.abs(k.offsetLeft + k.offsetWidth / 2 - mid) < Math.abs(kids[b].offsetLeft + kids[b].offsetWidth / 2 - mid) ? i : b, 0);
  kids[clamp(at + d, 0, kids.length - 1)].scrollIntoView({ inline: 'center', block: 'nearest', behavior: still ? 'auto' : 'smooth' });
});

if (still) $('.tunnel').pauseAnimations?.();

setLang(lang);
requestAnimationFrame(tick);
const remeasure = () => { cache.clear(); layout(); };
document.fonts.load('900 100px Anybody', 'Aİ').then(remeasure, () => {});
document.fonts.addEventListener('loadingdone', remeasure);
launch();
