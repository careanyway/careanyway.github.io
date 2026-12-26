// Runs before the page is drawn, so there is no flash of the wrong colors or language.
// Without a saved choice, both follow the device.
(function () {
  var root = document.documentElement;
  var LANGUAGES = ['en', 'es', 'zh', 'vi', 'pl', 'tl', 'ja', 'ar', 'ru', 'hi', 'ur'];
  function saved(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  var dark = matchMedia('(prefers-color-scheme: dark)');
  window.setTheme = function () {
    root.dataset.theme = saved('theme') || (dark.matches ? 'dark' : 'light');
  };
  window.setTheme();
  if (dark.addEventListener) dark.addEventListener('change', window.setTheme);

  if (saved('motion') !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches) root.classList.add('motion');

  var wanted = saved('lang');
  if (LANGUAGES.indexOf(wanted) < 0) {
    wanted = (navigator.languages || [navigator.language || 'en'])
      .map(function (l) { return l.toLowerCase().split('-')[0].replace('fil', 'tl'); })
      .filter(function (l) { return LANGUAGES.indexOf(l) >= 0; })[0] || 'en';
  }
  root.lang = wanted === 'zh' ? 'zh-Hans' : wanted;
  root.dir = wanted === 'ar' || wanted === 'ur' ? 'rtl' : 'ltr'; // Arabic and Urdu read from right to left
  if (wanted !== 'en') {
    root.classList.add('is-translating'); // hidden until the words are ready, but never for long
    setTimeout(function () { root.classList.remove('is-translating'); }, 2500);
  }
})();
