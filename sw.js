// Agenda e Caixa Lumina - service worker network-first.
// A navegacao sempre busca o HTML mais novo na rede (sem cache), para o app
// instalado no celular pegar a versao nova ao reabrir. O cache so e usado
// como reserva quando estiver sem internet. A API nunca e cacheada.
const CACHE = 'lumina-2026-12-28-2-olho';
self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) { return cache.add(new Request('/', { cache: 'no-store' })); }).catch(function () {}).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') === 0) return;
  event.respondWith(fetch(req, { cache: 'no-store' }).then(function (res) {
    var copy = res.clone();
    caches.open(CACHE).then(function (cache) { return cache.put(req.mode === 'navigate' ? '/' : req, copy); }).catch(function () {});
    return res;
  }).catch(function () { return caches.match(req.mode === 'navigate' ? '/' : req); }));
});

