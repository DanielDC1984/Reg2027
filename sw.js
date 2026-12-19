const CACHE_NAME = 'reg-calificaciones-20261214-033635-ae7340c';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/tailwind.css',
  './vendor/pdf.min.js',
  './vendor/pdf.worker.min.js',
  './vendor/xlsx.bundle.js',
  './vendor/jspdf.umd.min.js',
  './vendor/jspdf.plugin.autotable.min.js',
  './vendor/qrcode.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './js/config.js',
  './js/utils.js',
  './js/seguridad.js',
  './js/respaldo.js',
  './js/conflictos.js',
  './js/interfaz.js',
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
  './js/asesor.js',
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
  const req = event.request;
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      // Archivo no precargado: se pide a la red y se guarda para que funcione sin internet después.
      return fetch(req).then((resp) => {
        if (resp && resp.ok && new URL(req.url).origin === self.location.origin) {
          const copia = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copia));
        }
        return resp;
      });
    })
  );
});
