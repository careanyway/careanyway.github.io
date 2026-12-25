// Builds the pieces of the page. Text from the data file is only ever added as text,
// never as HTML, so a typo in a listing cannot break the page.
import { categoryFor } from './categories.js';

const ICONS = {
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><path d="M12 6.5v6M9 9.5h6"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
};

const svg = (inner) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;

/** Small element builder: h('p', { class: 'note' }, 'Hello'). Skips empty children. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'style') el.style.cssText = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false && c !== ''));
  return el;
}

export function icon(name) {
  const holder = document.createElement('template');
  holder.innerHTML = svg(ICONS[name] || name);
  return holder.content.firstChild;
}

const categoryStyle = (c) => `--cat:${c.color};--cat-dark:${c.colorDark}`;

/** Category icon on its color and shape. Matches the map marker. */
export const categoryMark = (c) =>
  h('span', { class: `mark mark-${c.shape}`, style: categoryStyle(c) }, icon(c.icon));

export function renderChips(el, categories, { counts, selected, onToggle }) {
  const focused = el.contains(document.activeElement) && document.activeElement.dataset.key;
  el.replaceChildren(...categories.map((c) => {
    const on = selected.has(c.key);
    const count = counts.get(c.key) || 0;
    return h('button', {
      type: 'button',
      class: 'chip',
      'data-key': c.key,
      'aria-pressed': String(on),
      disabled: !on && count === 0,
      title: c.description,
      onclick: () => onToggle(c.key),
    },
    categoryMark(c),
    h('span', { class: 'chip-label' }, c.label),
    h('span', { class: 'chip-count' }, String(count)),
    on && icon('x'));
  }));
  if (focused) el.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
}

/** Empty, no results, and error messages. */
export function renderState(el, { iconName = 'pin', title, text, action } = {}) {
  el.replaceChildren(...(title ? [h('div', { class: 'state' },
    h('span', { class: 'state-icon' }, icon(iconName)),
    h('h2', { class: 'state-title' }, title),
    text && h('p', {}, text),
    action && h(action.href ? 'a' : 'button', {
      class: 'btn btn-secondary',
      type: action.href ? null : 'button',
      href: action.href,
      onclick: action.onClick,
    }, action.label),
  )] : []));
}

export const renderNames = (el, places) =>
  el.replaceChildren(...places.map((p) => h('li', { class: 'card' }, categoryMark(categoryFor(p.category)), ' ', p.name)));
