// Dos dispositivos (A y B) contra el mismo servidor simulado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase } from './helpers/datos.mjs';

const discos = { A: new Map(), B: new Map() };
let actual = discos.A;
globalThis.localStorage = {
  getItem: k => (actual.has(k) ? actual.get(k) : null),
  setItem: (k, v) => { actual.set(k, String(v)); },
  removeItem: k => { actual.delete(k); }
};
const ventana = new EventTarget();
globalThis.window = ventana;
globalThis.CustomEvent = class extends Event { constructor(t, o) { super(t); this.detail = o?.detail; } };
const red = { enLinea: true };
Object.defineProperty(globalThis, 'navigator', { value: { get onLine() { return red.enLinea; } }, configurable: true });

let servidor;
globalThis.fetch = async (_url, opciones) => ({ json: async () => servidor.llamar(JSON.parse(opciones.body)) });

const api = await import('../js/api.js');
const storage = await import('../js/storage.js');
const conf = await import('../js/conflictos.js');

let avisos = 0;
ventana.addEventListener('conflictos-notas', () => { avisos++; });

const usar = (d) => { actual = discos[d]; };
async function reiniciar() {
  discos.A.clear(); discos.B.clear(); avisos = 0; red.enLinea = true;
  servidor = crearServidor({ tablas: tablasBase(), propiedades: { PIN_DOCENTE: 'Prueba-Docente-27' }, ahora:'2027-06-15' });
  for (const d of ['A', 'B']) {
    usar(d);
    storage.guardarToken((await api.iniciarSesionServidor('Prueba-Docente-27')).token);
    await api.sincronizarTodoDesdeNube();
  }
  usar('A');
}
// Imita lo que hace la app: cambia la base local y luego envía.
async function editarNota(est, act, nota) {
  const db = storage.obtenerDBLocal();
  const fila = db.calificaciones.find(n => n.ID_EST === est && n.ID_ACT === act);
  if (fila) fila.NOTA = nota; else db.calificaciones.push({ ID_EST: est, ID_ACT: act, NOTA: nota });
  storage.guardarDBLocal(db);
  return api.enviarConRespaldoOffline('guardarCalificacionesLote', { notas: [{ ID_EST: est, ID_ACT: act, NOTA: nota }] });
}
const enServidor = (est, act) => servidor.tabla('Calificaciones').find(n => n.ID_EST === est && n.ID_ACT === act);
const notaLocal = (est, act) => storage.obtenerDBLocal().calificaciones.find(n => n.ID_EST === est && n.ID_ACT === act)?.NOTA;

test('la sincronización guarda las versiones de cada nota', async () => {
  await reiniciar();
  await editarNota('e1', 'a1', 5);
  await api.sincronizarTodoDesdeNube();
  const v = storage.obtenerVersiones();
  assert.ok(Number(v['Calificaciones|e1__a1']) > 0);
});

test('A y B cambian la MISMA nota con valores distintos: el segundo recibe un conflicto y nada se pisa', async () => {
  await reiniciar();
  usar('A'); await editarNota('e1', 'a1', 5);
  usar('B'); const r = await editarNota('e1', 'a1', 8);     // B no sabía del cambio de A
  assert.ok(r.ok);
  assert.equal(r.conflictos.length, 1);
  assert.equal(Number(enServidor('e1', 'a1').NOTA), 5);       // sigue lo de A
  assert.equal(avisos, 1);
  const lista = storage.obtenerConflictos();
  assert.equal(lista.length, 1);
  assert.equal(Number(lista[0].cliente.NOTA), 8);
  assert.equal(Number(lista[0].servidor.NOTA), 5);
});

test('resolver "usar la de la nube": B adopta el valor de A y puede seguir editando sin choques', async () => {
  await reiniciar();
  usar('A'); await editarNota('e1', 'a1', 5);
  usar('B'); await editarNota('e1', 'a1', 8);
  await conf.resolverConflicto(storage.obtenerConflictos()[0], 'nube');
  assert.equal(storage.obtenerConflictos().length, 0);
  assert.equal(Number(notaLocal('e1', 'a1')), 5);
  const r = await editarNota('e1', 'a1', 6);
  assert.equal(r.conflictos.length, 0);
  assert.equal(Number(enServidor('e1', 'a1').NOTA), 6);
});

test('resolver "conservar la mía": el valor de B queda en el servidor', async () => {
  await reiniciar();
  usar('A'); await editarNota('e1', 'a1', 5);
  usar('B'); await editarNota('e1', 'a1', 8);
  await conf.resolverConflicto(storage.obtenerConflictos()[0], 'mia');
  assert.equal(storage.obtenerConflictos().length, 0);
  assert.equal(Number(enServidor('e1', 'a1').NOTA), 8);
  assert.equal(Number(notaLocal('e1', 'a1')), 8);
  // A, al sincronizar, ve el valor final
  usar('A'); await api.sincronizarTodoDesdeNube();
  assert.equal(Number(notaLocal('e1', 'a1')), 8);
});

test('notas DISTINTAS en cada dispositivo no chocan', async () => {
  await reiniciar();
  usar('A'); await editarNota('e1', 'a1', 5);
  usar('B'); const r = await editarNota('e2', 'a3', 66);
  assert.equal(r.conflictos.length, 0);
  assert.equal(Number(enServidor('e1', 'a1').NOTA), 5);
  assert.equal(Number(enServidor('e2', 'a3').NOTA), 66);
});

test('el mismo valor en ambos dispositivos no es conflicto', async () => {
  await reiniciar();
  usar('A'); await editarNota('e1', 'a1', 7);
  usar('B'); const r = await editarNota('e1', 'a1', 7);
  assert.equal(r.conflictos.length, 0);
  assert.equal(storage.obtenerConflictos().length, 0);
});

test('B edita SIN internet; al volver se detecta el choque con lo que hizo A mientras tanto', async () => {
  await reiniciar();
  usar('B'); red.enLinea = false;
  await editarNota('e1', 'a1', 8);                            // queda en cola con la base vieja
  usar('A'); red.enLinea = true; await editarNota('e1', 'a1', 5);
  usar('B'); red.enLinea = true;
  await api.procesarColaPendiente();
  assert.equal(Number(enServidor('e1', 'a1').NOTA), 5);
  assert.equal(storage.obtenerConflictos().length, 1);
  assert.equal(storage.obtenerColaOffline().length, 0);        // la cola se vació: el choque quedó registrado para decidir
});

test('dos ediciones seguidas de la misma nota SIN internet no se confunden con un conflicto', async () => {
  await reiniciar();
  red.enLinea = false;
  await editarNota('e1', 'a1', 4);
  await editarNota('e1', 'a1', 6);
  red.enLinea = true;
  assert.equal(await api.procesarColaPendiente(), 2);
  assert.equal(storage.obtenerConflictos().length, 0);
  assert.equal(Number(enServidor('e1', 'a1').NOTA), 6);
});

test('dos envíos rápidos de la misma nota desde el mismo dispositivo tampoco generan falso conflicto', async () => {
  await reiniciar();
  await Promise.all([editarNota('e1', 'a1', 3), editarNota('e1', 'a1', 4), editarNota('e1', 'a1', 5)]);
  assert.equal(storage.obtenerConflictos().length, 0);
  assert.equal(Number(enServidor('e1', 'a1').NOTA), 5);
});

test('asistencia: el mismo control aplica y "describirConflicto" muestra nombres legibles', async () => {
  await reiniciar();
  const marcar = async (estado) => {
    const db = storage.obtenerDBLocal();
    db.asistencia = db.asistencia || [];
    return api.enviarConRespaldoOffline('guardarAsistenciaLote', { registros: [{ ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-03-01', ESTADO: estado }] });
  };
  usar('A'); await marcar('P');
  usar('B'); const r = await marcar('F');
  assert.equal(r.conflictos.length, 1);
  const d = conf.describirConflicto(storage.obtenerDBLocal(), storage.obtenerConflictos()[0]);
  assert.equal(d.estudiante, 'PEREZ ANA');
  assert.match(d.detalle, /2027-03-01/);
  assert.equal(d.textoMio, 'Falta');
  assert.equal(d.textoNube, 'Presente');
});

test('describirConflicto de una nota muestra el título de la actividad', async () => {
  await reiniciar();
  usar('A'); await editarNota('e1', 'a1', 5);
  usar('B'); await editarNota('e1', 'a1', 8);
  const d = conf.describirConflicto(storage.obtenerDBLocal(), storage.obtenerConflictos()[0]);
  assert.match(d.detalle, /Puntualidad/);
  assert.equal(d.textoMio, '8');
  assert.equal(d.textoNube, '5');
});

test('resolver todos de una vez', async () => {
  await reiniciar();
  usar('A'); await editarNota('e1', 'a1', 5); await editarNota('e2', 'a1', 6);
  usar('B'); await editarNota('e1', 'a1', 8); await editarNota('e2', 'a1', 9);
  assert.equal(storage.obtenerConflictos().length, 2);
  await conf.resolverTodos('mia');
  assert.equal(storage.obtenerConflictos().length, 0);
  assert.equal(Number(enServidor('e1', 'a1').NOTA), 8);
  assert.equal(Number(enServidor('e2', 'a1').NOTA), 9);
});
