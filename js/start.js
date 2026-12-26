// Runs the start page: the search box, and the scrolling scene.
// Nothing here takes over the scroll wheel. The page scrolls as normal, and the drawings follow it.
import { lang, rtl, t } from './i18n.js';
import { changeLanguage } from './settings.js';
import { createWhere } from './where.js';

const root = document.documentElement;
const $ = (id) => document.getElementById(id);
const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
const mix = (a, b, p) => a + (b - a) * p;
const smooth = (p) => p * p * (3 - 2 * p);
/** How far `p` is between two moments, from 0 to 1. */
const between = (p, from, to) => clamp((p - from) / (to - from));

export function start(config) {
  if (config.authorName) $('maker-name').textContent = t('Hi, I’m {name}.', { name: config.authorName });

  const goTo = (key, value) => { location.href = `map.html?${new URLSearchParams({ [key]: value })}`; };
  createWhere({
    input: $('where'),
    popup: $('where-popup'),
    list: $('where-list'),
    message: $('where-message'),
    clear: $('where-clear'),
    onPick(item) {
      if (item.type === 'me') location.href = 'map.html#near-me';
      else if (item.type === 'browse') location.href = 'states.html';
      else if (item.type === 'state') goTo('state', item.state);
      else goTo('near', item.near);
    },
  });

  for (const button of document.querySelectorAll('[data-lang]')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
    button.addEventListener('click', () => { if (button.dataset.lang !== lang) changeLanguage(button.dataset.lang); });
  }

  if (root.classList.contains('motion') && !sceneFits()) root.classList.remove('motion');
  if (root.classList.contains('motion')) animate();
  else drawRoute();
}

/** The opening scene fills one screen. With very large text, or a phone held sideways, it would cut things off. */
function sceneFits() {
  const wide = innerWidth >= 760;
  const room = $('stage').clientHeight;
  return room >= 480 && $('hero-text').scrollHeight + (wide ? 0 : 130) <= room && $('promise').scrollHeight <= room + 2;
}

// The route ---------------------------------------------------------------------
/** Lays the line through every element with data-way, so it fits any screen size and language. */
let route = null;
function drawRoute(exit) {
  const journey = $('journey');
  const box = journey.getBoundingClientRect();
  const W = box.width;
  const wide = W >= 760;
  const points = [];
  for (const el of journey.querySelectorAll('[data-way]')) {
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    if (wide && el.dataset.phone != null) continue;
    let x = r.left - box.left + r.width / 2;
    let top = r.top - box.top;
    if (el.dataset.way === 'edge') { // beside the words, never under them
      const side = wide ? Math.max(24, W / 2 - 640 + W * 0.02) : 24;
      x = rtl ? W - side : side;
      top += parseFloat(getComputedStyle(el).paddingTop);
    }
    let bottom = r.bottom - box.top;
    if (el.dataset.end != null) bottom = top + 20;
    if (el.dataset.down != null) bottom = el.parentElement.getBoundingClientRect().bottom - box.top; // clear of the words beside it
    points.push({ x, top, bottom, loop: W >= 1000 && el.dataset.loop != null });
  }
  let from = { x: exit ?? W * 0.8, y: 0 };
  let d = `M${from.x} ${from.y - 4}`;
  const n = (v) => v.toFixed(1);
  for (const p of points) {
    const mid = (from.y + p.top) / 2;
    const mx = (from.x + p.x) / 2;
    const reach = (p.x - from.x) * 0.22;
    d += `C${n(from.x)} ${n(mid)} ${n(mx - reach)} ${n(mid)} ${n(mx)} ${n(mid)}`;
    if (p.loop) {
      const size = Math.min(78, (p.top - from.y) * 0.36);
      const turn = p.x > from.x ? 0 : 1; // the loop rolls the way the line is going
      d += `a${n(size)} ${n(size)} 0 1 ${turn} ${turn ? '' : '-'}0.1 0`;
    }
    d += `C${n(mx + reach)} ${n(mid)} ${n(p.x)} ${n(mid)} ${n(p.x)} ${n(p.top)}L${n(p.x)} ${n(p.bottom)}`;
    from = { x: p.x, y: p.bottom };
  }
  const paths = [...document.querySelectorAll('.route path')];
  for (const path of paths) path.setAttribute('d', d);
  const path = paths[0];
  const total = path.getTotalLength();
  // For each step along the line: the lowest point reached so far. Turns "how far down" into "how far along".
  const steps = Math.ceil(total / 50);
  const lowest = new Float32Array(steps + 1);
  for (let i = 0, low = 0; i <= steps; i++) lowest[i] = low = Math.max(low, path.getPointAtLength((i / steps) * total).y);
  route = { path, paths: paths.slice(1), total, steps, lowest };
}
function lengthAt(y) {
  const { lowest, steps, total } = route;
  let low = 0;
  let high = steps;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (lowest[mid] < y) low = mid + 1;
    else high = mid;
  }
  return (low / steps) * total;
}

// The scene -----------------------------------------------------------------------
const PIN = { r: 12, below: 18.5, width: 24, height: 30.5 }; // the logo's pin, measured from the middle of its round part
const pinPath = (x, y, s) => {
  const w = PIN.r * s;
  const tip = y + PIN.below * s;
  return `path("M${x} ${tip}C${x} ${tip} ${x - w} ${y + 8 * s} ${x - w} ${y}A${w} ${w} 0 0 1 ${x + w} ${y}C${x + w} ${y + 8 * s} ${x} ${tip} ${x} ${tip}Z")`;
};
const PHOTO = { ratio: 2668 / 1500, focus: [0.4, 0.38], exit: 0.845 }; // where the light is, and where the road leaves the picture

function animate() {
  const hero = $('hero');
  const stage = $('stage');
  const windowEl = $('window');
  const photo = windowEl.querySelector('img');
  const promise = $('promise');
  const journey = $('journey');
  const dot = $('route-dot');
  const words = splitWords($('promise-text'));
  const wall = [...document.querySelectorAll('.wall-list a')];
  const tongues = $('tongues');
  const row = tongues.querySelector('ul');
  const drift = [...document.querySelectorAll('.stop-media img')];

  let size;
  let laidOut = '';
  const layout = () => [stage.clientWidth, stage.clientHeight, journey.offsetHeight, $('pin-slot').offsetTop, $('pin-slot').offsetHeight].join();
  function measure() {
    laidOut = layout();
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    const s = stage.getBoundingClientRect();
    const slot = $('pin-slot').getBoundingClientRect();
    const scale = Math.min(slot.width / PIN.width, slot.height / PIN.height);
    const photoW = Math.max(W, (H * 1.55) / PHOTO.ratio);
    size = {
      W, H, photoW,
      photoH: photoW * PHOTO.ratio,
      heroTop: hero.getBoundingClientRect().top + scrollY,
      run: hero.offsetHeight - H,
      x: slot.left - s.left + slot.width / 2,
      y: slot.top - s.top + (slot.height - PIN.height * scale) / 2 + PIN.r * scale,
      scale,
      full: (Math.hypot(W, H) / 2 / PIN.r) * 1.04,
    };
    photo.style.width = `${photoW}px`;
    drawRoute(size.W - photoW + photoW * PHOTO.exit);
    for (const path of route.paths) path.style.strokeDasharray = `${route.total} ${route.total}`;
  }

  let shown = -1; // where the drawings are now; they glide toward where the page is
  let along = 0;
  let opening = 0;
  let last = 0;
  let pace = 1; // 1 on a 60 Hz screen, so the motion takes the same time on every screen
  const glide = (share) => 1 - (1 - share) ** pace;
  const born = performance.now();

  function drawHero(p) {
    const open = smooth(between(p, 0.02, 0.4));
    const { W, H, photoW, photoH } = size;
    const grown = size.scale * (size.full / size.scale) ** open * mix(0.2, 1, opening); // grows evenly to the eye
    const x = mix(size.x, W / 2, open);
    const y = mix(size.y, H / 2, open) - (1 - opening) * 90;
    windowEl.style.clipPath = open >= 1 ? 'none' : pinPath(x, y, grown);

    // The camera flies down the road. The edges of the picture always stay outside the pin.
    const reach = PIN.r * grown;
    const left = mix(size.x - PHOTO.focus[0] * photoW, W - photoW, between(p, 0, 0.6));
    const top = mix(size.y - PHOTO.focus[1] * photoH, H - photoH, p);
    const px = clamp(left, Math.min(W, x + reach) - photoW, Math.max(0, x - reach));
    const py = Math.min(top, Math.max(0, y - reach));
    photo.style.transform = `translate(${px}px, ${py}px)`;
    windowEl.style.setProperty('--shade', (0.45 * between(p, 0.3, 0.45) * (1 - between(p, 0.86, 1))).toFixed(3));

    promise.classList.toggle('is-on', p > 0.38);
    promise.classList.toggle('is-read', p > 0.72);
    promise.style.transform = `translateY(${mix(40, -24, between(p, 0.38, 1))}px)`;
    words.forEach((word, i) => word.style.setProperty('--lit', between(p, 0.42 + (i / words.length) * 0.28, 0.48 + (i / words.length) * 0.28).toFixed(2)));
    $('hero-text').style.pointerEvents = p > 0.12 ? 'none' : '';
  }

  function drawJourney(y) {
    const top = journey.offsetTop;
    const view = innerHeight;
    if (y + view < top && !along) return true; // still on the opening scene
    const target = lengthAt(y + view * 0.62 - top);
    along += (target - along) * glide(0.16);
    if (Math.abs(target - along) < 0.5) along = target;
    for (const path of route.paths) path.style.strokeDashoffset = route.total - along;
    const at = route.path.getPointAtLength(along);
    dot.style.transform = `translate(${at.x}px, ${at.y}px)`;
    dot.style.visibility = along > 1 && along < route.total - 1 ? 'visible' : 'hidden';

    for (const img of drift) {
      const r = img.parentElement.getBoundingClientRect();
      if (r.bottom > -100 && r.top < view + 100) img.style.transform = `translateY(${mix(7, -7, clamp((r.top + r.height / 2) / view))}%)`;
    }
    const w = wall[0].parentElement.parentElement.getBoundingClientRect();
    if (w.top < view && w.bottom > 0) {
      const lit = between(view * 0.72 - w.top, 0, w.height) * wall.length;
      wall.forEach((a, i) => a.style.setProperty('--lit', i < lit ? 1 : 0));
    } else if (w.bottom <= 0) for (const a of wall) a.style.setProperty('--lit', 1);

    const r = tongues.getBoundingClientRect();
    if (r.top < view && r.bottom > 0 && !row.querySelector(':focus-visible')) { // stays put for people using a keyboard
      const extra = row.scrollWidth - innerWidth;
      const pass = between(view - r.top, r.height * 0.6, view + r.height * 0.4);
      row.style.transform = `translateX(${(rtl ? 1 : -1) * extra * pass}px)`;
    }
    return along === target;
  }

  let stopped = false;
  let waiting = 0;
  function frame(now) {
    waiting = 0;
    if (stopped) return;
    pace = clamp((now - last) / (1000 / 60), 0.25, 6);
    last = now;
    if (shown < 0) shown = scrollY;
    const gap = scrollY - shown;
    shown = Math.abs(gap) < 0.4 ? scrollY : shown + gap * glide(0.18);
    opening = 1 - (1 - clamp((now - born) / 900)) ** 4;
    const p = clamp((shown - size.heroTop) / size.run);
    if (shown < size.heroTop + hero.offsetHeight + 50) drawHero(p);
    const settled = drawJourney(shown);
    if (shown !== scrollY || !settled || opening < 1) wake();
  }
  const wake = () => { waiting ||= requestAnimationFrame(frame); };

  const seen = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      target.classList.add('is-here');
      seen.unobserve(target);
    }
  }, { rootMargin: '0px 0px -28% 0px' });
  for (const el of document.querySelectorAll('[data-reveal]')) seen.observe(el);

  /** Goes back to the still page, for example when the text is made much bigger. */
  function stop() {
    stopped = true;
    root.classList.remove('motion');
    for (const el of [windowEl, photo, promise, $('hero-text'), row, ...drift]) el.removeAttribute('style');
    for (const path of route.paths) path.removeAttribute('style');
    for (const el of [...words, ...wall]) el.style.removeProperty('--lit');
    dot.style.visibility = 'hidden';
    drawRoute();
  }
  const resized = () => {
    if (stopped) { drawRoute(); return; }
    if (!sceneFits()) { stop(); return; }
    if (layout() === laidOut) return;
    measure();
    wake();
  };
  measure();
  windowEl.classList.add('is-ready');
  addEventListener('scroll', wake, { passive: true });
  const sizes = new ResizeObserver(resized);
  for (const el of [journey, stage, $('hero-text')]) sizes.observe(el);

  // Moving by keyboard: bring whatever has focus to where it can be seen.
  $('hero-text').addEventListener('focusin', () => { if (scrollY > size.heroTop + size.run * 0.08) scrollTo({ top: 0 }); });
  promise.addEventListener('focusin', () => {
    const p = (scrollY - size.heroTop) / size.run;
    if (p < 0.74 || p > 1) scrollTo({ top: size.heroTop + size.run * 0.85 });
  });
  row.addEventListener('focusin', (event) => {
    if (!event.target.matches(':focus-visible')) return;
    row.style.transform = 'none';
    event.target.scrollIntoView({ block: 'nearest', inline: 'center' });
  });
  wake();
}

/** Puts each word in its own box so they can light up one by one. Screen readers still get one sentence. */
function splitWords(el) {
  const text = el.textContent;
  const spaced = !['zh', 'ja'].includes(lang);
  const parts = spaced ? text.split(/(\s+)/)
    : Intl.Segmenter ? [...new Intl.Segmenter(lang, { granularity: 'word' }).segment(text)].map((s) => s.segment) : [text];
  const words = [];
  const view = document.createElement('span');
  view.setAttribute('aria-hidden', 'true');
  for (const part of parts) {
    if (!part.trim()) { view.append(part); continue; }
    const word = Object.assign(document.createElement('span'), { className: 'word', textContent: part });
    words.push(word);
    view.append(word);
  }
  const whole = Object.assign(document.createElement('span'), { className: 'sr-only', textContent: text });
  el.replaceChildren(whole, view);
  return words;
}
