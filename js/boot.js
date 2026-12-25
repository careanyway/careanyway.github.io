// Runs before the page is drawn, so there is no flash of the wrong colors or language.
// Without a saved choice, both follow the device.
(function () {
  var root = document.documentElement;
  var LANGUAGES = ['en', 'es', 'zh', 'vi', 'pl', 'tl'];
  function saved(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  var dark = matchMedia('(prefers-color-scheme: dark)');
  window.setTheme = function () {
    var theme = saved('theme') || (dark.matches ? 'dark' : 'light');
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#111827' : '#FFFFFF';
  };
  window.setTheme();
  if (dark.addEventListener) dark.addEventListener('change', window.setTheme);

  var wanted = saved('lang');
  if (LANGUAGES.indexOf(wanted) < 0) {
    wanted = (navigator.languages || [navigator.language || 'en'])
      .map(function (l) { return l.toLowerCase().split('-')[0].replace('fil', 'tl'); })
      .filter(function (l) { return LANGUAGES.indexOf(l) >= 0; })[0] || 'en';
  }
  root.lang = wanted === 'zh' ? 'zh-Hans' : wanted;
  if (wanted !== 'en') {
    root.classList.add('is-translating'); // hidden until the words are ready, but never for long
    setTimeout(function () { root.classList.remove('is-translating'); }, 2500);
  }
})();
