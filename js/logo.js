// Logo del colegio para los PDF: se sube desde Administración, se reduce y se guarda en este dispositivo.
import { obtenerLogo, guardarLogo, borrarLogo } from './storage.js';

const LADO_MAX_PX = 360;                       // suficiente nitidez para 6–15 mm impresos y ocupa poco
const TIPOS_ACEPTADOS = ['image/png', 'image/jpeg', 'image/webp'];

/** Alto/ancho en mm respetando la proporción y sin pasar de los límites dados. */
export function calcularDimensionesLogo(anchoPx, altoPx, altoMm, anchoMaxMm) {
  if (!anchoPx || !altoPx) return { w: 0, h: 0 };
  let h = altoMm;
  let w = (anchoPx / altoPx) * h;
  if (w > anchoMaxMm) {
    w = anchoMaxMm;
    h = (altoPx / anchoPx) * w;
  }
  return { w, h };
}

/** Reduce una imagen subida a un PNG pequeño. Devuelve { dataUrl, ancho, alto, formato }. */
export async function procesarArchivoLogo(archivo) {
  if (!archivo || !TIPOS_ACEPTADOS.includes(archivo.type)) {
    throw new Error('Use una imagen PNG, JPG o WEBP.');
  }
  if (archivo.size > 8 * 1024 * 1024) throw new Error('La imagen pesa más de 8 MB.');

  const bitmap = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO_MAX_PX / Math.max(bitmap.width, bitmap.height));
  const ancho = Math.max(1, Math.round(bitmap.width * escala));
  const alto = Math.max(1, Math.round(bitmap.height * escala));

  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  lienzo.getContext('2d').drawImage(bitmap, 0, 0, ancho, alto);
  if (bitmap.close) bitmap.close();

  return { dataUrl: lienzo.toDataURL('image/png'), ancho, alto, formato: 'PNG' };
}

export async function subirLogo(archivo) {
  const logo = await procesarArchivoLogo(archivo);
  guardarLogo(logo);
  return logo;
}

export function quitarLogo() {
  borrarLogo();
}

export { obtenerLogo };

/**
 * Dibuja el logo (si existe) en el PDF. Nunca interrumpe la exportación: si algo falla, se omite.
 * Devuelve el ancho usado en mm (0 si no hay logo).
 */
export function dibujarLogoPDF(doc, x, y, altoMm, anchoMaxMm = altoMm * 2.2) {
  try {
    const logo = obtenerLogo();
    if (!logo || !logo.dataUrl) return 0;
    const { w, h } = calcularDimensionesLogo(logo.ancho, logo.alto, altoMm, anchoMaxMm);
    if (!w || !h) return 0;
    doc.addImage(logo.dataUrl, logo.formato || 'PNG', x, y, w, h, undefined, 'FAST');
    return w;
  } catch {
    return 0;
  }
}
