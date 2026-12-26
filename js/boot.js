// Runs before the page is drawn, so there is no flash of the wrong colors or language.
// Without a saved choice, both follow the device.

// Just after an update, a phone can hold some old files next to new ones, and the page can't start.
// When that happens, this gets a fresh copy of every file and reloads the page. It tries once, so it can't go round in circles.
(function () {
  var KEY = 'fresh-copy';
  var tried = false;
  function recently() {
    try { return Date.now() - Number(sessionStorage.getItem(KEY)) < 60000; } catch (e) { return true; }
  }
  window.getFreshCopy = function () {
    if (tried) return;
    tried = true;
    if (recently() || !window.fetch) {
      var count = document.getElementById('count');
      if (count && document.querySelector('#results[aria-busy]')) count.textContent = 'Please refresh the page';
      return;
    }
    var urls = {};
    urls[location.pathname + location.search] = true;
    document.querySelectorAll('script[src], link[rel="stylesheet"], link[rel="modulepreload"]').forEach(function (el) { urls[el.src || el.href] = true; });
    performance.getEntriesByType('resource').forEach(function (r) { if (/\.(js|css)$/.test(r.name)) urls[r.name] = true; });
    var ours = Object.keys(urls).filter(function (u) { return new URL(u, location.href).origin === location.origin; });
    Promise.all(ours.map(function (u) { return fetch(u, { cache: 'reload' }); })).then(function () {
      try { sessionStorage.setItem(KEY, String(Date.now())); } catch (e) { return; }
      location.reload();
    }).catch(function () { tried = false; }); // no connection, so there is nothing newer to get
  };
  function check(error) {
    if (performance.now() < 30000 && error && /^(Syntax|Type|Reference)Error$/.test(error.name)) window.getFreshCopy();
  }
  window.addEventListener('error', function (event) { check(event.error); });
  window.addEventListener('unhandledrejection', function (event) { check(event.reason); });
})();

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
