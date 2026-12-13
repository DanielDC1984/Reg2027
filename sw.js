const CACHE_NAME = 'reg-calificaciones-20261213-122734-6cc43fa';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './js/config.js',
  './js/utils.js',
  './js/cascada.js',
  './js/pdfjs-config.js',
  './js/storage.js',
  './js/api.js',
  './js/calculos.js',
  './js/sabana.js',
  './js/asistencia.js',
  './js/comportamiento.js',
  './js/rendimiento.js',
  './js/exportadores.js',
  './js/admin.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
