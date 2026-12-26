// Fills in the "All states" page from the official list's summary file.
import { formatDate, number, t } from './i18n.js';
import { loadSummary } from './national.js';
import { parseDate } from './data.js';
import { h } from './ui.js';

const TERRITORIES = new Set(['AS', 'FM', 'GU', 'MH', 'MP', 'PR', 'PW', 'VI']);

export async function start() {
  const status = document.getElementById('states-status');
  try {
    const { date, total, states } = await loadSummary();
    const fill = (id, list) => document.getElementById(id).replaceChildren(...list.map((s) =>
      h('li', {}, h('a', { href: `index.html?state=${s.code}` },
        h('span', {}, s.name), ' ',
        h('span', { class: 'leader', 'aria-hidden': 'true' }),
        h('span', { class: 'state-count' }, number(s.count))))));
    fill('states', states.filter((s) => !TERRITORIES.has(s.code)));
    fill('territories', states.filter((s) => TERRITORIES.has(s.code)));
    status.textContent = t('{n} health center locations, from the government list dated {date}.', { n: number(total), date: formatDate(parseDate(date)) });
    document.getElementById('state-lists').hidden = false;
  } catch (error) {
    console.warn(error);
    status.textContent = t('We couldn’t load the list of states. Please refresh or try again later.');
  }
  document.getElementById('states-after').hidden = false;
}
