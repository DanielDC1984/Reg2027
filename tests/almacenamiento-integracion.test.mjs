// Flujo completo con IndexedDB: cambios sin internet que sobreviven a cerrar la app y luego se envían.
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase } from './helpers/datos.mjs';

const ls = new Map();
globalThis.localStorage = {
  getItem: k => (ls.has(k) ? ls.get(k) : null),
  setItem: (k, v) => { ls.set(k, String(v)); },
  removeItem: k => { ls.delete(k); }
};
globalThis.window = new EventTarget();
globalThis.CustomEvent = class extends Event { constructor(t, o) { super(t); this.detail = o?.detail; } };
const red = { enLinea: true };
Object.defineProperty(globalThis, 'navigator', { value: { get onLine() { return red.enLinea; } }, configurable: true });
const servidor = crearServidor({ tablas: tablasBase(), propiedades: { PIN_DOCENTE: 'Prueba-Docente-27' } });
globalThis.fetch = async (_u, o) => ({ json: async () => servidor.llamar(JSON.parse(o.body)) });

const storage = await import('../js/storage.js');
const api = await import('../js/api.js');

test('cambios hechos sin internet sobreviven a cerrar la app y se envían al reabrir', async () => {
  await storage.iniciarAlmacenamiento();
  storage.guardarToken((await api.iniciarSesionServidor('Prueba-Docente-27')).token);
  await api.sincronizarTodoDesdeNube();

  red.enLinea = false;
  await api.enviarConRespaldoOffline('guardarCalificacionesLote', { notas: [{ ID_EST: 'e2', ID_ACT: 'a3', NOTA: 71 }] });
  await api.enviarConRespaldoOffline('guardarCalificacionesLote', { notas: [{ ID_EST: 'e2', ID_ACT: 'a4', NOTA: 33 }] });
  assert.equal(storage.obtenerColaOffline().length, 2);

  // "se cierra la app" y se vuelve a abrir
  await storage.__reiniciarAlmacenamientoParaPruebas();
  await storage.iniciarAlmacenamiento();
  assert.equal(storage.obtenerColaOffline().length, 2);
  assert.ok(storage.obtenerDBLocal().estudiantes.length > 0);

  red.enLinea = true;
  assert.equal(await api.procesarColaPendiente(), 2);
  const notas = servidor.tabla('Calificaciones');
  assert.equal(Number(notas.find(n => n.ID_EST === 'e2' && n.ID_ACT === 'a3').NOTA), 71);
  assert.equal(Number(notas.find(n => n.ID_EST === 'e2' && n.ID_ACT === 'a4').NOTA), 33);
  assert.equal(storage.obtenerColaOffline().length, 0);
  await storage.esperarGuardado();
});
