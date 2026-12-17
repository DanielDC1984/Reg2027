const KEYS_LOCAL = {
  DB: 'reg_pedagogico_db_v1',
  PIN: 'reg_pedagogico_pin_v1',     // heredado: ya no se guarda el PIN
  TOKEN: 'reg_pedagogico_token_v1',
  QUEUE: 'reg_pedagogico_cola_v1',
  VERSIONES: 'reg_pedagogico_versiones_v1',     // marca ACTUALIZADO que este dispositivo vio de cada nota
  CONFLICTOS: 'reg_pedagogico_conflictos_v1'    // cambios que chocaron con otro dispositivo (por resolver)
};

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

export function obtenerDBLocal() {
  try {
    const raw = localStorage.getItem(KEYS_LOCAL.DB);
    if (!raw) return structuredClone(DB_VACIA);
    return { ...structuredClone(DB_VACIA), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DB_VACIA);
  }
}

export function guardarDBLocal(db) {
  localStorage.setItem(KEYS_LOCAL.DB, JSON.stringify(db));
}

export function limpiarDBLocal() {
  localStorage.removeItem(KEYS_LOCAL.DB);
}

export function obtenerToken() {
  return localStorage.getItem(KEYS_LOCAL.TOKEN) || '';
}

export function guardarToken(token) {
  localStorage.setItem(KEYS_LOCAL.TOKEN, token);
}

// Cierra la sesión local. Conserva los datos del cuaderno y la cola de cambios pendientes.
export function cerrarSesionDocente() {
  localStorage.removeItem(KEYS_LOCAL.TOKEN);
  localStorage.removeItem(KEYS_LOCAL.PIN); // PIN en texto plano de versiones anteriores
}

export function obtenerColaOffline() {
  try {
    const raw = localStorage.getItem(KEYS_LOCAL.QUEUE);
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
  localStorage.setItem(KEYS_LOCAL.QUEUE, JSON.stringify(cola));
}

export const encolarOperacionOffline = encolarOperacion;

export function guardarColaOffline(cola) {
  localStorage.setItem(KEYS_LOCAL.QUEUE, JSON.stringify(cola));
}

export function limpiarColaOffline() {
  localStorage.removeItem(KEYS_LOCAL.QUEUE);
}

// ---------- Versiones de notas (detección de conflictos entre dispositivos) ----------
export function obtenerVersiones() {
  try {
    return JSON.parse(localStorage.getItem(KEYS_LOCAL.VERSIONES) || '{}') || {};
  } catch {
    return {};
  }
}

export function guardarVersiones(mapa) {
  localStorage.setItem(KEYS_LOCAL.VERSIONES, JSON.stringify(mapa));
}

export function obtenerConflictos() {
  try {
    return JSON.parse(localStorage.getItem(KEYS_LOCAL.CONFLICTOS) || '[]') || [];
  } catch {
    return [];
  }
}

export function guardarConflictos(lista) {
  localStorage.setItem(KEYS_LOCAL.CONFLICTOS, JSON.stringify(lista));
}
