import { CONFIG } from './config.js';
import {
  guardarDBLocal,
  obtenerColaOffline,
  encolarOperacion,
  limpiarColaOffline,
  obtenerPinGuardado
} from './storage.js';

export async function llamarServidor(action, extraData = {}) {
  const pin = obtenerPinGuardado();
  const payload = { action, pin, ...extraData };

  const res = await fetch(CONFIG.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  return await res.json();
}

export async function sincronizarTodoDesdeNube() {
  if (!navigator.onLine) return { ok: false, offline: true };
  await procesarColaPendiente();
  const resp = await llamarServidor('obtenerTodo');
  if (resp.ok && resp.datos) {
    guardarDBLocal(resp.datos);
  }
  return resp;
}

export async function enviarConRespaldoOffline(action, extraData = {}) {
  if (!navigator.onLine) {
    encolarOperacion({ action, extraData });
    return { ok: true, encolado: true };
  }
  try {
    const resp = await llamarServidor(action, extraData);
    if (!resp.ok && !resp.error) {
      encolarOperacion({ action, extraData });
      return { ok: true, encolado: true };
    }
    return resp;
  } catch {
    encolarOperacion({ action, extraData });
    return { ok: true, encolado: true };
  }
}

export async function procesarColaPendiente() {
  const cola = obtenerColaOffline();
  if (!cola.length || !navigator.onLine) return 0;

  const pendientes = [];
  let sincronizados = 0;

  for (const item of cola) {
    try {
      const resp = await llamarServidor(item.action, item.extraData);
      if (resp.ok) {
        sincronizados++;
      } else {
        pendientes.push(item);
      }
    } catch {
      pendientes.push(item);
    }
  }

  if (pendientes.length === 0) {
    limpiarColaOffline();
  } else {
    localStorage.setItem(CONFIG.STORAGE_COLA_KEY, JSON.stringify(pendientes));
  }
  return sincronizados;
}
