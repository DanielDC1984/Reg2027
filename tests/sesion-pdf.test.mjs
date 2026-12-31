// Exportar un PDF no debe sacar al docente del sistema cuando la sesión en la nube venció.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase } from './helpers/datos.mjs';

const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); } };
const ventana = new EventTarget();
globalThis.window = ventana;
globalThis.CustomEvent = class extends Event { constructor(t, o) { super(t); this.detail = o?.detail; } };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
let servidor;
globalThis.fetch = async (_u, o) => ({ json: async () => servidor.llamar(JSON.parse(o.body)) });

const api = await import('../js/api.js');
const storage = await import('../js/storage.js');

async function conSesionVencida() {
  mem.clear();
  servidor = crearServidor({ tablas: tablasBase(), propiedades: { PIN_DOCENTE: 'Prueba-Docente-27' } });
  storage.guardarToken((await api.iniciarSesionServidor('Prueba-Docente-27')).token);
  servidor.ctx.invalidarTodasLasSesiones();          // la sesión de la nube deja de valer
  let avisos = 0;
  const oyente = () => { avisos++; };
  ventana.addEventListener('sesion-expirada', oyente);
  return { avisos: () => avisos, quitar: () => ventana.removeEventListener('sesion-expirada', oyente) };
}

test('emitir el informe con sesión vencida y sinCerrarSesion: NO se cierra la sesión ni se muestra la pantalla de PIN', async () => {
  const o = await conSesionVencida();
  const resp = await api.llamarServidor('emitirInforme', { idEst: 'e1', snapshot: {} }, { sinCerrarSesion: true });
  o.quitar();
  assert.equal(resp.sesionInvalida, true);
  assert.equal(o.avisos(), 0);
  assert.notEqual(storage.obtenerToken(), '');         // el docente sigue "dentro" de su cuaderno local
});

test('el mismo caso sin la opción sí cierra la sesión (sincronización normal)', async () => {
  const o = await conSesionVencida();
  await api.llamarServidor('obtenerTodo');
  o.quitar();
  assert.equal(o.avisos(), 1);
  assert.equal(storage.obtenerToken(), '');
});

test('haySesionNube: falso sin sesión o con ingreso sin conexión', () => {
  mem.clear();
  assert.equal(api.haySesionNube(), false);
  storage.guardarToken('local');
  assert.equal(api.haySesionNube(), false);
  storage.guardarToken('a'.repeat(64));
  assert.equal(api.haySesionNube(), true);
});
