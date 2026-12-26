const prefix = 'cat-stack:' + self.registration.scope + ':';
const cacheName = prefix + 'pages-v16';
const assets = ['index.html', 'game.js', 'assets.js', 'app.webmanifest', 'cat-180.png', 'cat-192.png', 'cat-512.png', 'cat-maskable.png'];
const urls = new Set(assets.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith(prefix) && n !== cacheName).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  const key = url.href === self.registration.scope ? url.href + 'index.html' : url.href;
  if (!urls.has(key)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    (await cache.match(key)) || fetch(event.request)
  ));
});
