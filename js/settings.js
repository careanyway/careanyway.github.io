// The language menu and the Day/Night button. Each choice is saved only on this device.
import { lang, t } from './i18n.js';

function save(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false; // private windows can block saving
  }
}

export function setUpSettings() {
  const menu = document.getElementById('lang');
  menu.value = lang;
  menu.addEventListener('change', () => {
    if (save('lang', menu.value)) location.reload(); // the web address keeps the place on screen
    else menu.value = lang;
  });

  const root = document.documentElement;
  const button = document.getElementById('theme');
  const describe = () => {
    const night = root.dataset.theme === 'dark';
    button.querySelector('.tool-text').textContent = night ? t('Day') : t('Night');
    button.setAttribute('aria-label', night ? t('Switch to Day colors') : t('Switch to Night colors'));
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
