/* Uygulama dosyalarını telefona indirir, sonra hep telefondan açar.
   Dosyalarda değişiklik yaptığınızda SURUM'u artırın; telefonlar yeni sürümü o zaman alır. */
const SURUM = 'tavuk-tartim-1';
const FILES = [
  './', 'index.html', 'style.css', 'calc.js', 'app.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
  ...['latin', 'latin-ext'].flatMap(s => [500, 600, 700].map(w => `fonts/barlow-${s}-${w}.woff2`)),
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(SURUM).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('tavuk-tartim-') && k !== SURUM).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const page = e.request.mode === 'navigate';
  e.respondWith(caches.open(SURUM)
    .then(c => c.match(page ? './' : e.request, { ignoreSearch: true }))
    .then(hit => hit || fetch(e.request)));
});
