// Comparación conservadora: no une registros ni modifica identificadores.
export const normalizarNombreAsesor = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toUpperCase();
export const normalizarRudeAsesor = v => String(v ?? '').trim().toUpperCase();
export function cursosCoincidentesAsesor(db, idCol, nombre) {
  const clave = normalizarNombreAsesor(nombre);
  return clave ? db.cursos.filter(c => c.ID_COLEGIO === idCol && normalizarNombreAsesor(c.CURSO) === clave) : [];
}
export function coincidenciasEstudianteAsesor(db, idCur, nombre, rude) {
  const clave = normalizarNombreAsesor(nombre), codigo = normalizarRudeAsesor(rude);
  const propios = db.estudiantes.filter(e => e.ID_CURSO === idCur);
  return {
    rude: codigo ? propios.filter(e => normalizarRudeAsesor(e.RUDE) === codigo) : [],
    nombre: clave ? propios.filter(e => normalizarNombreAsesor(e.APELLIDOS_NOMBRES) === clave) : []
  };
}
