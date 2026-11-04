// Простой service worker: оболочка приложения + кэш публичных GET-материалов (для чтения без сети).
// Это PWA-кэширование, а не нативное приложение. Личные данные и POST-запросы не кэшируются.
const SHELL = 'huda-shell-v1', DATA = 'huda-data-v1';
const PUBLIC_API = /^\/api\/(modules|quran\/surahs|hadiths|duas|people|sources|lessons\/)/;
self.addEventListener('install', (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon.svg'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![SHELL, DATA].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    if (!PUBLIC_API.test(url.pathname)) return;                       // личные эндпоинты не кэшируем
    e.respondWith(fetch(req).then((r) => { if (r.ok && !r.headers.get('set-cookie')) { const cp = r.clone(); caches.open(DATA).then((c) => c.put(req, cp)); } return r; }).catch(() => caches.match(req)));
    return;
  }
  if (req.mode === 'navigate') { e.respondWith(fetch(req).catch(() => caches.match('/'))); return; }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(SHELL).then((c) => c.put(req, cp)); } return r; })));
});
