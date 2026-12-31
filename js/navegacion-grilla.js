// Mantiene visible una celda dentro de una grilla con encabezado y columnas fijas.
// Los límites son coordenadas del viewport; los desplazamientos se aplican solo a la grilla.
export function desplazamientoCelda(area, celda, margen = 2) {
  const arriba = area.top + margen, abajo = area.bottom - margen;
  const izquierda = area.left + margen, derecha = area.right - margen;
  const dy = abajo <= arriba ? 0 : celda.top < arriba ? celda.top - arriba
    : celda.bottom > abajo ? celda.bottom - abajo : 0;
  const dx = derecha <= izquierda ? 0 : celda.left < izquierda ? celda.left - izquierda
    : celda.right > derecha ? celda.right - derecha : 0;
  return { dx, dy };
}

export function asegurarCeldaEnGrilla(input, contenedor) {
  if (!input || !contenedor) return;
  const td = input.closest('td') || input;
  const tabla = td.closest('table');
  if (!tabla) return;
  const caja = contenedor.getBoundingClientRect();
  const top = caja.top + contenedor.clientTop;
  const left = caja.left + contenedor.clientLeft;
  const area = { top, left, bottom: top + contenedor.clientHeight, right: left + contenedor.clientWidth };
  const encabezado = tabla.tHead;
  if (encabezado) {
    const h = encabezado.getBoundingClientRect();
    // El encabezado sticky ocupa espacio visible, incluso cuando scrollTop > 0.
    if (h.bottom > area.top && h.top < area.bottom) area.top = Math.max(area.top, h.bottom);
  }
  const fila = td.closest('tr');
  if (fila) {
    for (const fija of fila.querySelectorAll('td.sticky')) {
      if (fija === td) continue;
      const r = fija.getBoundingClientRect();
      if (r.right > area.left && r.left < area.right) area.left = Math.max(area.left, r.right);
    }
  }
  const { dx, dy } = desplazamientoCelda(area, td.getBoundingClientRect());
  if (dy) contenedor.scrollTop += dy;
  if (dx) contenedor.scrollLeft += dx;
}

export function enfocarCeldaEnGrilla(input, contenedor) {
  if (!input) return;
  // Impide que el navegador desplace la página completa antes de ajustar la grilla.
  input.focus({ preventScroll: true });
  asegurarCeldaEnGrilla(input, contenedor);
}
