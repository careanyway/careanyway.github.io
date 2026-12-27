// Languages. The English words in the code are the keys, and data/lang/XX.json holds the translations.
// A missing translation falls back to English. Check for gaps with: node scripts/check-translations.mjs
const root = document.documentElement;
export const lang = root.lang.split('-')[0];
/** Languages a fluent speaker has read and approved. The others show a note that nobody has checked them yet. */
const CHECKED = ['es', 'hi', 'ur'];
const locale = { // -latn keeps the digits 0 to 9, so numbers match phones and signs
  en: 'en-US', es: 'es-US', zh: 'zh-Hans', vi: 'vi', pl: 'pl', tl: 'fil', ja: 'ja', ru: 'ru',
  ar: 'ar-u-nu-latn-ca-gregory', hi: 'hi-u-nu-latn', ur: 'ur-u-nu-latn-ca-gregory',
}[lang] || 'en-US';
let words = {};

export const rtl = root.dir === 'rtl';
/** In right-to-left text, blanks get invisible marks around them, or phone numbers would come out back to front. */
const guard = (value) => (rtl ? `\u2068${value}\u2069` : value);
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? guard(vars[name]) : all));

/** t('Near me'), or with blanks: t('Within {n} miles', { n: 25 }). */
export const t = (key, vars = {}) => fill(words[key] || key, vars);

const plural = new Intl.PluralRules(locale);
/** For counts: tn('{n} places', 3). English drops the s for one; other languages list their own forms. */
export function tn(key, n, vars = {}) {
  const entry = words[key];
  const text = typeof entry === 'object' ? entry[plural.select(n)] || entry.other
    : entry || (n === 1 ? key.replace(/\b(place|hour|day|week|month)s\b/, '$1') : key);
  return fill(text, { n: number(n), ...vars });
}

export const number = (n, digits = 0) =>
  n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits || 1 });
export const formatDate = (date) =>
  date.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });

const ATTRIBUTES = ['aria-label', 'placeholder', 'title', 'alt'];
/** Swaps the words already in the page. */
function translatePage() {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode;
    if (node.parentElement.closest('[lang="en"]')) continue; // stays in English on purpose
    const text = node.data.trim().replace(/\s+/g, ' ');
    if (words[text] && typeof words[text] === 'string') node.data = node.data.replace(node.data.trim(), () => words[text]);
  }
  for (const name of ATTRIBUTES) {
    for (const el of document.querySelectorAll(`[${name}]`)) {
      const text = words[el.getAttribute(name)];
      if (text) el.setAttribute(name, text);
    }
  }
  for (const note of document.querySelectorAll('.translation-note')) {
    note.hidden = CHECKED.includes(lang) && !('englishOnly' in note.dataset);
  }
}

export async function loadLanguage() {
  try {
    if (lang === 'en') return;
    const response = await fetch(`data/lang/${lang}.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Could not load the ${lang} translation (${response.status})`);
    words = await response.json();
    translatePage();
  } catch (error) {
    console.warn(error);
    root.lang = 'en';
    root.dir = 'ltr';
  } finally {
    root.classList.remove('is-translating');
  }
}
