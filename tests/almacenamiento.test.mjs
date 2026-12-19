// Almacenamiento local en IndexedDB (simulado con fake-indexeddb): migración, persistencia,
// tamaño mayor al límite de localStorage, fallos de escritura y varias pestañas.
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';

// localStorage simulado CON el límite real de ~5 MB
const LIMITE = 5 * 1024 * 1024;
const ls = new Map();
const bytesLS = () => [...ls.entries()].reduce((a, [k, v]) => a + k.length + v.length, 0);
globalThis.localStorage = {
  getItem: k => (ls.has(k) ? ls.get(k) : null),
  setItem: (k, v) => {
    if (bytesLS() - (ls.get(k)?.length || 0) + String(v).length > LIMITE) throw new Error('QuotaExceededError');
    ls.set(k, String(v));
  },
  removeItem: k => { ls.delete(k); }
};
const ventana = new EventTarget();
globalThis.window = ventana;
globalThis.CustomEvent = class extends Event { constructor(t, o) { super(t); this.detail = o?.detail; } };

const A = await import('../js/storage.js');
const K = { DB: 'reg_pedagogico_db_v1', COLA: 'reg_pedagogico_cola_v1', VERS: 'reg_pedagogico_versiones_v1', CONF: 'reg_pedagogico_conflictos_v1' };

async function limpiarTodo() {
  await A.__reiniciarAlmacenamientoParaPruebas();
  ls.clear();
  await new Promise((res, rej) => { const r = indexedDB.deleteDatabase('reg_pedagogico_idb'); r.onsuccess = res; r.onerror = rej; r.onblocked = res; });
}
const recargar = async () => { await A.__reiniciarAlmacenamientoParaPruebas(); return A.iniciarAlmacenamiento(); };
const lecturaDirectaIDB = () => new Promise((resolve, reject) => {
  const req = indexedDB.open('reg_pedagogico_idb', 1);
  req.onsuccess = () => {
    const bd = req.result; const tx = bd.transaction('kv', 'readonly'); const st = tx.objectStore('kv');
    const ks = st.getAllKeys(); const vs = st.getAll();
    tx.oncomplete = () => { bd.close(); resolve(new Map(ks.result.map((k, i) => [k, vs.result[i]]))); };
    tx.onerror = () => reject(tx.error);
  };
  req.onerror = () => reject(req.error);
});

test('sin iniciar IndexedDB la app sigue funcionando con localStorage (modo básico)', async () => {
  await limpiarTodo();
  assert.equal(A.modoAlmacenamiento(), 'local');
  A.guardarDBLocal({ colegios: [{ ID_COLEGIO: 'c1' }] });
  assert.ok(ls.has(K.DB));
  assert.equal(A.obtenerDBLocal().colegios.length, 1);
});

test('migra los datos de localStorage a IndexedDB y libera localStorage', async () => {
  await limpiarTodo();
  ls.set(K.DB, JSON.stringify({ colegios: [{ ID_COLEGIO: 'c1' }], estudiantes: [{ ID_EST: 'e1' }] }));
  ls.set(K.COLA, JSON.stringify([{ idOp: '1', action: 'guardarColegio', extraData: {} }]));
  ls.set(K.VERS, JSON.stringify({ 'Calificaciones|e1__a1': '123' }));
  ls.set(K.CONF, JSON.stringify([{ id: 'x' }]));
  ls.set('reg_pedagogico_token_v1', 'tok');                       // lo pequeño se queda donde está

  const r = await A.iniciarAlmacenamiento();
  assert.equal(r.modo, 'idb');
  assert.equal(r.migrado, 4);
  assert.equal(A.obtenerDBLocal().estudiantes.length, 1);
  assert.equal(A.obtenerColaOffline().length, 1);
  assert.equal(A.obtenerVersiones()['Calificaciones|e1__a1'], '123');
  assert.equal(A.obtenerConflictos().length, 1);
  for (const k of Object.values(K)) assert.ok(!ls.has(k), `${k} ya no debe estar en localStorage`);
  assert.equal(ls.get('reg_pedagogico_token_v1'), 'tok');
});

test('todo persiste después de "cerrar y abrir" la app', async () => {
  await limpiarTodo();
  await A.iniciarAlmacenamiento();
  A.guardarDBLocal({ colegios: [{ ID_COLEGIO: 'c9' }] });
  A.encolarOperacion({ action: 'guardarColegio', extraData: { payload: { ID_COLEGIO: 'c9' } } });
  A.guardarVersiones({ 'Asistencia|e1__k1__2027-03-01': '77' });
  A.guardarConflictos([{ id: 'c|1', tabla: 'Calificaciones' }]);
  await A.esperarGuardado();

  await recargar();
  assert.equal(A.obtenerDBLocal().colegios[0].ID_COLEGIO, 'c9');
  assert.equal(A.obtenerColaOffline().length, 1);
  assert.equal(A.obtenerVersiones()['Asistencia|e1__k1__2027-03-01'], '77');
  assert.equal(A.obtenerConflictos()[0].id, 'c|1');
});

test('una base MAYOR que el límite de localStorage (5 MB) se guarda y se recupera', async () => {
  await limpiarTodo();
  await A.iniciarAlmacenamiento();
  const grande = { calificaciones: Array.from({ length: 75000 }, (_, i) => ({ ID_EST: 'EST-' + i, ID_ACT: 'ACT-' + (i % 50), NOTA: i % 100, ACTUALIZADO: '1797471230096' })) };
  const bytes = JSON.stringify(grande).length;
  assert.ok(bytes > LIMITE, `la prueba exige más de 5 MB (tiene ${bytes})`);
  assert.throws(() => localStorage.setItem('x', JSON.stringify(grande)), /Quota/);   // con localStorage esto fallaba

  A.guardarDBLocal(grande);
  await A.esperarGuardado();
  await recargar();
  assert.equal(A.obtenerDBLocal().calificaciones.length, 75000);
});

test('muchas escrituras seguidas: gana la última y no se pierde nada', async () => {
  await limpiarTodo();
  await A.iniciarAlmacenamiento();
  for (let i = 0; i < 200; i++) A.guardarDBLocal({ colegios: [{ ID_COLEGIO: 'c' + i }] });
  for (let i = 0; i < 50; i++) A.encolarOperacion({ action: 'x', extraData: { i } });
  await A.esperarGuardado();
  await recargar();
  assert.equal(A.obtenerDBLocal().colegios[0].ID_COLEGIO, 'c199');
  assert.equal(A.obtenerColaOffline().length, 50);
});

test('borrar datos locales también se refleja tras recargar', async () => {
  await limpiarTodo();
  await A.iniciarAlmacenamiento();
  A.guardarDBLocal({ colegios: [{ ID_COLEGIO: 'c1' }] });
  A.guardarColaOffline([{ idOp: '1' }]);
  await A.esperarGuardado();
  A.limpiarDBLocal(); A.limpiarColaOffline();
  await A.esperarGuardado();
  await recargar();
  assert.equal(A.obtenerDBLocal().colegios.length, 0);
  assert.equal(A.obtenerColaOffline().length, 0);
});

test('si IndexedDB y localStorage difieren se usa IndexedDB y se guarda una copia de rescate', async () => {
  await limpiarTodo();
  await A.iniciarAlmacenamiento();
  A.guardarDBLocal({ colegios: [{ ID_COLEGIO: 'nuevo' }] });
  await A.esperarGuardado();
  await A.__reiniciarAlmacenamientoParaPruebas();
  ls.set(K.DB, JSON.stringify({ colegios: [{ ID_COLEGIO: 'viejo-de-localStorage' }] }));   // p. ej. se usó una versión antigua

  await A.iniciarAlmacenamiento();
  assert.equal(A.obtenerDBLocal().colegios[0].ID_COLEGIO, 'nuevo');
  assert.ok(!ls.has(K.DB));
  const enIdb = await lecturaDirectaIDB();
  assert.match(enIdb.get('ls_previo_' + K.DB), /viejo-de-localStorage/);
});

test('sin IndexedDB disponible: se queda en modo básico sin romperse', async () => {
  await limpiarTodo();
  const original = globalThis.indexedDB;
  delete globalThis.indexedDB;
  try {
    const r = await A.iniciarAlmacenamiento();
    assert.equal(r.modo, 'local');
    A.guardarDBLocal({ colegios: [{ ID_COLEGIO: 'c1' }] });
    assert.equal(A.obtenerDBLocal().colegios.length, 1);
  } finally {
    globalThis.indexedDB = original;
  }
});

test('si IndexedDB falla al guardar: aviso al docente y respaldo en localStorage', async () => {
  await limpiarTodo();
  await A.iniciarAlmacenamiento();
  const avisos = [];
  const oyente = (e) => avisos.push(e.detail);
  ventana.addEventListener('almacenamiento-error', oyente);
  const original = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...args) {
    if (args[1] === 'readwrite') throw new Error('QuotaExceededError simulada');
    return original.apply(this, args);
  };
  try {
    A.guardarDBLocal({ colegios: [{ ID_COLEGIO: 'importante' }] });
    await A.esperarGuardado();
  } finally {
    IDBDatabase.prototype.transaction = original;
    ventana.removeEventListener('almacenamiento-error', oyente);
  }
  assert.equal(avisos.length, 1);
  assert.match(avisos[0].mensaje, /Quota/);
  assert.equal(avisos[0].respaldado, true);
  assert.match(ls.get(K.DB), /importante/);
});

test('dos pestañas: lo que guarda una lo ve la otra', async () => {
  await limpiarTodo();
  const B = await import('../js/storage.js?pestana2');      // segunda copia del módulo = segunda pestaña
  try {
    await A.iniciarAlmacenamiento();
    await B.iniciarAlmacenamiento();

    A.guardarDBLocal({ colegios: [{ ID_COLEGIO: 'desde-A' }] });
    await A.esperarGuardado();
    for (let i = 0; i < 50 && B.obtenerDBLocal().colegios.length === 0; i++) await new Promise(r => setTimeout(r, 20));
    assert.equal(B.obtenerDBLocal().colegios[0]?.ID_COLEGIO, 'desde-A');

    B.guardarConflictos([{ id: 'desde-B' }]);
    await B.esperarGuardado();
    for (let i = 0; i < 50 && A.obtenerConflictos().length === 0; i++) await new Promise(r => setTimeout(r, 20));
    assert.equal(A.obtenerConflictos()[0]?.id, 'desde-B');
  } finally {
    await B.__reiniciarAlmacenamientoParaPruebas();           // siempre se cierra la conexión, aunque la prueba falle
  }
});

test('estado del almacenamiento informa el modo', async () => {
  await limpiarTodo();
  await A.iniciarAlmacenamiento();
  const e = await A.obtenerEstadoAlmacenamiento();
  assert.equal(e.modo, 'idb');
});
