import { loadLanguage } from './i18n.js';
import { setUpSettings } from './settings.js';

// SITE SETTINGS. This is the only place you need to edit to set up the site.
export const CONFIG = {
  siteName: 'Care Anyway',
  authorName: '',            // Shown on the start page and the About page. A first name is enough
  contactEmail: 'careanyway.org@gmail.com', // Used by "Report a mistake"
  suggestFormUrl: '',        // Used by "Suggest a place" (a Google Form link works)
  startPlace: 'Naperville, IL',  // The area shown first. mapCenter must be the same place.
  mapCenter: [41.75, -88.16], // as in data/us/cities, so a search for the same city gives the same list
  mapZoom: 11,
  staleAfterDays: 90,
};

const mailto = (subject) =>
  `mailto:${CONFIG.contactEmail}?subject=${encodeURIComponent(subject)}`;

/** Where "Report a mistake" and "Suggest a place" go, given which settings are filled in. */
export const links = {
  report: (place) =>
    CONFIG.contactEmail
      ? mailto(`Mistake in listing: ${place ? `${place.name} (${place.id})` : ''}`)
      : CONFIG.suggestFormUrl || 'about.html#corrections',
  suggest: () =>
    CONFIG.suggestFormUrl ||
    (CONFIG.contactEmail ? mailto('Suggest a place') : 'about.html#corrections'),
};

function fillFromConfig() {
  for (const el of document.querySelectorAll('[data-config]')) {
    const value = CONFIG[el.dataset.config];
    if (value) el.textContent = value;
  }
  for (const el of document.querySelectorAll('[data-link="suggest"]')) el.href = links.suggest();
  document.getElementById('print')?.addEventListener('click', () => window.print());
  const totals = document.querySelectorAll('[data-total]'); // the count in the page is a stand-in until the data arrives
  if (totals.length) {
    fetch('data/us/index.json').then((r) => r.json()).then(({ total }) => {
      for (const el of totals) el.textContent = total.toLocaleString('en-US');
    }).catch(() => {});
  }

  // About page: how to get in touch, once there is a way to.
  const contact = document.getElementById('contact');
  if (!contact || !(CONFIG.contactEmail || CONFIG.suggestFormUrl)) return;
  const link = (href, text) => Object.assign(document.createElement('a'), { href, textContent: text });
  contact.replaceChildren(
    ...(CONFIG.contactEmail ? ['Email: ', link(mailto('Correction or removal'), CONFIG.contactEmail), '. '] : []),
    ...(CONFIG.suggestFormUrl ? [link(CONFIG.suggestFormUrl, 'Suggest a place'), ' with our form.'] : []),
  );
}

fillFromConfig();
await loadLanguage();
setUpSettings();
if (document.getElementById('app')) {
  import('./main.js').then((main) => main.start(CONFIG, links));
} else if (document.getElementById('states')) {
  import('./states.js').then((page) => page.start());
} else if (document.getElementById('start')) {
  import('./start.js').then((page) => page.start(CONFIG));
}
