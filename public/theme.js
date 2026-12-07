// Teema ennen ensimmäistä piirtoa (ei välähdystä). Arvot: auto | light | dark.
(function () {
  try {
    var t = localStorage.getItem('kl_theme');
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  } catch (e) { /* yksityinen selaus */ }
  function sync() {
    var dark = document.documentElement.dataset.theme === 'dark' ||
      (document.documentElement.dataset.theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.content = dark ? '#121730' : '#ffffff';
  }
  window.applyTheme = function (t) {
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('kl_theme', t); } catch (e) { /* ei tallennusta */ }
    sync();
  };
  sync();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', sync);
})();
