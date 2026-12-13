const KEYS_LOCAL = {
  DB: 'reg_pedagogico_db_v1',
  PIN: 'reg_pedagogico_pin_v1',
  QUEUE: 'reg_pedagogico_cola_v1'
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
  auxNotas: []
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

export function obtenerPinGuardado() {
  const enSesion = sessionStorage.getItem(KEYS_LOCAL.PIN);
  if (enSesion) return enSesion;
  // El PIN ya no vive entre sesiones. Si quedó uno viejo en localStorage, se usa solo en esta pestaña y se borra.
  const viejo = localStorage.getItem(KEYS_LOCAL.PIN);
  if (!viejo) return '';
  sessionStorage.setItem(KEYS_LOCAL.PIN, viejo);
  localStorage.removeItem(KEYS_LOCAL.PIN);
  return viejo;
}

export function guardarPin(pin) {
  sessionStorage.setItem(KEYS_LOCAL.PIN, pin);
  localStorage.removeItem(KEYS_LOCAL.PIN);
}

export function cerrarSesionDocente() {
  sessionStorage.removeItem(KEYS_LOCAL.PIN);
  localStorage.removeItem(KEYS_LOCAL.PIN);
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
