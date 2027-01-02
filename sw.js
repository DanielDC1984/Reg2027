const CACHE_NAME = 'reg-calificaciones-2027-fase6a-subareas-v1';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/tailwind.css',
  './css/presentacion.css',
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
  './js/version.js',
  './js/validacion-notas.js',
  './js/navegacion-grilla.js',
  './js/estado-sync.js',
  './js/seguridad.js',
  './js/respaldo.js',
  './js/conflictos.js',
  './js/interfaz.js',
  './js/presentacion.js',
  './js/formato-pdf.js',
  './js/descargas.js',
  './js/logo.js',
  './js/inicio.js',
  './js/ficha.js',
  './js/asesoria-calculo.js',
  './js/organizacion-asesoria.js',
  './js/cascada.js',
  './js/pdfjs-config.js',
  './js/boveda.js',
  './js/storage.js',
  './js/api.js',
  './js/sync-incremental.js',
  './js/diagnostico-sync.js',
  './js/gestor-vistas.js',
  './js/calculos.js',
  './js/sabana.js',
  './js/asistencia.js',
  './js/asistencia-fechas.js',
  './js/comportamiento.js',
  './js/rendimiento.js',
  './js/exportadores.js',
  './js/subareas.js',
  './js/admin.js',
  './js/asesor.js',
  './js/app.js'
];

// Convierte una ruta relativa al alcance del service worker en URL absoluta.
const absoluta = (ruta) => new URL(ruta, self.location.href).href;

// Evita repetir el aviso "hay una versión nueva" mientras este service worker siga vivo.
let yaAviso = false;

function avisarActualizacion() {
  if (yaAviso) return;
  yaAviso = true;
  self.clients.matchAll({ type: 'window' }).then((ventanas) => {
    ventanas.forEach((v) => v.postMessage({ tipo: 'hay-actualizacion' }));
  });
}

// ¿La copia de la red es distinta de la guardada? (según ETag / Last-Modified / tamaño)
function cambio(guardada, nueva) {
  for (const cabecera of ['etag', 'last-modified', 'content-length']) {
    const a = guardada.headers.get(cabecera);
    const b = nueva.headers.get(cabecera);
    if (a && b) return a !== b;
  }
  return false;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // 'reload' obliga a traer los archivos frescos de la red (no del caché HTTP del navegador).
      Promise.all(ASSETS.map((ruta) => cache.add(new Request(absoluta(ruta), { cache: 'reload' }))))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((claves) =>
      Promise.all(claves.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Estrategia: se responde al instante con lo guardado (funciona sin internet) y EN SEGUNDO PLANO se
// revisa la red; si el archivo cambió, se actualiza la copia y se avisa a la app. Así las actualizaciones
// llegan aunque no cambie el número de versión del caché.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url=new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // v3: retirar por completo la vía de descarga anterior. Una pestaña que
  // todavía no recargó no debe enviar sus enlaces virtuales al servidor.
  if(url.pathname.startsWith(new URL('./__descarga_local__/',self.location.href).pathname)){
    event.respondWith(Promise.resolve(new Response('Ruta de descarga retirada. Actualice la aplicación.',{
      status:410,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}
    })));
    return;
  }
  if (req.method !== 'GET') return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const guardada = await cache.match(req);

    const desdeLaRed = fetch(req)
      .then(async (resp) => {
        if (resp && resp.ok) {
          const copia = resp.clone();
          if (guardada && cambio(guardada, resp)) avisarActualizacion();
          await cache.put(req, copia);
        }
        return resp;
      })
      .catch(() => null);

    if (guardada) {
      event.waitUntil(desdeLaRed);
      return guardada;
    }
    const resp = await desdeLaRed;
    if (resp) return resp;
    if (req.mode === 'navigate') {
      const inicio = (await cache.match(absoluta('./index.html'))) || (await cache.match(absoluta('./')));
      if (inicio) return inicio;
    }
    return Response.error();
  })());
});
