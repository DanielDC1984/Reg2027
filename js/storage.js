import { BOVEDA_ID, nuevaBoveda, descifrarBoveda, cifrarBoveda } from './boveda.js';
// ============================================================================
// ALMACENAMIENTO LOCAL
// Los datos grandes (base del cuaderno, cola sin conexión, versiones y conflictos) viven en
// IndexedDB (cientos de MB) en lugar de localStorage (~5 MB). Como el resto de la app los lee de
// forma síncrona, se mantiene una copia en memoria y se guarda en segundo plano.
// Si IndexedDB no está disponible, se usa localStorage como antes.
// Lo pequeño (token, huella del PIN) sigue en localStorage.
// ============================================================================
const KEYS_LOCAL = {
  DB: 'reg_pedagogico_db_v1',
  PIN: 'reg_pedagogico_pin_v1',     // heredado: ya no se guarda el PIN
  TOKEN: 'reg_pedagogico_token_v1',
  QUEUE: 'reg_pedagogico_cola_v1',
  VERSIONES: 'reg_pedagogico_versiones_v1',     // marca ACTUALIZADO que este dispositivo vio de cada nota
  CONFLICTOS: 'reg_pedagogico_conflictos_v1',   // cambios que chocaron con otro dispositivo (por resolver)
  ERRORES: 'reg_pedagogico_cola_errores_v1',
  LOGO: 'reg_pedagogico_logo_v1'                // logo del colegio para los PDF (solo en este dispositivo)
};

const CLAVES_IDB = [KEYS_LOCAL.DB, KEYS_LOCAL.QUEUE, KEYS_LOCAL.VERSIONES, KEYS_LOCAL.CONFLICTOS, KEYS_LOCAL.LOGO, KEYS_LOCAL.ERRORES];
const NOMBRE_BD = 'reg_pedagogico_idb';
const ALMACEN = 'kv';

const DB_VACIA = {
  colegios: [],
  periodos: [],
  dimensiones: [],
  cursos: [],
  estudiantes: [],
  actividades: [],
  calificaciones: [],
  asistencia: [],
  comportamiento: [],
  auxGrupos: [],
  auxNotas: [],
  asesorAreas: [],
  asesorNotas: []
};

// ---------------------------------------------------------------------------
// Capa de almacenamiento (IndexedDB con copia en memoria, o localStorage)
// ---------------------------------------------------------------------------
let modo = 'local';          // 'idb' | 'local'
let bd = null;
let cache = new Map();
let canal = null;
const sucios = new Set();
let volcadoProgramado = false;
let volcadoActual = Promise.resolve();
let seguridadActiva = false;
let tokenMemoria = '';
let claveBoveda = null;
let salBoveda = null;
let falloBoveda = false;
let liberarPestana = null;
let pendientePestana = null;
let rotando = false;
let escribiendoSeguro = false;


const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => localStorage.setItem(k, v);
const lsRemove = (k) => { try { localStorage.removeItem(k); } catch { /* sin acceso */ } };

const avisar = (nombre, detalle) => {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent(nombre, { detail: detalle }));
  }
};

function abrirBD() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(NOMBRE_BD, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(ALMACEN); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('No se pudo abrir IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB bloqueada por otra pestaña'));
  });
}

function leerTodoBD() {
  return new Promise((resolve, reject) => {
    const tx = bd.transaction(ALMACEN, 'readonly');
    const store = tx.objectStore(ALMACEN);
    const claves = store.getAllKeys();
    const valores = store.getAll();
    tx.oncomplete = () => resolve(new Map(claves.result.map((k, i) => [k, valores.result[i]])));
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Lectura cancelada'));
  });
}

function escribirBD(pares, borrar = []) {
  return new Promise((resolve, reject) => {
    const tx = bd.transaction(ALMACEN, 'readwrite');
    const store = tx.objectStore(ALMACEN);
    pares.forEach(([k, v]) => store.put(v, k));
    borrar.forEach(k => store.delete(k));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Escritura cancelada'));
  });
}

export async function iniciarAlmacenamiento() {
  if (modo === 'idb') return { modo };
  if (typeof indexedDB === 'undefined') {
    return { modo: 'local', motivo: 'IndexedDB no disponible' };
  }
  try {
    bd = await abrirBD();
    const guardado = await leerTodoBD();
    if (guardado.has(BOVEDA_ID)) { modo = 'bloqueado'; return { modo, motivo: 'Bóveda cifrada; inicie sesión.' }; }
    cache = new Map();
    const aEscribir = [];

    for (const clave of CLAVES_IDB) {
      const enIdb = guardado.get(clave);
      const enLs = lsGet(clave);
      if (enIdb !== undefined) {
        cache.set(clave, enIdb);
        // Si localStorage también tiene algo distinto (p. ej. se usó una versión antigua), se guarda de rescate.
        if (enLs !== null && enLs !== enIdb) aEscribir.push([`ls_previo_${clave}`, enLs]);
      } else if (enLs !== null) {
        cache.set(clave, enLs);          // migración desde localStorage
        aEscribir.push([clave, enLs]);
      }
    }
    if (aEscribir.length) await escribirBD(aEscribir);
    // Recién con todo confirmado en IndexedDB se libera localStorage.
    CLAVES_IDB.forEach(lsRemove);

    modo = 'idb';
    abrirCanal();
    try {
      if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) navigator.storage.persist();
    } catch { /* opcional */ }
    return { modo, migrado: aEscribir.filter(([k]) => !k.startsWith('ls_previo_')).length };
  } catch (err) {
    modo = 'local';
    bd = null;
    return { modo: 'local', motivo: String(err && err.message ? err.message : err) };
  }
}

// En producción se activa ANTES de inicializar cualquier módulo. La ruta no cifrada
// solo se conserva para la migración y las pruebas de versiones anteriores.
export function prepararAlmacenamientoSeguro() {
  seguridadActiva = true;
  modo = 'bloqueado';
  tokenMemoria = '';
  lsRemove(KEYS_LOCAL.TOKEN);
  lsRemove(KEYS_LOCAL.PIN);
}

async function reservarPestana() {
  if (liberarPestana || !globalThis.navigator?.locks) return;
  let resolver;
  const obtenida = new Promise(r => { resolver = r; });
  pendientePestana = navigator.locks.request('reg-pedagogico-boveda-v2', { ifAvailable:true }, lock => {
    if (!lock) { resolver(false); return; }
    return new Promise(r => { liberarPestana = r; resolver(true); });
  }).catch(() => resolver(false));
  if (!await obtenida) throw new Error('El cuaderno ya está abierto en otra pestaña. Ciérrela primero.');
}

function liberarReserva() {
  if (liberarPestana) liberarPestana();
  liberarPestana = null;
  pendientePestana = null;
}

async function abrirBDSegura() {
  if (typeof indexedDB === 'undefined') throw new Error('IndexedDB no disponible. No se guardarán datos sin cifrar.');
  if (!bd) bd = await abrirBD();
  return leerTodoBD();
}

// No se migra nada sin autenticación en línea; una clave incorrecta nunca sobrescribe la bóveda.
export async function abrirAlmacenamientoSeguro(frase, { permitirMigracion = false } = {}) {
  if (!seguridadActiva) prepararAlmacenamientoSeguro();
  if (modo === 'seguro') throw new Error('La bóveda ya está abierta.');
  await reservarPestana();
  try {
    const guardado = await abrirBDSegura();
    const registro = guardado.get(BOVEDA_ID);
    if (registro) {
      const abierto = await descifrarBoveda(registro, frase);
      cache = abierto.mapa;
      claveBoveda = abierto.clave;
      salBoveda = registro.sal;
      // Una versión antigua no debe volver a escribir texto claro. Conservar cualquier resto como rescate cifrado.
      const restos = Array.from(guardado).filter(([k]) => k !== BOVEDA_ID);
      for (const k of CLAVES_IDB) { const v = lsGet(k); if (v !== null) restos.push(['ls_'+k, v]); }
      if (restos.length) {
        restos.forEach(([k,v]) => { if (typeof v === 'string') cache.set('rescate_'+k, v); });
        await escribirBD([[BOVEDA_ID, await cifrarBoveda(cache, claveBoveda, salBoveda)]], [...guardado.keys()].filter(k=>k!==BOVEDA_ID));
      }
    } else {
      if (!permitirMigracion) throw new Error('Primera activación: conéctese a internet para proteger el cuaderno.');
      const mapa = new Map();
      for (const [k,v] of guardado) if (typeof v === 'string') mapa.set(k, v);
      for (const k of CLAVES_IDB) {
        const local = lsGet(k);
        if (local === null) continue;
        if (mapa.has(k) && mapa.get(k) !== local) mapa.set('rescate_ls_'+k, local);
        else mapa.set(k, local);
      }
      // La creación del registro y la eliminación de copias antiguas son una sola transacción.
      const nueva = await nuevaBoveda(mapa, frase);
      await escribirBD([[BOVEDA_ID, nueva.registro]], [...guardado.keys()]);
      cache = mapa;
      claveBoveda = nueva.clave;
      salBoveda = nueva.registro.sal;
    }
    // Solo después de confirmarse IndexedDB se elimina el texto claro heredado.
    CLAVES_IDB.forEach(lsRemove);
    lsRemove(KEYS_LOCAL.TOKEN);
    lsRemove(KEYS_LOCAL.PIN);
    lsRemove('reg_pedagogico_pinhash_v1');
    falloBoveda = false;
    modo = 'seguro';
    try { navigator.storage?.persist?.().catch(()=>{}); } catch {}
    return { modo, rescates: [...cache.keys()].filter(k=>k.startsWith('rescate_') || k.startsWith('ls_previo_')).length };
  } catch (e) {
    cache = new Map(); claveBoveda = null; salBoveda = null; modo = 'bloqueado';
    liberarReserva();
    throw e;
  }
}

export function almacenamientoSeguroAbierto() { return modo === 'seguro'; }
export function cambiosLocalesPendientesDeGuardar() { return modo==='seguro' && (sucios.size || volcadoProgramado || escribiendoSeguro || rotando || falloBoveda); }
export function obtenerRescatesLocales() {
  return Object.fromEntries([...cache].filter(([k])=>k.startsWith('rescate_') || k.startsWith('ls_previo_')));
}

export async function rotarClaveLocal(frase) {
  if (modo !== 'seguro') throw new Error('Bóveda bloqueada.');
  if (!await esperarGuardado()) throw new Error('No se pudo confirmar el guardado anterior.');
  rotando = true;
  try {
    const nueva = await nuevaBoveda(new Map(cache), frase);
    await escribirBD([[BOVEDA_ID, nueva.registro]]);
    claveBoveda = nueva.clave;
    salBoveda = nueva.registro.sal;
  } finally {
    rotando = false;
    if (sucios.size) programarVolcado();
  }
}
export async function bloquearAlmacenamientoSeguro() {
  if (modo === 'seguro' && !await esperarGuardado()) return false;
  tokenMemoria = ''; cache = new Map(); claveBoveda = null; salBoveda = null;
  modo = 'bloqueado';
  if (bd) { bd.close(); bd = null; }
  liberarReserva();
  return true;
}

// Varias pestañas: si otra pestaña guardó algo, esta recarga esa clave desde IndexedDB.
function abrirCanal() {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    canal = new BroadcastChannel('reg_pedagogico_kv');
    if (canal.unref) canal.unref();
    canal.onmessage = async (ev) => {
      const claves = (ev.data && ev.data.claves) || [];
      if (modo !== 'idb' || !claves.length) return;
      try {
        const datos = await leerTodoBD();
        claves.forEach(k => { if (datos.has(k)) cache.set(k, datos.get(k)); else cache.delete(k); });
        avisar('almacenamiento-actualizado', { claves });
      } catch { /* se reintentará con el siguiente aviso */ }
    };
  } catch { canal = null; }
}

function programarVolcado() {
  if (volcadoProgramado || rotando) return;
  volcadoProgramado = true;
  volcadoActual = volcadoActual.then(volcar, volcar);
}

async function volcar() {
  volcadoProgramado = false;
  if (rotando) return;
  if (modo === 'seguro' && sucios.size) {
    const claves = [...sucios];
    sucios.clear();
    escribiendoSeguro = true;
    try {
      const registro = await cifrarBoveda(new Map(cache), claveBoveda, salBoveda);
      await escribirBD([[BOVEDA_ID, registro]]);
      falloBoveda = false;
    } catch (err) {
      claves.forEach(k=>sucios.add(k));
      falloBoveda = true;
      avisar('almacenamiento-error', { mensaje: 'No se pudo guardar la bóveda cifrada. No se generó copia sin cifrar.', respaldado:false });
    } finally { escribiendoSeguro = false; }
    return;
  }
  if (!sucios.size || modo !== 'idb') { sucios.clear(); return; }
  const claves = Array.from(sucios);
  sucios.clear();
  const pares = [];
  const borrar = [];
  claves.forEach(k => (cache.has(k) ? pares.push([k, cache.get(k)]) : borrar.push(k)));
  try {
    await escribirBD(pares, borrar);
    if (canal) canal.postMessage({ claves });
  } catch (err) {
    // No se pudo guardar en IndexedDB (p. ej. sin espacio): respaldo en localStorage y aviso al docente.
    let respaldado = true;
    try { pares.forEach(([k, v]) => lsSet(k, v)); } catch { respaldado = false; }
    avisar('almacenamiento-error', { mensaje: String(err && err.message ? err.message : err), respaldado });
  }
}

// Espera a que lo último pedido para guardar ya esté escrito en el dispositivo.
export async function esperarGuardado() {
  while (rotando) await new Promise(r=>setTimeout(r,50));
  let previo;
  do {
    previo = volcadoActual;
    await previo;
  } while (previo !== volcadoActual);
  if (modo === 'seguro' && falloBoveda) {
    programarVolcado(); await volcadoActual;
  }
  return !falloBoveda;
}

function leer(clave) {
  if (modo === 'bloqueado') return null;
  if (modo === 'idb' || modo === 'seguro') return cache.has(clave) ? cache.get(clave) : null;
  return lsGet(clave);
}

function escribir(clave, valor) {
  if (modo === 'bloqueado') throw new Error('Bóveda bloqueada.');
  if (modo === 'idb' || modo === 'seguro') {
    cache.set(clave, valor);
    sucios.add(clave);
    programarVolcado();
  } else {
    lsSet(clave, valor);
  }
}

function borrar(clave) {
  if (modo === 'bloqueado') throw new Error('Bóveda bloqueada.');
  if (modo === 'idb' || modo === 'seguro') {
    cache.delete(clave);
    sucios.add(clave);
    programarVolcado();
  } else {
    lsRemove(clave);
  }
}

// Solo para pruebas: simula cerrar y volver a abrir la aplicación.
export async function __reiniciarAlmacenamientoParaPruebas() {
  await esperarGuardado();
  if (canal) { canal.close(); canal = null; }
  if (bd) { bd.close(); bd = null; }
  cache = new Map();
  sucios.clear();
  modo = 'local';
  seguridadActiva = false; tokenMemoria = ''; claveBoveda = null; salBoveda = null; falloBoveda = false; liberarReserva();
}

export function modoAlmacenamiento() {
  return modo;
}

export async function obtenerEstadoAlmacenamiento() {
  const estado = { modo, persistente: null, usadoMB: null, cuotaMB: null };
  try {
    if (navigator.storage && navigator.storage.persisted) estado.persistente = await navigator.storage.persisted();
    if (navigator.storage && navigator.storage.estimate) {
      const { usage, quota } = await navigator.storage.estimate();
      estado.usadoMB = Math.round((usage || 0) / 1048576 * 10) / 10;
      estado.cuotaMB = Math.round((quota || 0) / 1048576);
    }
  } catch { /* opcional */ }
  return estado;
}

// ---------------------------------------------------------------------------
// Base del cuaderno
// ---------------------------------------------------------------------------
export function obtenerDBLocal() {
  try {
    const raw = leer(KEYS_LOCAL.DB);
    if (!raw) return structuredClone(DB_VACIA);
    return { ...structuredClone(DB_VACIA), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DB_VACIA);
  }
}

let cambiosDBLocal=0;
export function marcaCambiosDBLocal(){return cambiosDBLocal;}
export function guardarDBLocal(db) {
  cambiosDBLocal++;
  escribir(KEYS_LOCAL.DB, JSON.stringify(db));
}

export function limpiarDBLocal() {
  cambiosDBLocal++;
  borrar(KEYS_LOCAL.DB);
}

// ---------------------------------------------------------------------------
// Sesión (pequeño: se queda en localStorage)
// ---------------------------------------------------------------------------
export function obtenerToken() {
  return seguridadActiva ? tokenMemoria : localStorage.getItem(KEYS_LOCAL.TOKEN) || '';
}

export function guardarToken(token) {
  if (seguridadActiva) tokenMemoria = token;
  else localStorage.setItem(KEYS_LOCAL.TOKEN, token);
}

// Cierra la sesión local. Conserva los datos del cuaderno y la cola de cambios pendientes.
export function cerrarSesionDocente() {
  tokenMemoria = '';
  localStorage.removeItem(KEYS_LOCAL.TOKEN);
  localStorage.removeItem(KEYS_LOCAL.PIN); // PIN en texto plano de versiones anteriores
}

// ---------------------------------------------------------------------------
// Cola sin conexión
// ---------------------------------------------------------------------------
export function obtenerColaOffline() {
  try {
    const raw = leer(KEYS_LOCAL.QUEUE);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function encolarOperacion(operacion) {
  const cola = obtenerColaOffline();
  cola.push({
    idOp: Date.now() + Math.random().toString(36).slice(2, 6),
    timestamp: new Date().toISOString(),
    ...operacion
  });
  escribir(KEYS_LOCAL.QUEUE, JSON.stringify(cola));
}

export const encolarOperacionOffline = encolarOperacion;

export function guardarColaOffline(cola) {
  escribir(KEYS_LOCAL.QUEUE, JSON.stringify(cola));
}

export function limpiarColaOffline() {
  borrar(KEYS_LOCAL.QUEUE);
}

// ---------------------------------------------------------------------------
// Versiones de notas (detección de conflictos entre dispositivos)
// ---------------------------------------------------------------------------
export function obtenerVersiones() {
  try {
    return JSON.parse(leer(KEYS_LOCAL.VERSIONES) || '{}') || {};
  } catch {
    return {};
  }
}

export function guardarVersiones(mapa) {
  escribir(KEYS_LOCAL.VERSIONES, JSON.stringify(mapa));
}

export function obtenerConflictos() {
  try {
    return JSON.parse(leer(KEYS_LOCAL.CONFLICTOS) || '[]') || [];
  } catch {
    return [];
  }
}

export function guardarConflictos(lista) {
  escribir(KEYS_LOCAL.CONFLICTOS, JSON.stringify(lista));
}

// ---------- Logo del colegio (solo en este dispositivo) ----------
export function obtenerLogo() {
  try {
    const raw = leer(KEYS_LOCAL.LOGO);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function guardarLogo(logo) {
  escribir(KEYS_LOCAL.LOGO, JSON.stringify(logo));
}

export function borrarLogo() {
  borrar(KEYS_LOCAL.LOGO);
}

export function obtenerErroresCola() {
  try { return JSON.parse(leer(KEYS_LOCAL.ERRORES) || '[]'); } catch { return []; }
}
export function guardarErroresCola(lista) {
  escribir(KEYS_LOCAL.ERRORES, JSON.stringify(lista));
}
