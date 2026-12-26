// The language menu and the sun and moon button. Each choice is saved only on this device.
import { lang, t } from './i18n.js';

export function save(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false; // private windows can block saving
  }
}

/** Saves the language and loads the page again. The web address keeps the place on screen. */
export function changeLanguage(to) {
  const saved = save('lang', to);
  if (saved) location.reload();
  return saved;
}

export function setUpSettings() {
  const menu = document.getElementById('lang');
  menu.value = lang;
  menu.addEventListener('change', () => {
    if (!changeLanguage(menu.value)) menu.value = lang;
  });

  const root = document.documentElement;
  const button = document.getElementById('theme');
  const describe = () => {
    const night = root.dataset.theme === 'dark';
    const label = night ? t('Switch to Day colors') : t('Switch to Night colors');
    button.setAttribute('aria-label', label);
    button.title = label;
  };
  button.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    const device = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    // Back to what the device uses? Then forget the choice and follow the device again.
    if (save('theme', next === device ? null : next)) window.setTheme();
    else root.dataset.theme = next;
  });
  new MutationObserver(describe).observe(root, { attributeFilter: ['data-theme'] });
  describe();
}
