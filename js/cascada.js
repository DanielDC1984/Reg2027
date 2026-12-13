const sid = v => String(v === undefined || v === null ? '' : v).trim();

export function calcularCascada(db, tipo, ids) {
  const base = new Set((ids || []).map(sid).filter(Boolean));
  const cursos = new Set(), periodos = new Set(), dims = new Set(), estudiantes = new Set();
  const acts = new Set(), grupos = new Set(), subs = new Set(), areasAsesor = new Set();
  const en = (set, v) => set.has(sid(v));

  if (tipo === 'colegio') {
    db.cursos.filter(c => en(base, c.ID_COLEGIO)).forEach(c => cursos.add(sid(c.ID_CURSO)));
    db.periodos.filter(p => en(base, p.ID_COLEGIO)).forEach(p => periodos.add(sid(p.ID_PERIODO)));
    db.dimensiones.filter(d => en(base, d.ID_COLEGIO)).forEach(d => dims.add(sid(d.ID_DIM)));
  } else if (tipo === 'curso') base.forEach(i => cursos.add(i));
  else if (tipo === 'periodo') base.forEach(i => periodos.add(i));
  else if (tipo === 'dimension') base.forEach(i => dims.add(i));
  else if (tipo === 'estudiante') base.forEach(i => estudiantes.add(i));

  db.estudiantes.filter(e => en(cursos, e.ID_CURSO)).forEach(e => estudiantes.add(sid(e.ID_EST)));
  db.actividades
    .filter(a => en(cursos, a.ID_CURSO) || en(periodos, a.ID_PERIODO) || en(dims, a.ID_DIM))
    .forEach(a => acts.add(sid(a.ID_ACT)));
  (db.auxGrupos || [])
    .filter(g => en(cursos, g.ID_CURSO) || en(periodos, g.ID_PERIODO))
    .forEach(g => {
      grupos.add(sid(g.ID_GRUPO));
      try {
        JSON.parse(g.SUBCRITERIOS_JSON || '[]').forEach(sc => { if (sc && sc.id) subs.add(sid(sc.id)); });
      } catch { /* JSON dañado */ }
    });
  (db.asesorAreas || [])
    .filter(a => en(cursos, a.ID_CURSO))
    .forEach(a => areasAsesor.add(sid(a.ID_AREA_ASESOR)));

  return { base, cursos, periodos, dims, estudiantes, acts, grupos, subs, areasAsesor, en };
}

export function describirCascada(db, tipo, ids, nombre = '') {
  const c = calcularCascada(db, tipo, ids);
  const en = c.en;
  const nNotas = db.calificaciones.filter(n => en(c.estudiantes, n.ID_EST) || en(c.acts, n.ID_ACT)).length;
  const nAsis = db.asistencia.filter(a => en(c.estudiantes, a.ID_EST) || en(c.cursos, a.ID_CURSO)).length;
  const nComp = db.comportamiento.filter(x => en(c.estudiantes, x.ID_EST) || en(c.cursos, x.ID_CURSO)).length;

  const partes = [];
  if (tipo !== 'estudiante' && c.estudiantes.size) partes.push(`${c.estudiantes.size} estudiante(s)`);
  if (c.acts.size) partes.push(`${c.acts.size} actividad(es)`);
  if (nNotas) partes.push(`${nNotas} nota(s)`);
  if (nAsis) partes.push(`${nAsis} registro(s) de asistencia`);
  if (nComp) partes.push(`${nComp} registro(s) de conducta`);
  if (tipo === 'colegio' && c.cursos.size) partes.push(`${c.cursos.size} curso(s)`);

  const etiqueta = { colegio: 'esta unidad educativa', curso: 'este curso', periodo: 'este periodo', dimension: 'esta dimensión', estudiante: 'este estudiante' }[tipo] || 'este registro';
  const que = nombre ? `${etiqueta} (${nombre})` : etiqueta;
  const detalle = partes.length ? `\n\nTambién se borrará de forma PERMANENTE:\n• ${partes.join('\n• ')}` : '';
  return `¿Eliminar ${que}?${detalle}\n\nEsta acción no se puede deshacer. Se recomienda crear un respaldo antes.`;
}

export function aplicarCascadaLocal(db, tipo, ids) {
  const c = calcularCascada(db, tipo, ids);
  const en = c.en;
  db.calificaciones = db.calificaciones.filter(n => !(en(c.estudiantes, n.ID_EST) || en(c.acts, n.ID_ACT)));
  db.auxNotas = (db.auxNotas || []).filter(n => !(en(c.estudiantes, n.ID_EST) || en(c.subs, n.ID_SUB)));
  db.asesorNotas = (db.asesorNotas || []).filter(n => !(en(c.estudiantes, n.ID_EST) || en(c.areasAsesor, n.ID_AREA_ASESOR)));
  db.asesorAreas = (db.asesorAreas || []).filter(a => !en(c.areasAsesor, a.ID_AREA_ASESOR));
  db.asistencia = db.asistencia.filter(a => !(en(c.estudiantes, a.ID_EST) || en(c.cursos, a.ID_CURSO)));
  db.comportamiento = db.comportamiento.filter(x => !(en(c.estudiantes, x.ID_EST) || en(c.cursos, x.ID_CURSO)));
  db.auxGrupos = (db.auxGrupos || []).filter(g => !en(c.grupos, g.ID_GRUPO));
  db.actividades = db.actividades.filter(a => !en(c.acts, a.ID_ACT));
  db.estudiantes = db.estudiantes.filter(e => !en(c.estudiantes, e.ID_EST));
  if (tipo === 'colegio' || tipo === 'curso') db.cursos = db.cursos.filter(x => !en(c.cursos, x.ID_CURSO));
  if (tipo === 'colegio' || tipo === 'periodo') db.periodos = db.periodos.filter(x => !en(c.periodos, x.ID_PERIODO));
  if (tipo === 'colegio' || tipo === 'dimension') db.dimensiones = db.dimensiones.filter(x => !en(c.dims, x.ID_DIM));
  if (tipo === 'colegio') db.colegios = db.colegios.filter(x => !en(c.base, x.ID_COLEGIO));
  return db;
}
