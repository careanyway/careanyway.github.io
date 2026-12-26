// The "City, state, or ZIP code" box with suggestions. Works with touch, mouse, and the arrow keys.
import { number, t } from './i18n.js';
import { locate, suggest } from './national.js';
import { h, icon } from './ui.js';

const ALWAYS = [
  { type: 'me', label: t('Use my location'), icon: 'target' },
  { type: 'browse', label: t('Browse all states'), icon: 'list' },
];
const HINTS = { zip: t('ZIP code') };

export function createWhere({ input, popup, list, message, clear, onPick }) {
  let label = ''; // the area on screen now
  let items = [];
  let active = -1;
  let turn = 0;

  const isOpen = () => !popup.hidden;

  function draw(next, text = '') {
    items = next;
    active = -1;
    list.replaceChildren(...items.map((item, i) => h('li', {
      id: `where-${i}`,
      class: 'option',
      role: 'option',
      'aria-selected': 'false',
      onpointerdown: (event) => event.preventDefault(), // keep the cursor in the box
      onclick: () => pick(item),
    },
    icon(item.icon || (item.type === 'state' ? 'map' : 'place')),
    h('span', { class: 'option-label' }, item.label),
    item.type === 'state' && h('span', { class: 'option-hint' }, number(item.count)),
    HINTS[item.type] && h('span', { class: 'option-hint' }, HINTS[item.type]))));
    list.hidden = !items.length;
    message.textContent = text;
    message.hidden = !text;
    popup.hidden = !items.length && !text;
    input.setAttribute('aria-expanded', String(items.length > 0));
    input.removeAttribute('aria-activedescendant');
  }

  function close() {
    turn++;
    draw([]);
  }

  function highlight(next) {
    if (!items.length) return;
    list.children[active]?.setAttribute('aria-selected', 'false');
    active = (next + items.length) % items.length;
    const option = list.children[active];
    option.setAttribute('aria-selected', 'true');
    option.scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', option.id);
  }

  function pick(item) {
    close();
    input.value = item.type === 'me' || item.type === 'browse' ? label : item.label;
    clear.hidden = true;
    onPick(item);
  }

  const notFound = (text) => t('We can’t find a city, state, or ZIP code called “{text}”. Check the spelling, or try a ZIP code.', { text });
  const FAILED = t('Search won’t load. Check your connection and try again.');

  async function update() {
    const mine = ++turn;
    const text = input.value.trim();
    clear.hidden = !input.value;
    if (!text) return draw(ALWAYS);
    if (/^\d{1,2}$/.test(text)) return draw([]);
    try {
      const found = await suggest(text);
      if (mine !== turn) return;
      draw(found, found.length || /^\d{5}$/.test(text) ? '' : notFound(text));
    } catch {
      if (mine === turn) draw([], FAILED);
    }
  }

  async function submit() {
    const text = input.value.trim();
    if (active >= 0) return pick(items[active]);
    if (!text || text === label) return close();
    const mine = ++turn;
    try {
      const item = (await suggest(text))[0] || await locate(text);
      if (mine !== turn) return;
      if (item) pick(item);
      else draw([], notFound(text));
    } catch {
      if (mine === turn) draw([], FAILED);
    }
  }

  input.addEventListener('focus', () => {
    input.select();
    if (!isOpen()) draw(ALWAYS);
  });
  input.addEventListener('click', () => { if (!isOpen()) draw(ALWAYS); });
  input.addEventListener('input', update);
  input.addEventListener('blur', () => {
    close();
    input.value = label;
    clear.hidden = true;
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const down = event.key === 'ArrowDown';
      highlight(active < 0 ? (down ? 0 : items.length - 1) : active + (down ? 1 : -1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape' && isOpen()) {
      event.preventDefault();
      close();
      input.value = label;
    }
  });
  clear.addEventListener('pointerdown', (event) => event.preventDefault());
  clear.addEventListener('click', () => {
    input.value = '';
    input.focus();
    update();
  });

  return {
    setLabel(text) {
      label = text;
      if (document.activeElement !== input || !isOpen()) input.value = text;
    },
  };
}
