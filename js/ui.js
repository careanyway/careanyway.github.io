// Builds the pieces of the page. Text from the data file is only ever added as text,
// never as HTML, so a typo in a listing cannot break the page.
import { categoryFor } from './categories.js';
import { fold } from './data.js';
import { COST_LABELS } from './filters.js';
import { formatDate, lang, number, t, tn } from './i18n.js';
import { HRSA_ABOUT } from './national.js';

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
  target: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  place: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  map: '<path d="m9 4-5 2v14l5-2 6 2 5-2V4l-5 2zM9 4v14M15 6v14"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.5v.2"/>',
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

/** Quick filter buttons: [{ key, label, count, on, title, category, onToggle }]. */
export function renderChips(el, chips) {
  const focused = el.contains(document.activeElement) && document.activeElement.dataset.key;
  el.replaceChildren(...chips.map((c) => h('button', {
    type: 'button',
    class: `chip${c.category ? '' : ' chip-toggle'}`,
    'data-key': c.key,
    'aria-pressed': String(c.on),
    disabled: !c.on && c.count === 0,
    title: c.title,
    onclick: c.onToggle,
  },
  c.category && categoryMark(c.category),
  h('span', { class: 'chip-label' }, c.label),
  h('span', { class: 'chip-count' }, number(c.count)),
  c.on && icon('x'))));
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

function verifiedText(p) {
  if (!p.verifiedOn) return t('No verified date on file');
  const date = formatDate(p.verifiedOn);
  return {
    phone: t('Last verified {date} by phone', { date }),
    email: t('Last verified {date} by email', { date }),
    website: t('Last verified {date} on the official website', { date }),
  }[p.verified_by] || t('Last verified {date}', { date });
}

function badge(place, okText) {
  return place.isStale
    ? h('span', { class: 'badge badge-stale' }, icon('clock'), t('May be out of date. Please call first.'))
    : h('span', { class: 'badge badge-ok' }, icon('check'), okText || t('Verified {date}', { date: formatDate(place.verifiedOn) }));
}

/** What someone should know before going, from the "setting" and "seasonal" columns of the official list. */
const siteNotes = (p) => [
  p.setting === 'school' && t('At a school. May see students only.'),
  p.setting === 'mobile' && t('Mobile clinic. Call to ask where it will be.'),
  p.seasonal && t('Open only part of the year.'),
].filter(Boolean);

const categoryPill = (c) =>
  h('span', { class: 'pill', style: categoryStyle(c) }, categoryMark(c), t(c.short || c.label));

/** A link that dials the number, and the extension after a pause. Empty if the number is not complete. */
function phoneHref(phone) {
  const [main, extension] = String(phone || '').split(/\s*(?:ext\.?|x)\s*/i);
  const digits = main.replace(/\D/g, '');
  if (digits.length < 10) return '';
  return `tel:+${digits.length === 10 ? '1' : ''}${digits}${extension ? `,${extension.replace(/\D/g, '')}` : ''}`;
}

export const formatMiles = (miles) =>
  (miles < 0.1 ? t('Less than 0.1 mi') : t('{n} mi', { n: miles < 10 ? number(miles, 1) : number(Math.round(miles)) }));

/** Names and addresses stay in English, and screen readers should say them that way. */
const english = lang === 'en' ? null : 'en';

/** The list. Each row is a real link, so it works with the keyboard and can be shared. */
export function renderList(el, places, { selectedId, distances, showKind, hrefFor, onSelect }) {
  el.replaceChildren(...places.map((p) => {
    const miles = distances?.get(p.id);
    const summary = !p.official && (p.cost_info || p.who_qualifies);
    const notes = siteNotes(p);
    const call = phoneHref(p.phone);
    return h('li', { class: `place${p.id === selectedId ? ' is-selected' : ''}`, 'data-id': p.id },
      h('h3', { class: 'place-name' }, h('a', {
        href: hrefFor(p.id),
        lang: english,
        'aria-current': p.id === selectedId ? 'true' : null,
        onclick: (event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey) return;
          event.preventDefault();
          onSelect(p.id);
        },
      }, p.name)),
      miles != null && h('p', { class: 'place-miles' }, formatMiles(miles)),
      h('p', { class: 'place-address', lang: english }, [p.address, p.city].filter(Boolean).join(', ')),
      summary && h('p', { class: 'place-summary' }, summary),
      notes.length > 0 && h('p', { class: 'place-note' }, icon('info'), h('span', {}, notes.join(' '))),
      showKind && h('div', { class: 'place-kind' }, categoryPill(categoryFor(p.category)),
        p.official ? h('span', { class: 'from-list' }, t('Official list')) : badge(p)),
      call && h('a', { class: 'btn btn-soft place-call', href: call, 'aria-label': `${t('Call {phone}', { phone: p.phone })}, ${p.name}` },
        icon('phone'), t('Call {phone}', { phone: p.phone })));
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
  yes: t('You need an appointment.'),
  no: t('You do not need an appointment.'),
  varies: t('You may need an appointment. Call to ask.'),
};
const WALK_INS = {
  yes: t('Walk-ins are accepted.'),
  no: t('Walk-ins are not accepted.'),
  varies: t('Walk-ins are sometimes accepted. Call to ask.'),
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
  const outside = /^https?:/.test(href);
  return h('a', {
    class: `btn action ${primary ? 'btn-primary' : 'btn-secondary'}`,
    href,
    target: outside ? '_blank' : null,
    rel: outside ? 'noopener' : null,
  }, icon(name), label, outside && h('span', { class: 'sr-only' }, ` ${t('(opens a new tab)')}`));
}

const outsideLink = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text,
  h('span', { class: 'sr-only' }, ` ${t('(opens a new tab)')}`));

/** What we can honestly say about a place from the official list. */
function officialSections(p) {
  const notes = [...siteNotes(p), p.setting === 'hospital' && t('At a hospital.')].filter(Boolean);
  const hours = p.hours_per_week ? `${tn('Open about {n} hours a week.', p.hours_per_week)} ` : '';
  return [
    section(t('Good to know'), bullets(notes)),
    section(t('Hours'), paragraph(hours + t('The official list does not say which days or times. Call before you go.'))),
    section(t('Cost'), h('p', {}, t('Health centers set fees by income and family size, and must serve everyone, even people who cannot pay.'), ' ',
      outsideLink(HRSA_ABOUT, t('How health centers work')))),
    section(t('Services'), paragraph(t('Health centers treat medical, dental, mental health, and other needs. Not every location offers everything, so ask what this one does.'))),
    section(t('What to ask when you call'), bullets([
      t('Are you taking new patients? How soon can I be seen?'),
      t('What will it cost with my income? Is there a sliding fee?'),
      t('What should I bring to the first visit?'),
      t('Is there someone who speaks my language?'),
    ])),
    section(t('Run by'), p.org && fold(p.org) !== fold(p.name) && h('p', { lang: english }, p.org)),
  ];
}

export function renderDetail(el, place, { miles, from, reportHref, onClose, onShare }) {
  if (!place) return el.replaceChildren();
  const cityLine = [place.city, [place.state, place.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const address = [place.address, cityLine].filter(Boolean).join(', ');
  const directions = address && `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;

  return el.replaceChildren(
    h('div', { class: 'detail-bar' },
      h('button', { type: 'button', class: 'btn btn-ghost detail-back', onclick: onClose }, icon('left'), t('Back to list')),
      h('button', { type: 'button', class: 'btn btn-ghost btn-compact detail-share', onclick: onShare }, icon('link'), t('Copy link')),
      h('button', { type: 'button', class: 'icon-btn detail-close', 'aria-label': t('Close details'), onclick: onClose }, icon('x'))),
    h('div', { class: 'detail-body' },
      h('header', { class: 'detail-head' },
        categoryPill(categoryFor(place.category)),
        h('h2', { id: 'detail-name', tabindex: '-1', lang: english }, place.name),
        address && h('p', { class: 'detail-address', lang: english }, address),
        miles != null && h('p', { class: 'detail-address' }, from(formatMiles(miles))),
        !place.official && h('div', { class: 'detail-verified' }, badge(place, verifiedText(place)), place.isStale && h('span', {}, verifiedText(place)))),
      h('div', { class: 'actions' },
        actionButton('phone', t('Call {phone}', { phone: place.phone }), phoneHref(place.phone), true),
        actionButton('route', t('Directions'), directions),
        actionButton('globe', t('Website'), place.website)),
      place.official && h('p', { class: 'detail-source' }, icon('info'), h('span', {},
        t('From the U.S. government list dated {date}. We have not checked this place ourselves, so call first.', { date: formatDate(place.listDate) }),
        place.isStale && ` ${t('This copy of the list is getting old.')}`)),
      ...(place.official ? officialSections(place) : [
        section(t('Hours'), paragraph(place.hours)),
        section(t('Services'), tags(place.services)),
        section(t('Accepts'), bullets(place.accepts)),
        section(t('Who qualifies'), paragraph(place.who_qualifies)),
        section(t('Cost'), paragraph(place.cost_info)),
        section(t('Languages'), paragraph(place.languages.join(', '))),
        section(t('Walk-ins and appointments'), paragraph(WALK_INS[place.walk_ins]), paragraph(APPOINTMENT[place.appointment_required])),
      ]),
      section(t('Phone'), !phoneHref(place.phone) && place.phone && h('p', {}, place.phone)),
      section(t('Notes'), paragraph(place.notes)),
      h('div', { class: 'detail-foot' },
        place.source_url && h('a', { href: place.source_url, target: '_blank', rel: 'noopener' },
          icon('globe'), place.official ? t('Look it up on the government site') : t('See the official source'), h('span', { class: 'sr-only' }, ` ${t('(opens a new tab)')}`)),
        h('a', { href: reportHref }, icon('flag'), t('Report a mistake')))),
  );
}

/** Builds the filter form once the data is known. */
export function renderFilterForm(form, { categories, services, languages, hasOwn, days, onChange }) {
  const box = (name, value, label) => h('label', { class: 'tick' },
    h('input', { type: 'checkbox', name, value }), h('span', {}, label));
  const groupOf = (title, name, items, extraClass = '') => items.length > 0 &&
    h('fieldset', { class: `filter-group ${extraClass}` }, h('legend', {}, title),
      h('div', { class: 'ticks' }, items.map((i) => box(name, i.value, i.label))));

  form.replaceChildren(...[
    categories.length > 1 && groupOf(t('Kind of place'), 'category', categories.map((c) => ({ value: c.key, label: t(c.label) })), 'only-mobile'),
    groupOf(t('Services'), 'service', services),
    groupOf(t('Languages'), 'language', languages),
    hasOwn && groupOf(t('Cost'), 'cost', Object.entries(COST_LABELS).map(([value, label]) => ({ value, label: t(label) }))),
    hasOwn && h('fieldset', { class: 'filter-group' }, h('legend', {}, t('More choices')),
      h('div', { class: 'ticks' },
        box('walkIns', '1', t('Walk-ins accepted')),
        box('recent', '1', t('Checked by us in the last {n} days', { n: days })))),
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
