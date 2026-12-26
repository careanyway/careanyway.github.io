// The panel at the bottom of the phone layout. It stops at three heights: peek, half, and full.
// Works by dragging, by tapping the handle, and with the arrow keys.
import { t } from './i18n.js';

const ORDER = ['peek', 'half', 'full'];
const PEEK = 100;
const LABELS = {
  peek: t('Results panel, mostly closed. Tap or use the up and down arrow keys to resize.'),
  half: t('Results panel, half open. Tap or use the up and down arrow keys to resize.'),
  full: t('Results panel, fully open. Tap or use the up and down arrow keys to resize.'),
};

/** `cover` is the search area, which stays visible above the panel. The phone layout opens on the list. */
export function createSheet({ layout, sheet, handle, head, scroller, cover, onChange }) {
  let snap = 'full';

  const heights = () => {
    const room = layout.clientHeight;
    const full = Math.max(PEEK * 2, Math.ceil(room - cover.getBoundingClientRect().height));
    return { peek: PEEK, half: Math.min(full, Math.round(room * 0.52)), full };
  };

  const setHeight = (px) => layout.style.setProperty('--sheet-h', `${px}px`);

  function set(next) {
    snap = next;
    layout.dataset.sheet = next;
    setHeight(heights()[next]);
    handle.setAttribute('aria-expanded', String(next !== 'peek'));
    handle.setAttribute('aria-label', LABELS[next]);
    if (next === 'peek') scroller.scrollTop = 0;
    onChange(next);
  }

  const step = (by) => set(ORDER[Math.min(2, Math.max(0, ORDER.indexOf(snap) + by))]);

  const cycle = () => set(ORDER[(ORDER.indexOf(snap) + 1) % 3]);

  let drag = null;
  let handledAt = 0; // when a touch was last dealt with, so the click that follows it is ignored

  function onDown(event) {
    if (event.button || (event.target.closest('button') && event.target !== handle)) return;
    if (snap === 'full' && event.currentTarget === head) return; // here a swipe should scroll the list
    drag = { y: event.clientY, height: sheet.offsetHeight, lastY: event.clientY, lastTime: event.timeStamp, speed: 0, moved: false };
  }

  function onMove(event) {
    if (!drag) return;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.abs(dy) < 6) return;
      drag.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      sheet.classList.add('is-dragging');
    }
    const time = event.timeStamp - drag.lastTime;
    if (time > 0) drag.speed = (event.clientY - drag.lastY) / time;
    drag.lastY = event.clientY;
    drag.lastTime = event.timeStamp;
    const { peek, full } = heights();
    setHeight(Math.min(full, Math.max(peek, drag.height - dy)));
  }

  function onUp(event) {
    if (!drag) return;
    const { moved, speed, lastTime } = drag;
    drag = null;
    if (!moved) {
      if (event.type === 'pointerup' && event.currentTarget === handle) {
        handledAt = performance.now();
        cycle();
      }
      return;
    }
    handledAt = performance.now();
    sheet.classList.remove('is-dragging');
    const now = sheet.offsetHeight;
    const all = heights();
    const flicked = event.timeStamp - lastTime < 80 && Math.abs(speed) > 0.5;
    if (flicked) {
      const next = speed < 0
        ? ORDER.find((name) => all[name] > now + 1) || 'full'
        : [...ORDER].reverse().find((name) => all[name] < now - 1) || 'peek';
      return set(next);
    }
    set(ORDER.reduce((best, name) => (Math.abs(all[name] - now) < Math.abs(all[best] - now) ? name : best)));
  }

  for (const el of [handle, head]) {
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }

  // Keyboards and screen readers send a click with no touch before it.
  handle.addEventListener('click', () => {
    if (performance.now() - handledAt > 600) cycle();
  });
  handle.addEventListener('keydown', (event) => {
    const action = {
      ArrowUp: () => step(1),
      ArrowDown: () => step(-1),
      Home: () => set('peek'),
      End: () => set('full'),
    }[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  });

  // Someone moving by keyboard into a closed panel should be able to see where they are.
  scroller.addEventListener('focusin', () => {
    if (snap === 'peek') set('half');
  });

  const watch = new ResizeObserver(() => {
    layout.style.setProperty('--cover-h', `${cover.offsetHeight}px`);
    if (!drag) setHeight(heights()[snap]);
  });
  watch.observe(layout);
  watch.observe(cover);
  set('full');

  return {
    set,
    get snap() { return snap; },
    /** Height the map should plan around. At full height the map is hidden, so plan for half. */
    coveredHeight: () => heights()[snap === 'full' ? 'half' : snap],
  };
}
