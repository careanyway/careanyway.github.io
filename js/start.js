// Runs the start page: the search box, and the scrolling scene.
// Nothing here takes over the scroll wheel. The page scrolls as normal, and the drawings follow it.
import { createDots } from './dots.js';
import { lang, number, rtl, t } from './i18n.js';
import { changeLanguage, save } from './settings.js';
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
  const moving = root.classList.contains('motion');
  setUpMotionButton(moving);
  if (moving) animate(nation(), wheel());
  else {
    drawRoute();
    stillNation();
  }
}

/** Some of the drawings move by themselves, so there is always a button to stop them. */
function setUpMotionButton(moving) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const button = $('motion');
  button.hidden = !moving && !stoppedHere();
  const label = moving ? t('Stop the motion') : t('Play the motion');
  button.setAttribute('aria-label', label);
  button.title = label;
  if (!moving) button.querySelector('path').setAttribute('d', 'M8 5v14l11-7z');
  // Only there while something moves, so it never sits on top of the list of states.
  if (moving) {
    const near = new Set();
    const watch = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) near[isIntersecting ? 'add' : 'delete'](target);
      button.classList.toggle('is-away', !near.size);
    });
    for (const el of document.querySelectorAll('.hero, .nation, .stop-media, .tongues')) watch.observe(el);
  }
  button.addEventListener('click', () => {
    save('motion', moving ? 'off' : null);
    location.reload();
  });
}
function stoppedHere() {
  try { return localStorage.getItem('motion') === 'off'; } catch { return false; }
}

// The country, in lights ----------------------------------------------------------
const HOME = [41.7508, -88.1535]; // Naperville, where the map began

async function stillNation() {
  const dots = await createDots($('dots')).catch(() => null);
  if (!dots) return;
  $('nation-stage').classList.add('has-dots');
  const draw = () => { dots.resize(); dots.draw(); };
  draw();
  addEventListener('resize', draw);
}

/** The lights gather into the country, then the view falls toward one town and finds the closest place. */
function nation() {
  const section = $('nation');
  const stage = $('nation-stage');
  const count = $('nation-count');
  const text = $('nation-text');
  const near = $('nation-near');
  const pin = $('nation-pin');
  const you = $('nation-you');
  const path = stage.querySelector('.nation-way path');
  const total = Number(count.textContent.replace(/\D/g, ''));
  let dots = null;
  let goal = null;
  let top = 0;
  let run = 1;
  let p = 0;
  let onScreen = false;
  let stopped = false;
  let end = 1;
  let length = 1;
  let arrival = 1;

  // Screen readers get the real number, not the counting.
  const spoken = Object.assign(document.createElement('span'), { className: 'sr-only', textContent: number(total) });
  count.setAttribute('aria-hidden', 'true');
  count.before(spoken);

  function measure() {
    top = section.getBoundingClientRect().top + scrollY;
    run = section.offsetHeight - stage.clientHeight;
    const [W, H] = [stage.clientWidth, stage.clientHeight];
    let from = [W * 0.5, H * 0.56];
    let to = [W * 0.68, H * 0.72];
    if (dots) {
      dots.resize();
      from = dots.middle();
      goal = dots.find(...HOME);
      end = (Math.min(W, H) * 0.27) / (goal.far * dots.scale());
      to = [from[0] + goal.way[0] * end * dots.scale(), from[1] + goal.way[1] * end * dots.scale()];
    }
    you.style.translate = `${from[0]}px ${from[1]}px`;
    pin.style.translate = `${to[0]}px ${to[1]}px`;
    const bend = (to[0] - from[0]) * 0.5;
    // First to the pin, then on down the page, where the next drawing takes over the line.
    const there = `M${from}C${from[0] + bend} ${from[1]} ${to[0] - bend} ${to[1]} ${to}`;
    path.setAttribute('d', there);
    arrival = path.getTotalLength();
    path.setAttribute('d', `${there}V${H + 6}`);
    length = path.getTotalLength();
    path.style.strokeDasharray = `${length} ${length}`;
    return to[0];
  }

  function draw(y) {
    p = (y - top) / run;
    count.textContent = number(Math.round(total * smooth(between(p, -0.1, 0.34))));
    text.style.opacity = between(p, -0.14, -0.02) * (1 - between(p, 0.5, 0.58));
    near.classList.toggle('is-on', p > 0.76);
    you.classList.toggle('is-on', p > 0.72);
    pin.classList.toggle('is-on', p > 0.89);
    path.style.strokeDashoffset = length - arrival * smooth(between(p, 0.79, 0.91)) - (length - arrival) * between(p, 0.94, 1);
  }

  let shown = 0;
  function frame(now) {
    if (stopped || !onScreen) return;
    requestAnimationFrame(frame);
    if (!dots || document.hidden) return;
    shown += (p - shown) * 0.14;
    const zoom = end ** smooth(between(shown, 0.52, 0.86));
    const share = end > 1 ? (1 - 1 / zoom) / (1 - 1 / end) : 0;
    dots.draw({ gather: between(shown, -0.22, 0.36), zoom, cam: goal.at.map((v) => v * share), time: now / 1000 });
  }
  const watch = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting === onScreen) return;
    onScreen = entry.isIntersecting;
    if (onScreen) { shown = p; requestAnimationFrame(frame); }
  });

  const load = () => createDots($('dots')).then((made) => {
    if (!made || made.still || stopped) { made?.resize(); made?.draw(); return; }
    dots = made;
    api.onReady();
    watch.observe(stage);
  }).catch((error) => console.warn(error));
  // Only when someone scrolls this way, so the first screen has nothing to wait for.
  const nearby = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    nearby.disconnect();
    load();
  }, { rootMargin: '160% 0px' });
  nearby.observe(section);

  const api = {
    measure, draw,
    onReady: measure,
    get bottom() { return top + section.offsetHeight; },
    stop() {
      stopped = true;
      watch.disconnect();
      count.textContent = number(total);
      for (const el of [text, pin, you, path]) el.removeAttribute('style');
      if (dots) { stage.classList.add('has-dots'); dots.resize(); dots.draw(); }
    },
  };
  return api;
}

// The language wheel --------------------------------------------------------------
/** Turns by itself. It waits while someone points at it, touches it, or reaches it by keyboard. */
function wheel() {
  const section = $('tongues');
  const box = section.querySelector('.tongue-wheel');
  const items = [...box.querySelectorAll('li')];
  const says = [...section.querySelectorAll('.says p')];
  const step = 360 / items.length;
  let angle = 0;
  let goal = null; // where the keyboard wants it
  let held = false;
  let front = -1;
  let last = 0;
  let running = false;
  let stopped = false;
  let radius = 0;

  const measure = () => { radius = items[0].offsetHeight / 2 / Math.tan(Math.PI / items.length); };
  function place() {
    items.forEach((li, i) => {
      const turn = (((i * step - angle) % 360) + 540) % 360 - 180;
      const facing = Math.cos((turn * Math.PI) / 180);
      li.style.transform = `translateZ(${-radius}px) rotateX(${-turn}deg) translateZ(${radius}px)`;
      li.style.opacity = 0.58 * between(facing, 0.45, 0.68) + 0.42 * between(facing, 0.84, 0.99);
      li.style.pointerEvents = facing > 0.45 ? '' : 'none'; // still there for the keyboard, which turns the wheel to it
    });
    const now = Math.round((((angle % 360) + 360) % 360) / step) % items.length;
    if (now === front) return;
    front = now;
    items.forEach((li, i) => li.classList.toggle('is-front', i === front));
    says.forEach((p, i) => p.classList.toggle('is-on', i === front));
  }
  function frame(now) {
    if (!running || stopped) return;
    requestAnimationFrame(frame);
    const passed = Math.min(60, now - last);
    last = now;
    if (goal !== null) angle += ((((goal - angle) % 360) + 540) % 360 - 180) * 0.2;
    else if (!held) {
      // Rests a moment on each language, then rolls on to the next.
      const into = ((((angle % step) + step) % step) / step);
      angle += passed * 0.001 * step * (0.18 + 2.1 * Math.sin(Math.PI * into) ** 2);
    }
    place();
  }

  box.addEventListener('pointerenter', () => { held = true; });
  box.addEventListener('pointerleave', () => { held = false; });
  box.addEventListener('focusin', (event) => {
    if (event.target.matches(':focus-visible')) goal = items.indexOf(event.target.closest('li')) * step;
  });
  box.addEventListener('focusout', () => { goal = null; });
  const watch = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting === running) return;
    running = entry.isIntersecting;
    if (running) { last = performance.now(); measure(); requestAnimationFrame(frame); }
  });
  measure();
  angle = Math.max(0, items.findIndex((li) => li.querySelector('button').dataset.lang === lang)) * step;
  place();
  watch.observe(section);
  return {
    measure,
    stop() {
      stopped = true;
      watch.disconnect();
      for (const li of items) li.removeAttribute('style');
    },
  };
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
const PHOTO = { ratio: 2668 / 1500, focus: [0.4, 0.38] }; // where the light is

function animate(land, tongues) {
  const hero = $('hero');
  const stage = $('stage');
  const windowEl = $('window');
  const photo = $('photo');
  const traffic = photo.querySelector('.traffic');
  const ping = $('ping');
  const promise = $('promise');
  const journey = $('journey');
  const dot = $('route-dot');
  const words = splitWords($('promise-text'));
  const wall = [...document.querySelectorAll('.wall-list a')];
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
    traffic.style.scale = photoW / 1500;
    ping.style.translate = `${size.x}px ${size.y + PIN.below * scale}px`;
    tongues.measure();
    drawRoute(land.measure());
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

    ping.classList.toggle('is-on', p < 0.03);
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
    if (shown < land.bottom + 50) land.draw(shown);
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
    land.stop();
    tongues.stop();
    $('motion').hidden = true;
    for (const el of [windowEl, photo, promise, $('hero-text'), ping, traffic, ...drift]) el.removeAttribute('style');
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
  land.onReady = () => { measure(); wake(); };
  addEventListener('scroll', wake, { passive: true });
  const sizes = new ResizeObserver(resized);
  for (const el of [journey, stage, $('hero-text')]) sizes.observe(el);

  // Moving by keyboard: bring whatever has focus to where it can be seen.
  $('hero-text').addEventListener('focusin', () => { if (scrollY > size.heroTop + size.run * 0.08) scrollTo({ top: 0 }); });
  promise.addEventListener('focusin', () => {
    const p = (scrollY - size.heroTop) / size.run;
    if (p < 0.74 || p > 1) scrollTo({ top: size.heroTop + size.run * 0.85 });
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
