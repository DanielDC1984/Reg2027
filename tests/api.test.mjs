// Integración cliente ↔ servidor simulado: sesión por token, cola sin conexión y sincronización.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase } from './helpers/datos.mjs';

const memoria = new Map();
globalThis.localStorage = {
  getItem: k => (memoria.has(k) ? memoria.get(k) : null),
  setItem: (k, v) => { memoria.set(k, String(v)); },
  removeItem: k => { memoria.delete(k); }
};
const ventana = new EventTarget();
globalThis.window = ventana;
globalThis.CustomEvent = class extends Event { constructor(t, o) { super(t); this.detail = o?.detail; } };
const red = { enLinea: true, caida: false, llamadas: [] };
Object.defineProperty(globalThis, 'navigator', { value: { get onLine() { return red.enLinea; } }, configurable: true });

let servidor;
globalThis.fetch = async (_url, opciones) => {
  if (red.caida) throw new Error('sin red');
  const cuerpo = JSON.parse(opciones.body);
  red.llamadas.push(cuerpo.action);
  const respuesta = servidor.llamar(cuerpo);
  return { json: async () => respuesta };
};

const api = await import('../js/api.js');
const storage = await import('../js/storage.js');

function reiniciar() {
  memoria.clear();
  red.enLinea = true; red.caida = false; red.llamadas.length = 0;
  servidor = crearServidor({ tablas: tablasBase(), propiedades: { PIN_DOCENTE: 'Prueba-Docente-27' } });
}
const iniciarSesion = async () => {
  const r = await api.iniciarSesionServidor('Prueba-Docente-27');
  storage.guardarToken(r.token);
  return r;
};

test('login por token y sincronización completa guarda la base local (sin enviar el PIN después)', async () => {
  reiniciar();
  const r = await iniciarSesion();
  assert.ok(r.ok);
  const sync = await api.sincronizarTodoDesdeNube();
  assert.ok(sync.ok);
  assert.equal(storage.obtenerDBLocal().colegios.length, 1);
  assert.equal(storage.obtenerDBLocal().estudiantes.length, 5);
});

test('sin sesión no se llama al servidor al sincronizar', async () => {
  reiniciar();
  const r = await api.sincronizarTodoDesdeNube();
  assert.equal(r.sinSesion, true);
  assert.equal(red.llamadas.length, 0);
});

test('sesión "local" (ingreso sin internet): los cambios se encolan sin tocar la red', async () => {
  reiniciar();
  storage.guardarToken('local');
  const r = await api.enviarConRespaldoOffline('guardarColegio', { payload: { ID_COLEGIO: 'c9', NOMBRE: 'X' } });
  assert.equal(r.encolado, true);
  assert.equal(red.llamadas.length, 0);
  assert.equal(storage.obtenerColaOffline().length, 1);
});

test('sin internet los cambios quedan en cola y al volver se envían EN ORDEN', async () => {
  reiniciar();
  await iniciarSesion();
  red.enLinea = false;
  await api.enviarConRespaldoOffline('guardarColegio', { payload: { ID_COLEGIO: 'cA', NOMBRE: 'A' } });
  await api.enviarConRespaldoOffline('guardarColegio', { payload: { ID_COLEGIO: 'cB', NOMBRE: 'B' } });
  assert.equal(storage.obtenerColaOffline().length, 2);

  red.enLinea = true; red.llamadas.length = 0;
  const enviados = await api.procesarColaPendiente();
  assert.equal(enviados, 2);
  assert.deepEqual(red.llamadas, ['guardarColegio', 'guardarColegio']);
  assert.deepEqual(servidor.tabla('Colegios').map(c => c.ID_COLEGIO), ['c1', 'cA', 'cB']);
  assert.equal(storage.obtenerColaOffline().length, 0);
});

test('si la red se cae a mitad, lo pendiente se conserva y una operación nueva no se salta la fila', async () => {
  reiniciar();
  await iniciarSesion();
  red.enLinea = false;
  await api.enviarConRespaldoOffline('guardarColegio', { payload: { ID_COLEGIO: 'cA', NOMBRE: 'A' } });
  red.enLinea = true; red.caida = true;
  assert.equal(await api.procesarColaPendiente(), 0);
  assert.equal(storage.obtenerColaOffline().length, 1);

  const r = await api.enviarConRespaldoOffline('guardarColegio', { payload: { ID_COLEGIO: 'cB', NOMBRE: 'B' } });
  assert.equal(r.encolado, true);
  assert.equal(storage.obtenerColaOffline().length, 2);
  assert.ok(!servidor.tabla('Colegios').some(c => c.ID_COLEGIO === 'cB'));
});

test('la sincronización NO pisa cambios locales que aún no se pudieron subir', async () => {
  reiniciar();
  await iniciarSesion();
  await api.sincronizarTodoDesdeNube();
  const local = storage.obtenerDBLocal();
  local.colegios.push({ ID_COLEGIO: 'cLocal', NOMBRE: 'SOLO LOCAL', GESTION: '2027', TIPO_PERIODO: 'T' });
  storage.guardarDBLocal(local);
  red.enLinea = false;
  await api.enviarConRespaldoOffline('guardarColegio', { payload: { ID_COLEGIO: 'cLocal', NOMBRE: 'SOLO LOCAL' } });

  red.enLinea = true; red.caida = false;
  servidor.ctx.eliminarConCascada(servidor.ss, 'colegio', ['c1']); // el servidor cambió mientras tanto
  // Se simula que la subida falla (el servidor responde "ocupado"): la cola no se vacía
  const candadoOriginal=servidor.ctx.conCandado;
  let primera=true;
  servidor.ctx.conCandado = fn => { if(primera){primera=false;return {ok:false,error:'Servidor ocupado, reintente en unos segundos.'};} return candadoOriginal(fn); };
  const sync = await api.sincronizarTodoDesdeNube();
  assert.ok(sync.ok);
  assert.ok(storage.obtenerDBLocal().colegios.some(c => c.ID_COLEGIO === 'cLocal'), 'el cambio local sigue ahí');
  assert.equal(sync.pendientes, 1);
});

test('sesión vencida: se avisa a la app, se cierra la sesión y el cambio queda en cola', async () => {
  reiniciar();
  await iniciarSesion();
  servidor.ctx.invalidarTodasLasSesiones();
  let avisos = 0;
  const oyente = () => { avisos++; };
  ventana.addEventListener('sesion-expirada', oyente);

  const r = await api.enviarConRespaldoOffline('guardarColegio', { payload: { ID_COLEGIO: 'cZ', NOMBRE: 'Z' } });
  ventana.removeEventListener('sesion-expirada', oyente);
  assert.equal(r.encolado, true);
  assert.equal(avisos, 1);
  assert.equal(storage.obtenerToken(), '');
  assert.equal(storage.obtenerColaOffline().length, 1);
  assert.ok(!servidor.tabla('Colegios').some(c => c.ID_COLEGIO === 'cZ'));
});

test('al volver a iniciar sesión, la cola pendiente se envía sola', async () => {
  reiniciar();
  await iniciarSesion();
  servidor.ctx.invalidarTodasLasSesiones();
  await api.enviarConRespaldoOffline('guardarColegio', { payload: { ID_COLEGIO: 'cZ', NOMBRE: 'Z' } });
  await iniciarSesion();
  const sync = await api.sincronizarTodoDesdeNube();
  assert.ok(sync.ok);
  assert.ok(servidor.tabla('Colegios').some(c => c.ID_COLEGIO === 'cZ'));
  assert.equal(storage.obtenerColaOffline().length, 0);
});

test('una cola anterior a una restauración se archiva, no se reaplica ni se pierde', async () => {
  reiniciar();
  const login=await iniciarSesion();
  await api.sincronizarTodoDesdeNube();
  red.enLinea=false;
  await api.enviarConRespaldoOffline('guardarCalificacionesLote',{notas:[{ID_EST:'e1',ID_ACT:'a1',NOTA:6}]});
  const db=servidor.llamar({action:'obtenerTodo',token:login.token}).db;
  db.calificaciones.find(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1').NOTA=2;
  const r=servidor.llamar({action:'restaurarRespaldo',token:login.token,db});
  assert.ok(r.ok,r.error);
  red.enLinea=true;
  const sync=await api.sincronizarTodoDesdeNube();
  assert.ok(sync.ok);
  assert.equal(storage.obtenerColaOffline().length,0);
  assert.equal(storage.obtenerErroresCola().length,1);
  assert.equal(storage.obtenerErroresCola()[0].extraData.notas[0].NOTA,6);
  assert.equal(storage.obtenerVersiones().__revisionDatos,r.revisionDatos);
  assert.equal(servidor.tabla('Calificaciones').find(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1').NOTA,2);
  assert.ok((await api.enviarConRespaldoOffline('guardarCalificacionesLote',{notas:[{ID_EST:'e1',ID_ACT:'a1',NOTA:5}]})).ok);
});
test('rechazo en línea no desaparece: conserva operación para revisión',async()=>{
  reiniciar();await iniciarSesion();await api.sincronizarTodoDesdeNube();
  const r=await api.enviarConRespaldoOffline('guardarCalificacionesLote',{notas:[{ID_EST:'e1',ID_ACT:'a1',NOTA:150}]});
  assert.equal(r.ok,false);
  assert.equal(storage.obtenerErroresCola()[0].extraData.notas[0].NOTA,150);
});
test('sincronización conserva versión de una nota vacía sin agregar una fila de nota',async()=>{
  reiniciar();const login=await iniciarSesion();
  const r=servidor.llamar({action:'guardarCalificacionesLote',token:login.token,notas:[{ID_EST:'e1',ID_ACT:'a1',NOTA:'',BASE:''}]});
  assert.ok(r.ok);
  await api.sincronizarTodoDesdeNube();
  assert.equal(storage.obtenerVersiones()['Calificaciones|e1__a1'],r.versiones['e1__a1']);
  assert.ok(!storage.obtenerDBLocal().calificaciones.some(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1'));
  assert.ok((await api.enviarConRespaldoOffline('guardarCalificacionesLote',{notas:[{ID_EST:'e1',ID_ACT:'a1',NOTA:4}]})).ok);
  assert.equal(servidor.tabla('Calificaciones').find(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1').NOTA,4);
});

test('error interno temporal: conserva la operación pendiente y no la archiva como rechazada', async () => {
  reiniciar();await iniciarSesion();await api.sincronizarTodoDesdeNube();
  let fallos=0;
  const orig=servidor.ctx.guardarCalificacionesLote;
  servidor.ctx.guardarCalificacionesLote=(...args)=>{
    if(fallos++<2) throw new Error('Fallo simulado');
    return orig(...args);
  };
  const r=await api.enviarConRespaldoOffline('guardarCalificacionesLote',{notas:[{ID_EST:'e1',ID_ACT:'a1',NOTA:6}]});
  assert.equal(r.encolado,true);
  assert.equal(storage.obtenerColaOffline().length,1);
  assert.equal(storage.obtenerErroresCola().length,0);
  await api.procesarColaPendiente();
  assert.equal(storage.obtenerColaOffline().length,1);
  assert.equal(await api.procesarColaPendiente(),1);
  assert.equal(storage.obtenerColaOffline().length,0);
  assert.equal(servidor.tabla('Calificaciones').find(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1').NOTA,6);
});
