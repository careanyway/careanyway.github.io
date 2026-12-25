// The panel at the bottom of the phone layout. It stops at three heights: peek, half, and full.
// Works by dragging, by tapping the handle, and with the arrow keys.
import { t } from './i18n.js';

const ORDER = ['peek', 'half', 'full'];
const PEEK = 100;
const SEARCH_BAR = 68; // space left at the top so search stays visible at full height
const LABELS = {
  peek: t('Results panel, mostly closed. Tap or use the up and down arrow keys to resize.'),
  half: t('Results panel, half open. Tap or use the up and down arrow keys to resize.'),
  full: t('Results panel, fully open. Tap or use the up and down arrow keys to resize.'),
};

export function createSheet({ layout, sheet, handle, head, scroller }) {
  let snap = 'half';

  const heights = () => {
    const room = layout.clientHeight;
    const full = Math.max(PEEK * 2, room - SEARCH_BAR);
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
  }

  const step = (by) => set(ORDER[Math.min(2, Math.max(0, ORDER.indexOf(snap) + by))]);

  const cycle = () => set(ORDER[(ORDER.indexOf(snap) + 1) % 3]);

  let drag = null;
  let handledAt = 0; // when a touch was last dealt with, so the click that follows it is ignored

  function onDown(event) {
    if (event.button || (event.target.closest('button') && event.target !== handle)) return;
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

  new ResizeObserver(() => { if (!drag) setHeight(heights()[snap]); }).observe(layout);
  set('half');

  return {
    set,
    /** Height the map should plan around. At full height the map is hidden, so plan for half. */
    coveredHeight: () => heights()[snap === 'full' ? 'half' : snap],
  };
}
