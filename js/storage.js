import { STORAGE_KEYS } from './config.js';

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
    const raw = localStorage.getItem(STORAGE_KEYS.DB);
    if (!raw) return structuredClone(DB_VACIA);
    return { ...structuredClone(DB_VACIA), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DB_VACIA);
  }
}

export function guardarDBLocal(db) {
  localStorage.setItem(STORAGE_KEYS.DB, JSON.stringify(db));
}

export function obtenerPinGuardado() {
  return localStorage.getItem(STORAGE_KEYS.PIN) || '';
}

export function guardarPin(pin) {
  localStorage.setItem(STORAGE_KEYS.PIN, pin);
}

export function cerrarSesionDocente() {
  localStorage.removeItem(STORAGE_KEYS.PIN);
}

export function obtenerColaOffline() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.QUEUE);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function encolarOperacionOffline(operacion) {
  const cola = obtenerColaOffline();
  cola.push({
    idOp: Date.now() + Math.random().toString(36).slice(2, 6),
    timestamp: new Date().toISOString(),
    ...operacion
  });
  localStorage.setItem(STORAGE_KEYS.QUEUE, JSON.stringify(cola));
}

export function guardarColaOffline(cola) {
  localStorage.setItem(STORAGE_KEYS.QUEUE, JSON.stringify(cola));
}
