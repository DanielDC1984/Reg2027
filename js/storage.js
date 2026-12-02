import { CONFIG } from './config.js';

const DB_VACIA = {
  colegios: [],
  periodos: [],
  dimensiones: [],
  cursos: [],
  estudiantes: [],
  actividades: [],
  calificaciones: [],
  asistencia: [],
  comportamiento: []
};

export function obtenerDBLocal() {
  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_DB_KEY);
    return raw ? { ...DB_VACIA, ...JSON.parse(raw) } : { ...DB_VACIA };
  } catch {
    return { ...DB_VACIA };
  }
}

export function guardarDBLocal(datos) {
  localStorage.setItem(CONFIG.STORAGE_DB_KEY, JSON.stringify({ ...DB_VACIA, ...datos }));
}

export function obtenerColaOffline() {
  try {
    return JSON.parse(localStorage.getItem(CONFIG.STORAGE_COLA_KEY)) || [];
  } catch {
    return [];
  }
}

export function encolarOperacion(operacion) {
  const cola = obtenerColaOffline();
  cola.push({ ...operacion, timestamp: Date.now() });
  localStorage.setItem(CONFIG.STORAGE_COLA_KEY, JSON.stringify(cola));
}

export function limpiarColaOffline() {
  localStorage.setItem(CONFIG.STORAGE_COLA_KEY, JSON.stringify([]));
}

export function obtenerPinGuardado() {
  return sessionStorage.getItem(CONFIG.STORAGE_AUTH_KEY) || '';
}

export function guardarPin(pin) {
  sessionStorage.setItem(CONFIG.STORAGE_AUTH_KEY, pin);
}

export function cerrarSesionDocente() {
  sessionStorage.removeItem(CONFIG.STORAGE_AUTH_KEY);
}
