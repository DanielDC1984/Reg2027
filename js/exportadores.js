import { calcularRendimientoPeriodo } from './calculos.js';

// ============================================================================
// MÓDULO 1: SOLO CALIFICACIONES DEL PERIODO (SIN ASISTENCIA NI RESUMEN)
// ============================================================================
function construirMatrizCalificaciones(db, idColegio, idCurso, idPeriodo) {
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idColegio);
  const curso = db.cursos.find(c => c.ID_CURSO === idCurso);
  const periodo = db.periodos.find(p => p.ID_PERIODO === idPeriodo);
  const calc = calcularRendimientoPeriodo(db, idColegio, idCurso, idPeriodo);

  const encabezados = ['N°', 'APELLIDOS Y NOMBRES'];
  calc.dimensiones.forEach(dim => {
    const acts = calc.actividadesPeriodo.filter(a => a.ID_DIM === dim.ID_DIM);
    acts.forEach(a => encabezados.push(`${dim.NOMBRE}: ${a.TITULO}`));
    encabezados.push(`SUBTOTAL ${dim.NOMBRE.toUpperCase()} (${dim.PUNTAJE_MAX})`);
  });

  const actsExtra = calc.actividadesPeriodo.filter(a => a.ID_DIM === 'EXTRA_CURSO');
  if (actsExtra.length) {
    actsExtra.forEach(a => encabezados.push(`EXTRA: ${a.TITULO}`));
    encabezados.push('TOTAL EXTRA');
  }
  encabezados.push('NOTA PERIODO');

  const filas = calc.resultadosEstudiantes.map((res, idx) => {
    const fila = [idx + 1, res.estudiante.APELLIDOS_NOMBRES];
    calc.dimensiones.forEach(dim => {
      const acts = calc.actividadesPeriodo.filter(a => a.ID_DIM === dim.ID_DIM);
      acts.forEach(a => {
        const val = calc.mapaNotas.get(`${res.estudiante.ID_EST}__${a.ID_ACT}`);
        fila.push(val !== undefined ? val : '');
      });
      fila.push(res.detalleDimensiones[dim.ID_DIM] ?? 0);
    });

    if (actsExtra.length) {
      actsExtra.forEach(a => {
        const val = calc.mapaNotas.get(`${res.estudiante.ID_EST}__${a.ID_ACT}`);
        fila.push(val !== undefined ? val : '');
      });
      fila.push(res.sumaExtracurricular);
    }
    fila.push(res.notaFinalPeriodo);
    return fila;
  });

  return { colegio, curso, periodo, encabezados, filas };
}

export function exportarSabanaExcel(db, idColegio, idCurso, idPeriodo) {
  const { colegio, curso, periodo, encabezados, filas } = construirMatrizCalificaciones(
    db, idColegio, idCurso, idPeriodo
  );
  if (!filas.length) return alert('No hay datos para exportar.');

  const wb = window.XLSX.utils.book_new();
  const wsData = [
    [`UNIDAD EDUCATIVA: ${colegio?.NOMBRE || ''} (${colegio?.GESTION || ''})`],
    [`CURSO: ${curso?.CURSO || ''} — ÁREA: ${curso?.AREA || ''} — PERIODO: ${periodo?.NOMBRE || ''}`],
    [],
    encabezados,
    ...filas
  ];
  const ws = window.XLSX.utils.aoa_to_sheet(wsData);
  window.XLSX.utils.book_append_sheet(wb, ws, 'Calificaciones');
  window.XLSX.writeFile(wb, `Calificaciones_${curso?.CURSO || 'Curso'}_${periodo?.NOMBRE || 'Periodo'}.xlsx`);
}

export function exportarSabanaPDF(db, idColegio, idCurso, idPeriodo) {
  const { colegio, curso, periodo, encabezados, filas } = construirMatrizCalificaciones(
    db, idColegio, idCurso, idPeriodo
  );
  if (!filas.length) return alert('No hay datos para exportar.');

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(`REGISTRO DE CALIFICACIONES — ${colegio?.NOMBRE || ''} (${colegio?.GESTION || ''})`, 14, 14);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Curso: ${curso?.CURSO || ''}  |  Área: ${curso?.AREA || ''}  |  Periodo: ${periodo?.NOMBRE || ''}`, 14, 20);

  doc.autoTable({
    startY: 24,
    head: [encabezados],
    body: filas,
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 1.5, textColor: [20, 20, 20], lineColor: [180, 180, 180] },
    headStyles: { fillColor: [30, 27, 75], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: 10, right: 10 }
  });

  doc.save(`Calificaciones_${curso?.CURSO || 'Curso'}_${periodo?.NOMBRE || 'Periodo'}.pdf`);
}

// ============================================================================
// MÓDULO 2: SOLO DÍAS CON ASISTENCIA REGISTRADA DENTRO DEL RANGO DE FECHAS
// ============================================================================
function construirMatrizAsistencia(db, idColegio, idCurso, fechaDesde, fechaHasta) {
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idColegio);
  const curso = db.cursos.find(c => c.ID_CURSO === idCurso);
  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCurso && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  const registros = db.asistencia.filter(
    a => a.ID_CURSO === idCurso && a.FECHA >= fechaDesde && a.FECHA <= fechaHasta && a.ESTADO
  );
  const fechasRegistradas = [...new Set(registros.map(r => r.FECHA))].sort();

  const encabezados = [
    'N°',
    'APELLIDOS Y NOMBRES',
    ...fechasRegistradas.map(f => `${f.slice(8, 10)}/${f.slice(5, 7)}`),
    'P', 'F', 'R', 'L', '% ASIS.'
  ];

  const filas = estudiantes.map((est, idx) => {
    let p = 0, f = 0, r = 0, l = 0;
    const celdasDias = fechasRegistradas.map(fec => {
      const reg = registros.find(x => x.ID_EST === est.ID_EST && x.FECHA === fec);
      const val = reg ? reg.ESTADO : '-';
      if (val === 'P') p++;
      else if (val === 'F') f++;
      else if (val === 'R') r++;
      else if (val === 'L') l++;
      return val;
    });

    const pct = fechasRegistradas.length > 0
      ? `${Math.round(((p + r + l) / fechasRegistradas.length) * 100)}%`
      : '100%';

    return [idx + 1, est.APELLIDOS_NOMBRES, ...celdasDias, p, f, r, l, pct];
  });

  return { colegio, curso, fechasRegistradas, encabezados, filas };
}

export function exportarAsistenciaExcel(db, idColegio, idCurso, fechaDesde, fechaHasta) {
  const { colegio, curso, fechasRegistradas, encabezados, filas } = construirMatrizAsistencia(
    db, idColegio, idCurso, fechaDesde, fechaHasta
  );
  if (!fechasRegistradas.length) return alert('No hay días con asistencia registrada en ese rango de fechas.');

  const wb = window.XLSX.utils.book_new();
  const wsData = [
    [`CONTROL DE ASISTENCIA — ${colegio?.NOMBRE || ''} (${colegio?.GESTION || ''})`],
    [`CURSO: ${curso?.CURSO || ''} — ÁREA: ${curso?.AREA || ''} — DEL ${fechaDesde} AL ${fechaHasta}`],
    [],
    encabezados,
    ...filas
  ];
  const ws = window.XLSX.utils.aoa_to_sheet(wsData);
  window.XLSX.utils.book_append_sheet(wb, ws, 'Asistencia');
  window.XLSX.writeFile(wb, `Asistencia_${curso?.CURSO || 'Curso'}_${fechaDesde}_a_${fechaHasta}.xlsx`);
}

export function exportarAsistenciaPDF(db, idColegio, idCurso, fechaDesde, fechaHasta) {
  const { colegio, curso, fechasRegistradas, encabezados, filas } = construirMatrizAsistencia(
    db, idColegio, idCurso, fechaDesde, fechaHasta
  );
  if (!fechasRegistradas.length) return alert('No hay días con asistencia registrada en ese rango de fechas.');

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(`REPORTE DE ASISTENCIA — ${colegio?.NOMBRE || ''} (${colegio?.GESTION || ''})`, 14, 14);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Curso: ${curso?.CURSO || ''}  |  Área: ${curso?.AREA || ''}  |  Del ${fechaDesde} al ${fechaHasta}`, 14, 20);

  doc.autoTable({
    startY: 24,
    head: [encabezados],
    body: filas,
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 1.5, textColor: [20, 20, 20], lineColor: [180, 180, 180] },
    headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: 10, right: 10 }
  });

  doc.save(`Asistencia_${curso?.CURSO || 'Curso'}_${fechaDesde}_a_${fechaHasta}.pdf`);
}
