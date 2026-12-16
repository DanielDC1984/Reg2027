// Lectura y validación (en el dispositivo) de un respaldo JSON antes de restaurarlo.
// La validación definitiva la hace el servidor; esto evita enviar archivos equivocados.

export const TABLAS_RESPALDO = [
  ['colegios', 'Unidades educativas'], ['periodos', 'Periodos'], ['dimensiones', 'Dimensiones'],
  ['cursos', 'Cursos'], ['estudiantes', 'Estudiantes'], ['actividades', 'Actividades'],
  ['calificaciones', 'Notas'], ['asistencia', 'Asistencia'], ['comportamiento', 'Conducta'],
  ['auxGrupos', 'Grupos auxiliares'], ['auxNotas', 'Notas auxiliares'],
  ['asesorAreas', 'Áreas de asesoría'], ['asesorNotas', 'Notas de asesoría']
];
const OBLIGATORIAS = TABLAS_RESPALDO.slice(0, 9).map(t => t[0]);

export function analizarRespaldo(texto, dbActual) {
  let json;
  try {
    json = JSON.parse(texto);
  } catch {
    return { ok: false, error: 'El archivo no es un respaldo válido (no se pudo leer).' };
  }

  // Formato de la app: { version, generado, db: {...} }. También se acepta la base "plana".
  const db = json && typeof json === 'object' && json.db && typeof json.db === 'object' ? json.db : json;
  if (!db || typeof db !== 'object' || Array.isArray(db)) {
    return { ok: false, error: 'El archivo no tiene el formato de un respaldo del cuaderno.' };
  }
  for (const k of OBLIGATORIAS) {
    if (!Array.isArray(db[k])) {
      return { ok: false, error: `El respaldo está incompleto: falta la tabla "${k}".` };
    }
  }
  for (const [k] of TABLAS_RESPALDO) {
    if (db[k] !== undefined && !Array.isArray(db[k])) {
      return { ok: false, error: `La tabla "${k}" del respaldo es inválida.` };
    }
  }

  const normalizada = {};
  const resumen = TABLAS_RESPALDO.map(([clave, etiqueta]) => {
    normalizada[clave] = Array.isArray(db[clave]) ? db[clave] : [];
    return {
      clave,
      etiqueta,
      enRespaldo: normalizada[clave].length,
      actual: Array.isArray(dbActual?.[clave]) ? dbActual[clave].length : 0
    };
  });

  return {
    ok: true,
    db: normalizada,
    generado: json.generado || '',
    resumen,
    totalFilas: resumen.reduce((a, r) => a + r.enRespaldo, 0)
  };
}
