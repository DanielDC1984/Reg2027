// Utilidades compartidas: escape HTML y fechas en hora LOCAL (no UTC).

const MAPA_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

/** Escapa texto para insertarlo de forma segura dentro de innerHTML. */
export function esc(valor) {
  return String(valor ?? '').replace(/[&<>"'`]/g, ch => MAPA_ESC[ch]);
}

/** Fecha ISO (yyyy-mm-dd) según la hora local del dispositivo. */
export function fechaIsoLocal(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

/** Hoy en formato yyyy-mm-dd (hora local de Bolivia/dispositivo). */
export function hoyLocal() {
  return fechaIsoLocal(new Date());
}

/** Año de gestión sugerido: desde octubre ya se prepara el año siguiente. */
export function anioSugerido(fecha = new Date()) {
  return fecha.getFullYear() + (fecha.getMonth() >= 9 ? 1 : 0);
}
