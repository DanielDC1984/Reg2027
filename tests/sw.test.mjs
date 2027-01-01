// Ejecuta sw.js REAL con un caché, una red y un "navegador" falsos.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const CODIGO = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const BASE = 'https://x.test/Reg2027/';

class CacheFalso {
  constructor() { this.m = new Map(); }
  async match(req) { const r = this.m.get(typeof req === 'string' ? req : req.url); return r ? r.clone() : undefined; }
  async put(req, resp) { this.m.set(typeof req === 'string' ? req : req.url, resp.clone()); }
  async add(req) {
    const resp = await red.fetch(req);
    if (!resp || !resp.ok) throw new Error('no se pudo precargar ' + req.url);
    await this.put(req, resp);
  }
}

let red, caches, mensajes, manejadores, cliente;

function nuevoSW() {
  red = {
    archivos: new Map(), caida: false, pedidos: [],
    async fetch(req) {
      this.pedidos.push({ url: req.url, cache: req.cache });
      if (this.caida) throw new Error('sin red');
      const a = this.archivos.get(req.url);
      if (!a) return new Response('no existe', { status: 404 });
      return new Response(a.cuerpo, { status: 200, headers: a.etag ? { etag: a.etag } : {} });
    }
  };
  caches = {
    _m: new Map(),
    async open(n) { if (!this._m.has(n)) this._m.set(n, new CacheFalso()); return this._m.get(n); },
    async keys() { return [...this._m.keys()]; },
    async delete(n) { return this._m.delete(n); }
  };
  mensajes = [];
  manejadores = {};
  cliente = { postMessage: (m) => mensajes.push(m) };
  const self = {
    location: { href: BASE + 'sw.js', origin: 'https://x.test' },
    addEventListener: (t, f) => { manejadores[t] = f; },
    skipWaiting() { self.omitido = true; },
    clients: { claim: async () => {}, matchAll: async () => [cliente] }
  };
  const ctx = { self, caches, fetch: (r) => red.fetch(r), Request, Response, URL, Promise, Map };
  vm.createContext(ctx);
  vm.runInContext(CODIGO, ctx);
  return { self, ctx, assets: vm.runInContext('ASSETS', ctx), nombreCache: vm.runInContext('CACHE_NAME', ctx) };
}

const evento = (url, { method = 'GET', mode = 'cors' } = {}) => {
  const e = { request: { url, method, mode }, _resp: null, _esperas: [], respondWith(p) { this._resp = p; }, waitUntil(p) { this._esperas.push(p); } };
  return e;
};
const pedir = async (url, opciones) => {
  const e = evento(url, opciones);
  manejadores.fetch(e);
  const resp = e._resp ? await e._resp : null;
  await Promise.all(e._esperas);
  return { resp, texto: resp ? await resp.clone().text() : null, e };
};
const publicar = (ruta, cuerpo, etag) => red.archivos.set(new URL(ruta, BASE).href, { cuerpo, etag });

async function instalar(sw) {
  sw.assets.forEach((a) => publicar(a, 'v1:' + a, '"1"'));
  const e = { _esperas: [], waitUntil(p) { this._esperas.push(p); } };
  manejadores.install(e);
  await Promise.all(e._esperas);
}

test('instala precargando TODOS los archivos desde la red (sin usar el caché HTTP del navegador)', async () => {
  const sw = nuevoSW();
  await instalar(sw);
  assert.ok(sw.self.omitido, 'toma el control de inmediato');
  assert.equal(red.pedidos.length, sw.assets.length);
  assert.ok(red.pedidos.every(p => p.cache === 'reload'));
  const guardados = await (await caches.open(sw.nombreCache)).match(BASE + 'js/app.js');
  assert.equal(await guardados.text(), 'v1:./js/app.js');
});

test('si un archivo falla al precargar, la instalación falla (no queda una versión a medias)', async () => {
  const sw = nuevoSW();
  sw.assets.forEach((a) => publicar(a, 'x', '"1"'));
  red.archivos.delete(BASE + 'js/inicio.js');
  const e = { _esperas: [], waitUntil(p) { this._esperas.push(p); } };
  manejadores.install(e);
  await assert.rejects(() => Promise.all(e._esperas));
});

test('activar borra los cachés de versiones anteriores', async () => {
  const sw = nuevoSW();
  await caches.open('reg-calificaciones-viejo');
  await caches.open(sw.nombreCache);
  const e = { _esperas: [], waitUntil(p) { this._esperas.push(p); } };
  manejadores.activate(e);
  await Promise.all(e._esperas);
  assert.deepEqual(await caches.keys(), [sw.nombreCache]);
});

test('responde al instante con lo guardado y NO avisa si el archivo no cambió', async () => {
  const sw = nuevoSW(); await instalar(sw);
  const r = await pedir(BASE + 'js/app.js');
  assert.equal(r.texto, 'v1:./js/app.js');
  assert.equal(mensajes.length, 0);
});

test('si el archivo cambió en la red: sirve lo guardado, actualiza la copia en segundo plano y avisa UNA vez', async () => {
  const sw = nuevoSW(); await instalar(sw);
  publicar('js/app.js', 'v2 NUEVO', '"2"');
  publicar('js/admin.js', 'v2 admin', '"2"');
  const primera = await pedir(BASE + 'js/app.js');
  assert.equal(primera.texto, 'v1:./js/app.js');                    // esta vez ve la copia vieja…
  assert.deepEqual(mensajes.map(m => ({ ...m })), [{ tipo: 'hay-actualizacion' }]);       // …pero la app recibe el aviso
  const segunda = await pedir(BASE + 'js/app.js');
  assert.equal(segunda.texto, 'v2 NUEVO');                           // y la siguiente carga ya trae lo nuevo
  await pedir(BASE + 'js/admin.js');
  assert.equal(mensajes.length, 1, 'el aviso no se repite por cada archivo');
});

test('sin internet funciona con lo guardado', async () => {
  const sw = nuevoSW(); await instalar(sw);
  red.caida = true;
  const r = await pedir(BASE + 'js/app.js');
  assert.equal(r.texto, 'v1:./js/app.js');
});

test('archivo no precargado: se pide a la red y se guarda para después', async () => {
  const sw = nuevoSW(); await instalar(sw);
  publicar('js/nuevo-modulo.js', 'modulo nuevo', '"9"');
  assert.equal((await pedir(BASE + 'js/nuevo-modulo.js')).texto, 'modulo nuevo');
  red.caida = true;
  assert.equal((await pedir(BASE + 'js/nuevo-modulo.js')).texto, 'modulo nuevo');
});

test('sin internet y sin copia: una página abre el inicio guardado; otro archivo da error', async () => {
  const sw = nuevoSW(); await instalar(sw);
  red.caida = true;
  const nav = await pedir(BASE + 'ruta-que-no-existe', { mode: 'navigate' });
  assert.equal(nav.texto, 'v1:./index.html');
  const otro = await pedir(BASE + 'img/no-esta.png');
  assert.equal(otro.resp.type, 'error');
});

test('no intercepta envíos (POST) ni otros sitios (p. ej. Google Apps Script)', async () => {
  const sw = nuevoSW(); await instalar(sw);
  const post = evento(BASE + 'js/app.js', { method: 'POST' });
  manejadores.fetch(post);
  assert.equal(post._resp, null);
  const ajeno = evento('https://script.google.com/macros/s/xyz/exec');
  manejadores.fetch(ajeno);
  assert.equal(ajeno._resp, null);
});

test('v4: ruta virtual retirada de v3 nunca se pide a la red ni se cachea', async()=>{
  const sw=nuevoSW();await instalar(sw);
  const prev=red.pedidos.length,ruta=BASE+'__descarga_local__/cliente/token/intento';
  assert.equal((await pedir(ruta)).resp.status,410);
  assert.equal(red.pedidos.length,prev);
  assert.ok(!(await (await caches.open(sw.nombreCache)).match(ruta)));
});
