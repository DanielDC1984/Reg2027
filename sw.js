const CACHE_NAME = 'reg-calificaciones-2027-fase5b-descargas-v3';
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

// Ruta virtual de descarga: el archivo vive exclusivamente en la página que lo
// generó. No se sube, no se escribe en Cache Storage ni se entrega al servidor.
const RUTA_DESCARGA = new URL('./__descarga_local__/', self.location.href);
const TIPOS_DESCARGA = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
]);
const ID_CLIENTE_DESCARGA = /^[A-Za-z0-9_-]{1,200}$/;
const TOKEN_DESCARGA = /^[a-f0-9]{32}$/;
self.addEventListener('message', event => {
  if (event.data?.tipo !== 'descarga-identificar-v3' || !event.ports?.[0]) return;
  const id = event.source?.id;
  if (!id || !ID_CLIENTE_DESCARGA.test(id)) return;
  event.ports[0].postMessage({tipo:'descarga-cliente-v3',id,base:RUTA_DESCARGA.href});
});

function errorDescarga(status=410) {
  return new Response('Archivo no disponible. Vuelva al registro y genere el documento nuevamente.', {
    status, headers: {'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
  });
}
function pedirArchivoLocal(cliente,token,intento) {
  return new Promise(resolve => {
    const canal = new MessageChannel();
    let finalizado = false;
    const finalizar = valor => {
      if(finalizado) return;
      finalizado = true; clearTimeout(timer); canal.port1.close(); resolve(valor);
    };
    const timer = setTimeout(()=>finalizar(null),5000);
    canal.port1.onmessage = ev => finalizar(ev.data);
    try { cliente.postMessage({tipo:'descarga-pedir-v3',token,intento},[canal.port2]); }
    catch { finalizar(null); }
  });
}
async function responderDescarga(url) {
  try {
    const segmentos = url.pathname.slice(RUTA_DESCARGA.pathname.length).split('/');
    const [id,token,intento] = segmentos;
    if (segmentos.length!==3 || !ID_CLIENTE_DESCARGA.test(id) || !TOKEN_DESCARGA.test(token) || !TOKEN_DESCARGA.test(intento)) return errorDescarga(404);
    const cliente = await self.clients.get(id);
    if (!cliente || cliente.type !== 'window' || !cliente.url || new URL(cliente.url).origin !== self.location.origin) return errorDescarga();
    const datos = await pedirArchivoLocal(cliente,token,intento);
    const blob = datos?.blob;
    if (!(blob instanceof Blob) || !blob.size || !TIPOS_DESCARGA.has(blob.type)) return errorDescarga();
    const ext = blob.type==='application/pdf'?'.pdf':'.xlsx';
    const nombre = String(datos.archivo ?? '').replace(/[\\/\u0000-\u001f<>:"|?*]/g,'_');
    if (!nombre.toLowerCase().endsWith(ext) || nombre.length>240) return errorDescarga(400);
    const ascii = nombre.replace(/[^\x20-\x7e]/g,'_');
    const codificado=encodeURIComponent(nombre).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
    return new Response(blob, {
      headers:{
        'Content-Type':blob.type,'Content-Length':String(blob.size),
        'Content-Disposition':`attachment; filename="${ascii}"; filename*=UTF-8''${codificado}`,
        'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
      }
    });
  } catch { return errorDescarga(); }
}

// Estrategia: se responde al instante con lo guardado (funciona sin internet) y EN SEGUNDO PLANO se
// revisa la red; si el archivo cambió, se actualiza la copia y se avisa a la app. Así las actualizaciones
// llegan aunque no cambie el número de versión del caché.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url=new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Jamás enviar la ruta virtual a la red ni guardarla en el caché de la PWA.
  if (url.pathname.startsWith(RUTA_DESCARGA.pathname)) {
    event.respondWith(req.method==='GET'?responderDescarga(url):Promise.resolve(errorDescarga(405)));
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
