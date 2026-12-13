import { CONFIG } from './config.js';
import {
  guardarDBLocal,
  obtenerDBLocal,
  obtenerColaOffline,
  guardarColaOffline,
  encolarOperacion,
  obtenerPinGuardado
} from './storage.js';

// Acciones públicas: NO se les adjunta el PIN docente.
const ACCIONES_PUBLICAS = new Set(['consultarPortalEstudiante', 'verificarInforme']);
const CLAVE_COLA_ERRORES = 'reg_pedagogico_cola_errores_v1';

let procesandoCola = false;

export async function llamarServidor(action, extraData = {}) {
  const payload = { action, ...extraData };
  if (!ACCIONES_PUBLICAS.has(action)) payload.pin = obtenerPinGuardado();

  const res = await fetch(CONFIG.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  return await res.json();
}

function esErrorDePin(resp) {
  return Boolean(resp && resp.error && /PIN|intentos|ocupado/i.test(String(resp.error)));
}

export async function sincronizarTodoDesdeNube() {
  if (!navigator.onLine) return { ok: false, offline: true };
  await procesarColaPendiente();

  const resp = await llamarServidor('obtenerTodo');
  // Compatibilidad: el servidor responde { db } (antes el cliente esperaba { datos }).
  const datos = resp.db || resp.datos;
  if (resp.ok && datos) {
    const hayPendientes = obtenerColaOffline().length > 0;
    const localVacia = obtenerDBLocal().colegios.length === 0;
    // Si quedan cambios sin subir, NO se pisa la base local (se perderían).
    if (!hayPendientes || localVacia) {
      guardarDBLocal(datos);
    } else {
      resp.pendientes = obtenerColaOffline().length;
    }
  }
  return resp;
}

export async function enviarConRespaldoOffline(action, extraData = {}) {
  if (!navigator.onLine) {
    encolarOperacion({ action, extraData });
    return { ok: true, encolado: true };
  }

  // Mantener el orden: si hay operaciones viejas pendientes, se intentan primero.
  if (obtenerColaOffline().length > 0) {
    await procesarColaPendiente();
    if (obtenerColaOffline().length > 0) {
      encolarOperacion({ action, extraData });
      return { ok: true, encolado: true };
    }
  }

  try {
    const resp = await llamarServidor(action, extraData);
    if (!resp.ok && (!resp.error || esErrorDePin(resp))) {
      encolarOperacion({ action, extraData });
      return { ok: true, encolado: true, aviso: resp.error || '' };
    }
    return resp;
  } catch {
    encolarOperacion({ action, extraData });
    return { ok: true, encolado: true };
  }
}

export function obtenerColaErrores() {
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE_COLA_ERRORES) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function limpiarColaErrores() {
  localStorage.removeItem(CLAVE_COLA_ERRORES);
}

export async function procesarColaPendiente() {
  if (procesandoCola || !navigator.onLine) return 0;
  const cola = obtenerColaOffline();
  if (!cola.length) return 0;

  procesandoCola = true;
  const resueltos = new Set();
  const conError = [];
  let sincronizados = 0;

  try {
    for (const item of cola) {
      try {
        const resp = await llamarServidor(item.action, item.extraData);
        if (resp.ok) {
          resueltos.add(item.idOp);
          sincronizados++;
        } else if (esErrorDePin(resp)) {
          break; // PIN inválido o bloqueo: conservar todo lo pendiente y no insistir
        } else {
          // Error permanente del servidor: se aparta para no bloquear el resto de la cola.
          resueltos.add(item.idOp);
          conError.push({ ...item, error: resp.error || 'desconocido' });
        }
      } catch {
        break; // Sin red: conservar el orden y reintentar luego
      }
    }
  } finally {
    // Releer la cola actual: pudieron encolarse operaciones nuevas mientras se procesaba.
    const actual = obtenerColaOffline().filter(op => !resueltos.has(op.idOp));
    guardarColaOffline(actual);
    if (conError.length) {
      try {
        const previos = JSON.parse(localStorage.getItem(CLAVE_COLA_ERRORES) || '[]');
        localStorage.setItem(CLAVE_COLA_ERRORES, JSON.stringify([...previos, ...conError].slice(-50)));
      } catch { /* sin espacio: se ignora */ }
    }
    procesandoCola = false;
  }
  return sincronizados;
}
