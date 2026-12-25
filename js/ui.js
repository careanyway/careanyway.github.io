// Builds the pieces of the page. Text from the data file is only ever added as text,
// never as HTML, so a typo in a listing cannot break the page.
import { categoryFor } from './categories.js';
import { COST_LABELS } from './filters.js';

const ICONS = {
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><path d="M12 6.5v6M9 9.5h6"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  phone: '<path d="M8.5 4H5.5A1.5 1.5 0 0 0 4 5.6 15.5 15.5 0 0 0 18.4 20a1.5 1.5 0 0 0 1.6-1.5v-3l-4.5-1.5-1.5 2a12 12 0 0 1-6-6l2-1.5z"/>',
  route: '<path d="M12 3 21 12l-9 9-9-9z"/><path d="M9 14v-2.5h6M13 9l2.5 2.5L13 14"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7L12.5 6"/><path d="M14 10a4 4 0 0 0-5.7 0l-3.5 3.5a4 4 0 0 0 5.7 5.7l1-1.2"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  flag: '<path d="M6 21V4M6 5h11l-2 4 2 4H6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  alert: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V13M12 16v.2"/>',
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

const formatDate = (date) =>
  date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

const HOW = { phone: 'by phone', email: 'by email', website: 'on the official website' };
const verifiedText = (p) =>
  p.verifiedOn
    ? `Last verified ${formatDate(p.verifiedOn)}${HOW[p.verified_by] ? ` ${HOW[p.verified_by]}` : ''}`
    : 'No verified date on file';

function badge(place, okText) {
  return place.isStale
    ? h('span', { class: 'badge badge-stale' }, icon('clock'), 'May be out of date. Please call first.')
    : h('span', { class: 'badge badge-ok' }, icon('check'), okText || `Verified ${formatDate(place.verifiedOn)}`);
}

const categoryPill = (c) =>
  h('span', { class: 'pill', style: categoryStyle(c) }, categoryMark(c), c.short || c.label);

export const formatMiles = (miles) => (miles < 0.1 ? 'Less than 0.1 mi' : `${miles.toFixed(miles < 10 ? 1 : 0)} mi`);

/** The list. Each card is a real link, so it works with the keyboard and can be shared. */
export function renderList(el, places, { selectedId, distances, hrefFor, onSelect }) {
  el.replaceChildren(...places.map((p) => {
    const miles = distances?.get(p.id);
    const summary = p.cost_info || p.who_qualifies;
    return h('li', { class: `card place${p.id === selectedId ? ' is-selected' : ''}`, 'data-id': p.id },
      h('div', { class: 'place-main' },
        h('h3', { class: 'place-name' }, h('a', {
          href: hrefFor(p.id),
          'aria-current': p.id === selectedId ? 'true' : null,
          onclick: (event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey) return;
            event.preventDefault();
            onSelect(p.id);
          },
        }, p.name)),
        h('div', { class: 'place-meta' },
          categoryPill(categoryFor(p.category)),
          (p.city || miles != null) && h('span', {}, [p.city, miles != null && formatMiles(miles)].filter(Boolean).join(' · '))),
        summary && h('p', { class: 'place-summary' }, summary),
        badge(p)),
      icon('right'));
  }));
}

export function markSelected(el, id) {
  for (const card of el.querySelectorAll('.place')) {
    const on = card.dataset.id === id;
    card.classList.toggle('is-selected', on);
    const link = card.querySelector('a');
    if (on) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
}

const APPOINTMENT = {
  yes: 'You need an appointment.',
  no: 'You do not need an appointment.',
  varies: 'You may need an appointment. Call to ask.',
};
const WALK_INS = {
  yes: 'Walk-ins are accepted.',
  no: 'Walk-ins are not accepted.',
  varies: 'Walk-ins are sometimes accepted. Call to ask.',
};

const section = (title, ...content) => {
  const filled = content.flat().filter(Boolean);
  return filled.length > 0 && h('section', {}, h('h3', {}, title), ...filled);
};
const paragraph = (text) => text && h('p', {}, text);
const tags = (items) => items.length > 0 && h('ul', { class: 'tags' }, items.map((item) => h('li', {}, item)));
const bullets = (items) => items.length > 0 && h('ul', { class: 'bullets' }, items.map((item) => h('li', {}, item)));

function actionButton(name, label, href, primary) {
  if (!href) return null;
  const outside = href.startsWith('https:');
  return h('a', {
    class: `btn action ${primary ? 'btn-primary' : 'btn-secondary'}`,
    href,
    target: outside ? '_blank' : null,
    rel: outside ? 'noopener' : null,
  }, icon(name), label, outside && h('span', { class: 'sr-only' }, ' (opens a new tab)'));
}

const phoneHref = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? `tel:+${digits.length === 10 ? '1' : ''}${digits}` : '';
};

export function renderDetail(el, place, { miles, reportHref, onClose, onShare }) {
  if (!place) return el.replaceChildren();
  const cityLine = [place.city, [place.state, place.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const address = [place.address, cityLine].filter(Boolean).join(', ');
  const directions = address && `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;

  return el.replaceChildren(
    h('div', { class: 'detail-bar' },
      h('button', { type: 'button', class: 'btn btn-ghost detail-back', onclick: onClose }, icon('left'), 'Back to list'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-compact detail-share', onclick: onShare }, icon('link'), 'Copy link'),
      h('button', { type: 'button', class: 'icon-btn detail-close', 'aria-label': 'Close details', onclick: onClose }, icon('x'))),
    h('div', { class: 'detail-body' },
      h('header', { class: 'detail-head' },
        categoryPill(categoryFor(place.category)),
        h('h2', { id: 'detail-name', tabindex: '-1' }, place.name),
        address && h('p', { class: 'detail-address' }, address),
        miles != null && h('p', { class: 'detail-address' }, `${formatMiles(miles)} away in a straight line`),
        h('div', { class: 'detail-verified' }, badge(place, verifiedText(place)), place.isStale && h('span', {}, verifiedText(place)))),
      h('div', { class: 'actions' },
        actionButton('phone', 'Call', phoneHref(place.phone), true),
        actionButton('route', 'Directions', directions),
        actionButton('globe', 'Website', place.website)),
      section('Hours', paragraph(place.hours)),
      section('Services', tags(place.services)),
      section('Accepts', bullets(place.accepts)),
      section('Who qualifies', paragraph(place.who_qualifies)),
      section('Cost', paragraph(place.cost_info)),
      section('Languages', paragraph(place.languages.join(', '))),
      section('Walk-ins and appointments', paragraph(WALK_INS[place.walk_ins]), paragraph(APPOINTMENT[place.appointment_required])),
      section('Phone', place.phone && h('p', {}, phoneHref(place.phone) ? h('a', { href: phoneHref(place.phone) }, place.phone) : place.phone)),
      section('Notes', paragraph(place.notes)),
      h('div', { class: 'detail-foot' },
        place.source_url && h('a', { href: place.source_url, target: '_blank', rel: 'noopener' },
          icon('globe'), 'See the official source', h('span', { class: 'sr-only' }, ' (opens a new tab)')),
        h('a', { href: reportHref }, icon('flag'), 'Report a mistake'))),
  );
}

/** Builds the filter form once the data is known. */
export function renderFilterForm(form, { categories, services, languages, days, onChange }) {
  const box = (name, value, label) => h('label', { class: 'tick' },
    h('input', { type: 'checkbox', name, value }), h('span', {}, label));
  const groupOf = (title, name, items, extraClass = '') => items.length > 0 &&
    h('fieldset', { class: `filter-group ${extraClass}` }, h('legend', {}, title),
      h('div', { class: 'ticks' }, items.map((i) => box(name, i.value, i.label))));

  form.replaceChildren(...[
    groupOf('Kind of place', 'category', categories.map((c) => ({ value: c.key, label: c.label })), 'only-mobile'),
    groupOf('Services', 'service', services),
    groupOf('Languages', 'language', languages),
    groupOf('Cost', 'cost', Object.entries(COST_LABELS).map(([value, label]) => ({ value, label }))),
    h('fieldset', { class: 'filter-group' }, h('legend', {}, 'More choices'),
      h('div', { class: 'ticks' },
        box('walkIns', '1', 'Walk-ins accepted'),
        box('recent', '1', `Verified in the last ${days} days`))),
  ].filter(Boolean));
  form.onchange = (event) => onChange(event.target.name, event.target.value, event.target.checked);
  form.onsubmit = (event) => event.preventDefault();
}

export function syncFilterForm(form, filters) {
  for (const input of form.querySelectorAll('input')) {
    const current = filters[input.name];
    input.checked = current instanceof Set ? current.has(input.value) : current;
  }
}

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('is-open');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-open'), 6000);
}
