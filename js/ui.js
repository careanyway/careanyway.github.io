// Builds the pieces of the page. Text from the data file is only ever added as text,
// never as HTML, so a typo in a listing cannot break the page.
import { categoryFor } from './categories.js';
import { checkOf, fold } from './data.js';
import { COST_LABELS } from './filters.js';
import { formatDate, lang, number, t, tn } from './i18n.js';
import { HRSA_ABOUT } from './national.js';

/** Keeps a phone number on one line, with an invisible joiner after each dash. */
const unbroken = (phone) => (phone || '').replace(/-/g, '-\u2060');

const ICONS = {
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  target: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  up: '<path d="M12 21V4M5 11l7-7 7 7"/>',
  copy: '<path d="M9 9h11v11H9z"/><path d="M15 5V4H4v11h1"/>',
  place: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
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
  h('span', { class: 'chip-count' }, number(c.count)))));
  if (focused) el.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
}

/** Empty, no results, and error messages. */
export function renderState(el, { title, text, action } = {}) {
  el.replaceChildren(...(title ? [h('div', { class: 'state' },
    h('h2', { class: 'state-title' }, title),
    text && h('p', {}, text),
    action && h(action.href ? 'a' : 'button', {
      class: 'btn',
      type: action.href ? null : 'button',
      href: action.href,
      onclick: action.onClick,
    }, action.label),
  )] : []));
}

function verifiedText(p) {
  if (!p.verifiedOn) return t('We don’t have a verified date');
  const date = formatDate(p.verifiedOn);
  return {
    phone: t('Last verified {date} by phone', { date }),
    email: t('Last verified {date} by email', { date }),
    website: t('Last verified {date} on the official website', { date }),
  }[p.verified_by] || t('Last verified {date}', { date });
}

function badge(place, okText) {
  return place.isStale
    ? h('span', { class: 'badge badge-stale' }, icon('clock'), t('This may be out of date, so call first.'))
    : h('span', { class: 'badge badge-ok' }, icon('check'), okText || t('Verified {date}', { date: formatDate(place.verifiedOn) }));
}

/** What someone should know before going, from the "setting" and "seasonal" columns of the official list. */
const siteNotes = (p) => [
  p.setting === 'school' && t('In a school. May only see students.'),
  p.setting === 'mobile' && t('Mobile clinic. Call to ask where it will be.'),
  p.seasonal && t('Open only part of the year.'),
  p.closed && t('They told us this place is closed.'),
].filter(Boolean);

function waitText(days) {
  if (!Number.isFinite(days)) return '';
  if (days === 0) return t('First visit the same day');
  if (days < 14) return tn('First visit in about {n} days', days);
  if (days < 60) return tn('First visit in about {n} weeks', Math.round(days / 7));
  return tn('First visit in about {n} months', Math.round(days / 30));
}

function lowestCost(dollars) {
  if (!Number.isFinite(dollars)) return '';
  return dollars === 0 ? t('First visit can be free without insurance')
    : t('First visit from {price} without insurance', { price: `$${number(dollars)}` });
}

/** The answers that matter most, from our own call: new patients, the wait, and the price. */
function whatTheySaid(p) {
  if (p.closed) return {};
  return {
    patients: { yes: t('Taking new patients'), no: t('Not taking new patients right now'), waitlist: t('New patients go on a waiting list') }[p.new_patients],
    wait: waitText(p.wait_days),
    cost: lowestCost(p.lowest_cost),
  };
}

const categoryPill = (c) =>
  h('span', { class: 'pill', style: categoryStyle(c) }, categoryMark(c), t(c.short || c.label));

/** A link that dials the number, and the extension after a pause. Empty if the number is not complete. */
function phoneHref(phone) {
  const [main, extension] = String(phone || '').split(/\s*(?:ext\.?|x)\s*/i);
  const digits = main.replace(/\D/g, '');
  if (digits.length < 10) return '';
  return `tel:+${digits.length === 10 ? '1' : ''}${digits}${extension ? `,${extension.replace(/\D/g, '')}` : ''}`;
}

/** "2124 Ogden Ave, Suite 201, Aurora, IL 60504" */
export const fullAddress = (p) =>
  [p.address, p.city, [p.state, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');

export const formatMiles = (miles) =>
  (miles < 0.1 ? t('Less than 0.1 mi') : t('{n} mi', { n: miles < 10 ? number(miles, 1) : number(Math.round(miles)) }));

/** Names and addresses stay in English, and screen readers should say them that way. */
const english = lang === 'en' ? null : 'en';
/** Kept left to right, or Arabic and Urdu would move the street number to the other end. */
const addressText = (text) => h('bdi', { dir: 'ltr', lang: english }, text);

/** The list. Each row is a real link, so it works with the keyboard and can be shared. */
export function renderList(el, places, { selectedId, distances, numbered, showKind, hrefFor, onSelect, onDirections }) {
  el.replaceChildren(...places.map((p, i) => {
    const miles = distances?.get(p.id);
    const summary = !p.official && (p.cost_info || p.who_qualifies);
    const notes = siteNotes(p);
    const call = phoneHref(p.phone);
    const check = checkOf(p);
    const said = check && !check.isStale ? whatTheySaid(p) : {};
    return h('li', { class: `place${numbered ? ' has-no' : ''}${p.id === selectedId ? ' is-selected' : ''}`, 'data-id': p.id },
      numbered && h('span', { class: 'place-no' }, String(i + 1)),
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
      h('p', { class: 'place-address' }, addressText(fullAddress(p))),
      h('p', { class: 'place-said' }, [said.patients, said.wait].filter(Boolean).join(' · ')),
      summary && h('p', { class: 'place-summary' }, summary),
      notes.length > 0 && h('p', { class: 'place-note' }, notes.join(' ')),
      (showKind || check) && h('div', { class: 'place-kind' }, showKind && categoryPill(categoryFor(p.category)),
        check ? badge(check) : h('span', { class: 'from-list' }, t('Official list'))),
      h('div', { class: 'place-acts' },
        call && h('a', { class: 'btn btn-call place-call', href: call, 'aria-label': `${t('Call {phone}', { phone: p.phone })}, ${p.name}` },
          t('Call {phone}', { phone: unbroken(p.phone) })),
        p.onMap && h('button', { type: 'button', class: 'btn place-go', 'aria-label': `${t('Directions')}, ${p.name}`, onclick: () => onDirections(p.id) }, t('Directions'))));
  }));
}

/** The little list on the map for places that share one address. */
export const stackList = (places, onPick) => h('div', {},
  h('p', { class: 'stack-title' }, tn('{n} places at this address', places.length)),
  h('ul', {}, places.map((p) => h('li', {}, h('button', { type: 'button', class: 'text-btn', lang: english, onclick: () => onPick(p.id) }, p.name)))));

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
  no: t('You don’t need an appointment.'),
  varies: t('You may need an appointment, so call to ask.'),
};
const WALK_INS = {
  yes: t('You can walk in.'),
  no: t('You can’t just walk in.'),
  varies: t('You can sometimes walk in. Call to ask.'),
};

const section = (title, ...content) => {
  const filled = content.flat().filter(Boolean);
  return filled.length > 0 && h('section', {}, h('h3', {}, title), ...filled);
};
const paragraph = (text) => text && h('p', {}, text);
const bullets = (items) => items.length > 0 && h('ul', { class: 'bullets' }, items.map((item) => h('li', {}, item)));

function actionLink(label, href, call) {
  if (!href) return null;
  const outside = /^https?:/.test(href);
  return h('a', {
    class: call ? 'btn btn-call action' : 'btn',
    href,
    target: outside ? '_blank' : null,
    rel: outside ? 'noopener' : null,
  }, label, outside && h('span', { class: 'sr-only' }, ` ${t('(opens a new tab)')}`));
}

const outsideLink = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text,
  h('span', { class: 'sr-only' }, ` ${t('(opens a new tab)')}`));

/** What we can honestly say about a place from the official list. */
function officialSections(p) {
  const notes = [...siteNotes({ ...p, closed: false }), p.setting === 'hospital' && t('At a hospital.')].filter(Boolean);
  const hours = p.hours_per_week ? `${tn('Open about {n} hours a week.', p.hours_per_week)} ` : '';
  return [
    section(t('Before you go'), bullets(notes)),
    section(t('Hours'), paragraph(p.hours || hours + t('The list doesn’t say which days or times, so call before you go.'))),
    section(t('Who qualifies'), paragraph(p.who_qualifies)),
    section(t('Cost'), h('p', {}, t('What you pay depends on your income and family size. They have to see everyone, even people who can’t pay.'), ' ',
      outsideLink(HRSA_ABOUT, t('How health centers work'))), paragraph(p.cost_info)),
    section(t('Languages'), paragraph(p.languages.join(', '))),
    section(t('Walk-ins and appointments'), paragraph(WALK_INS[p.walk_ins]), paragraph(APPOINTMENT[p.appointment_required])),
    section(t('Services'), bullets(p.services), paragraph(t('Health centers do medical, dental, mental health, and other care. Not every location does everything, so ask what this one does.'))),
    section(t('What to ask when you call'), bullets([
      t('Are you taking new patients? How soon can I be seen?'),
      t('What will it cost with my income? Is there a sliding fee?'),
      t('What should I bring to the first visit?'),
      t('Is there someone who speaks my language?'),
    ]), h('p', {}, h('a', { href: 'first-visit.html' }, t('More help for your first visit')))),
    section(t('Run by'), p.org && fold(p.org) !== fold(p.name) && h('p', { lang: english }, p.org)),
  ];
}

export function renderDetail(el, place, { miles, from, reportHref, trip, onClose, onShare, onDirections, onCopy }) {
  if (!place) return el.replaceChildren();
  const address = fullAddress(place);
  const check = checkOf(place);
  const said = check ? Object.values(whatTheySaid(place)).filter(Boolean) : [];

  return el.replaceChildren(
    h('div', { class: 'detail-bar' },
      h('button', { type: 'button', class: 'text-btn detail-back', onclick: onClose }, t('Back to list')),
      h('button', { type: 'button', class: 'text-btn detail-share', onclick: onShare }, t('Copy link')),
      h('button', { type: 'button', class: 'icon-btn detail-close', 'aria-label': t('Close details'), onclick: onClose }, icon('x'))),
    h('div', { class: 'detail-body' },
      h('header', { class: 'detail-head' },
        !place.official && categoryPill(categoryFor(place.category)),
        h('h2', { id: 'detail-name', tabindex: '-1', lang: english }, place.name),
        place.closed && h('p', { class: 'place-note' }, t('They told us this place is closed.')),
        address && h('p', { class: 'detail-address' }, addressText(address), ' ',
          h('button', { type: 'button', class: 'text-btn', onclick: () => onCopy(address) }, t('Copy address'))),
        miles != null && h('p', { class: 'detail-miles' }, from(formatMiles(miles))),
        check && h('div', { class: 'detail-verified' }, badge(check, verifiedText(check)), check.isStale && h('span', {}, verifiedText(check)))),
      h('div', { class: 'actions' },
        actionLink(t('Call {phone}', { phone: unbroken(place.phone) }), phoneHref(place.phone), true),
        place.onMap && h('button', { type: 'button', class: 'btn action-go', 'aria-expanded': String(Boolean(trip)), onclick: onDirections }, t('Directions')),
        actionLink(t('Website'), place.website)),
      trip,
      said.length > 0 && section(t('What they told us'), bullets(said), paragraph(t('This can change fast, so ask again when you call.'))),
      place.official && h('p', { class: 'detail-source' }, h('span', {},
        check ? t('From the U.S. government’s list of {date}. We’ve checked this place ourselves too.', { date: formatDate(place.listDate) })
          : t('From the U.S. government’s list of {date}. We haven’t checked this place ourselves, so call first.', { date: formatDate(place.listDate) }),
        place.isStale && ` ${t('This copy of the list is getting old.')}`)),
      ...(place.official ? officialSections(place) : [
        section(t('Hours'), paragraph(place.hours)),
        section(t('Services'), bullets(place.services)),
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
          place.official ? t('Look it up on the government site') : t('See the official source'), h('span', { class: 'sr-only' }, ` ${t('(opens a new tab)')}`)),
        h('a', { href: reportHref }, t('Report a mistake')))),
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
