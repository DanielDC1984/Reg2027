import { CONFIG } from './config.js';
import {
  guardarDBLocal,
  obtenerDBLocal,
  obtenerColaOffline,
  guardarColaOffline,
  encolarOperacion,
  obtenerToken,
  cerrarSesionDocente,
  obtenerVersiones,
  guardarVersiones,
  obtenerConflictos,
  guardarConflictos, obtenerErroresCola, guardarErroresCola, esperarGuardado
} from './storage.js';

// Acciones públicas: NO se les adjunta el token de sesión docente.
const ACCIONES_PUBLICAS = new Set(['consultarPortalEstudiante', 'verificarInforme', 'iniciarSesion']);

let procesandoCola = false;

// ---------------------------------------------------------------------------
// Control de conflictos entre dispositivos
// Cada nota/asistencia tiene una versión (ACTUALIZADO). Al guardar se envía BASE = la versión que este
// dispositivo vio al editar; si otro dispositivo la cambió antes, el servidor devuelve un conflicto
// en lugar de sobrescribir, y el docente decide (ver conflictos.js).
// ---------------------------------------------------------------------------
export const LOTES_VERSIONADOS = {
  guardarCalificacionesLote: { lista: 'notas', tabla: 'Calificaciones', local: 'calificaciones', campos: ['ID_EST', 'ID_ACT'], valores: ['NOTA'] },
  guardarAuxNotasLote: { lista: 'notas', tabla: 'AuxNotas', local: 'auxNotas', campos: ['ID_EST', 'ID_SUB'], valores: ['NOTA'] },
  guardarAsistenciaLote: { lista: 'registros', tabla: 'Asistencia', local: 'asistencia', campos: ['ID_EST', 'ID_CURSO', 'FECHA'], valores: ['ESTADO'] },
  guardarAsesorNotasLote: { lista: 'notas', tabla: 'AsesorNotas', local: 'asesorNotas', campos: ['ID_EST', 'ID_AREA_ASESOR'], valores: ['T1', 'T2', 'T3', 'T4'] }
};
const CONFIG_POR_TABLA = Object.fromEntries(Object.entries(LOTES_VERSIONADOS).map(([accion, c]) => [c.tabla, { ...c, accion }]));

const textoClave = (campos, obj) => campos.map(c => String(obj[c] ?? '').trim()).join('__');
export const claveVersion = (cfg, obj) => `${cfg.tabla}|${textoClave(cfg.campos, obj)}`;

function adjuntarBase(action, extraData) {
  const cfg = LOTES_VERSIONADOS[action];
  if (!cfg || !Array.isArray(extraData?.[cfg.lista])) return extraData;
  const versiones = obtenerVersiones();
  return {
    ...extraData,
    [cfg.lista]: extraData[cfg.lista].map(it => (it.BASE !== undefined ? it : { ...it, BASE: versiones[claveVersion(cfg, it)] ?? '' }))
  };
}

export function reconstruirVersiones(datos) {
  const mapa = {};
  Object.values(LOTES_VERSIONADOS).forEach(cfg => {
    (datos?.[cfg.local] || []).forEach(fila => {
      const v = String(fila.ACTUALIZADO ?? '').trim();
      if (v) mapa[claveVersion(cfg, fila)] = v;
    });
  });
  guardarVersiones(mapa);
}

// Procesa la respuesta de un guardado por lote: actualiza versiones y registra conflictos.
function procesarRespuestaVersionada(action, resp, propias) {
  const cfg = LOTES_VERSIONADOS[action];
  if (!cfg || !resp || !resp.ok) return;

  const enConflicto = new Set((resp.conflictos || []).map(c => `${cfg.tabla}|${textoClave(cfg.campos, c.clave)}`));
  const versiones = obtenerVersiones();
  Object.entries(resp.versiones || {}).forEach(([k, v]) => {
    const clave = `${cfg.tabla}|${k}`;
    if (enConflicto.has(clave)) return;   // mientras no se resuelva, la base sigue siendo la vieja
    if (v === '') delete versiones[clave]; else versiones[clave] = String(v);
    if (propias) propias[clave] = String(v);
  });
  guardarVersiones(versiones);

  if (resp.conflictos && resp.conflictos.length) {
    const lista = obtenerConflictos();
    resp.conflictos.forEach(c => {
      const id = `${c.tabla}|${textoClave(CONFIG_POR_TABLA[c.tabla].campos, c.clave)}`;
      const sin = lista.filter(x => x.id !== id);   // si ya había uno de la misma nota, se reemplaza por el más reciente
      sin.push({ ...c, id, detectado: new Date().toISOString() });
      lista.length = 0;
      lista.push(...sin);
    });
    guardarConflictos(lista);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('conflictos-notas'));
  }
}

// Los envíos se serializan: cada uno toma la versión que dejó el anterior (evita falsos conflictos).
let cadenaEnvios = Promise.resolve();
function serializar(fn) {
  const p = cadenaEnvios.then(fn, fn);
  cadenaEnvios = p.catch(() => {});
  return p;
}

// 'local' = ingreso sin internet: todavía no hay sesión en la nube.
const tokenNube = () => {
  const t = obtenerToken();
  return t === 'local' ? '' : t;
};

export function haySesionNube() {
  return Boolean(tokenNube());
}

// opciones.sinCerrarSesion: si el servidor dice que la sesión venció, NO se cierra la sesión local ni se muestra
// la pantalla de PIN; quien llama decide qué hacer (p. ej. generar un PDF sin QR).
export async function llamarServidor(action, extraData = {}, opciones = {}) {
  const payload = { action, ...extraData, seguridadCliente: 2 };
  if (!ACCIONES_PUBLICAS.has(action)) payload.token = tokenNube();

  const res = await fetch(CONFIG.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    keepalive: action === 'cerrarSesion',
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(60000) : undefined
  });
  const data = await res.json();
  if (data && data.sesionInvalida && !opciones.sinCerrarSesion) {
    // El servidor ya no reconoce la sesión: se cierra y la app pide el PIN de nuevo.
    cerrarSesionDocente();
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('sesion-expirada'));
  }
  return data;
}

export function iniciarSesionServidor(pin) {
  return llamarServidor('iniciarSesion', { pin });
}

function esErrorDePin(resp) {
  if (resp && resp.sesionInvalida) return true;
  return Boolean(resp && resp.error && /PIN|intentos|ocupado|sesi[oó]n/i.test(String(resp.error)));
}

export async function sincronizarTodoDesdeNube() {
  if (!navigator.onLine) return { ok: false, offline: true };
  if (!tokenNube()) return { ok: false, sinSesion: true, error: 'Sin sesión. Ingrese su PIN.' };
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
      reconstruirVersiones(datos);
    } else {
      resp.pendientes = obtenerColaOffline().length;
    }
  }
  return resp;
}

export function enviarConRespaldoOffline(action, extraDataOriginal = {}) {
  return serializar(() => enviarInterno(action, extraDataOriginal));
}

async function enviarInterno(action, extraDataOriginal) {
  // La base (versión vista) se fija AHORA, al momento de editar, aunque el envío quede en cola.
  const extraData = adjuntarBase(action, extraDataOriginal);

  if (!navigator.onLine || !tokenNube()) {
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
    procesarRespuestaVersionada(action, resp);
    return resp;
  } catch {
    encolarOperacion({ action, extraData });
    return { ok: true, encolado: true };
  }
}

export async function procesarColaPendiente() {
  if (procesandoCola || !navigator.onLine || !tokenNube()) return 0;
  const cola = obtenerColaOffline();
  if (!cola.length) return 0;

  procesandoCola = true;
  const resueltos = new Set();
  const conError = [];
  const propias = {};   // versiones que dejaron MIS propias operaciones en esta pasada
  let sincronizados = 0;

  try {
    for (const item of cola) {
      try {
        const resp = await llamarServidor(item.action, rebasar(item, propias));
        if (resp.ok) {
          procesarRespuestaVersionada(item.action, resp, propias);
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
        const previos = obtenerErroresCola();
        guardarErroresCola([...previos, ...conError].slice(-50));
      } catch { /* sin espacio: se ignora */ }
    }
    procesandoCola = false;
  }
  return sincronizados;
}

// Si dos cambios en cola tocan la misma nota, el segundo parte de la versión que dejó el primero
// (porque lo único que cambió fue mi propio cambio anterior), así no se marca un falso conflicto.
function rebasar(item, propias) {
  const cfg = LOTES_VERSIONADOS[item.action];
  if (!cfg || !Array.isArray(item.extraData?.[cfg.lista])) return item.extraData;
  return {
    ...item.extraData,
    [cfg.lista]: item.extraData[cfg.lista].map(it => {
      const k = claveVersion(cfg, it);
      return (it.BASE !== undefined && propias[k] !== undefined) ? { ...it, BASE: propias[k] } : it;
    })
  };
}

export async function esperarEnvios() {
  await cadenaEnvios;
  // Un reenvío de cola iniciado por el evento online puede estar activo.
  while (procesandoCola) await new Promise(r=>setTimeout(r, 100));
  return esperarGuardado();
}
