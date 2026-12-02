export const CONFIG = {
  // Pega aquí tu URL terminada en /exec de Google Apps Script
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbyakPf2g7N48xzeQjxda4kI_O7iJ_fofrk6H_ziSB1jgSk17B6No8VjtnWsLWDJrzfr/exec',
  STORAGE_DB_KEY: 'reg_pedagogico_db_v1',
  STORAGE_COLA_KEY: 'reg_pedagogico_cola_v1',
  STORAGE_AUTH_KEY: 'reg_pedagogico_pin_v1'
};

export const DIAS_SEMANA = [
  { id: 'LUN', label: 'Lun' },
  { id: 'MAR', label: 'Mar' },
  { id: 'MIE', label: 'Mié' },
  { id: 'JUE', label: 'Jue' },
  { id: 'VIE', label: 'Vie' },
  { id: 'SAB', label: 'Sáb' }
];

export function generarId(prefijo = 'ID') {
  return `${prefijo}_${Date.now()}_${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
}

export function redondearEntero(valor) {
  const num = Number(valor);
  return isNaN(num) ? 0 : Math.round(num);
}
