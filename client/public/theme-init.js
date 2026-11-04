// Тема до отрисовки (внешний файл — совместимо с CSP script-src 'self')
(function () {
  try {
    var p = localStorage.getItem('huda-theme') || 'system';
    var dark = p === 'dark' || (p === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  } catch (e) {}
})();
