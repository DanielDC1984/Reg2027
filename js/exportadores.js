import { calcularRendimientoPeriodo } from './calculos.js';

function obtenerNombreDocente() {
  return localStorage.getItem('reg_pedagogico_nombre_docente') || 'DANIEL MAURICIO DELGADO CAMARGO';
}

function obtenerColorSemaforoRGB(nota, maxPuntaje) {
  if (nota === '' || nota === null || nota === undefined || isNaN(Number(nota))) {
    return { bg: [255, 255, 255], text: [148, 163, 184] };
  }
  const pct = maxPuntaje > 0 ? (Number(nota) / maxPuntaje) * 100 : 0;
  if (pct >= 70) return { bg: [220, 252, 231], text: [21, 128, 61] };
  if (pct >= 51) return { bg: [254, 243, 199], text: [180, 83, 9] };
  return { bg: [254, 226, 226], text: [185, 28, 28] };
}

function obtenerPaletaDimension(nombreDim = '', esExtra = false, indice = 0) {
  const nom = nombreDim.toUpperCase();
  if (esExtra || nom.includes('EXTRA')) {
    return {
      headerBg: [254, 243, 199],
      headerText: [146, 64, 14],
      subBg: [255, 251, 235],
      subText: [120, 53, 15]
    };
  }
  if (nom.includes('SER')) {
    return {
      headerBg: [253, 230, 138],
      headerText: [146, 64, 14],
      subBg: [254, 243, 199],
      subText: [120, 53, 15]
    };
  }
  if (nom.includes('SABER')) {
    return {
      headerBg: [187, 247, 208],
      headerText: [22, 101, 52],
      subBg: [220, 252, 231],
      subText: [20, 83, 45]
    };
  }
  if (nom.includes('HACER')) {
    return {
      headerBg: [191, 219, 254],
      headerText: [30, 64, 175],
      subBg: [219, 234, 254],
      subText: [30, 58, 138]
    };
  }
  const alternas = [
    { headerBg: [226, 232, 240], headerText: [30, 41, 59], subBg: [241, 245, 249], subText: [51, 65, 85] },
    { headerBg: [233, 213, 255], headerText: [107, 33, 168], subBg: [243, 232, 255], subText: [88, 28, 135] }
  ];
  return alternas[indice % alternas.length];
}

function construirEstructuraCentral(db, idCol, idCur, idPer) {
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idCol);
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const periodo = db.periodos.find(p => p.ID_PERIODO === idPer);
  const calculo = calcularRendimientoPeriodo(db, idCol, idCur, idPer);

  const grupos = [];
  calculo.dimensiones.forEach((dim, idx) => {
    const acts = calculo.actividadesPeriodo.filter(a => a.ID_DIM === dim.ID_DIM);
    const escala = dim.MODO_EVALUACION === 'PONDERADO_100' ? 100 : Number(dim.PUNTAJE_MAX);
    const paleta = obtenerPaletaDimension(dim.NOMBRE, dim.ES_EXTRACURRICULAR === 'SI', idx);

    grupos.push({
      tipo: 'DIMENSION',
      dim,
      nombre: dim.NOMBRE.toUpperCase(),
      puntajeMax: Number(dim.PUNTAJE_MAX),
      escala,
      acts,
      paleta,
      tieneSubtotal: acts.length > 1 || dim.MODO_EVALUACION === 'PONDERADO_100'
    });
  });

  const actsExtraCurso = calculo.actividadesPeriodo.filter(a => a.ID_DIM === 'EXTRA_CURSO');
  if (actsExtraCurso.length > 0) {
    grupos.push({
      tipo: 'EXTRA_CURSO',
      dim: { ID_DIM: 'EXTRA_CURSO', NOMBRE: 'EXTRACURRICULAR', PUNTAJE_MAX: 10 },
      nombre: 'EXTRACURRICULAR',
      puntajeMax: 10,
      escala: 100,
      acts: actsExtraCurso,
      paleta: obtenerPaletaDimension('EXTRA', true, 0),
      tieneSubtotal: true
    });
  }

  return { colegio, curso, periodo, calculo, grupos };
}

// ============================================================================
// 1. EXPORTAR PDF — REGISTRO CENTRAL DE CALIFICACIONES
// ============================================================================
export function exportarSabanaPDF(db, idCol, idCur, idPer) {
  if (!window.jspdf) return alert('Librería jsPDF no disponible.');
  const { colegio, curso, periodo, calculo, grupos } = construirEstructuraCentral(db, idCol, idCur, idPer);
  if (!colegio || !curso || !periodo) return alert('Seleccione Colegio, Curso y Periodo.');

  const docente = obtenerNombreDocente();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 8;

  // --- ENCABEZADO SUPERIOR ESTILO BANNER ---
  doc.setFillColor(219, 234, 254);
  doc.setDrawColor(147, 197, 253);
  doc.roundedRect(marginX, 7, pageWidth - marginX * 2, 22, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('REGISTRO CENTRAL DE CALIFICACIONES', pageWidth / 2, 13.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Reporte Oficial Detallado por Estudiante y Dimensión', pageWidth / 2, 18, { align: 'center' });

  const capsulas = [
    { k: 'Docente:', v: docente },
    { k: 'Curso:', v: curso.CURSO },
    { k: 'Materia:', v: curso.AREA },
    { k: 'Periodo:', v: periodo.NOMBRE },
    { k: 'Gestión:', v: String(colegio.GESTION) }
  ];

  doc.setFontSize(7.2);
  const anchosCaps = capsulas.map(c => doc.getTextWidth(`${c.k} ${c.v}`) + 6);
  const gapCaps = 2.5;
  const totalAnchoCaps = anchosCaps.reduce((a, b) => a + b, 0) + gapCaps * (capsulas.length - 1);
  let cursorX = (pageWidth - totalAnchoCaps) / 2;
  const capY = 20.5;

  capsulas.forEach((cap, idx) => {
    const w = anchosCaps[idx];
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(191, 219, 254);
    doc.roundedRect(cursorX, capY, w, 5.5, 2.2, 2.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    const wKey = doc.getTextWidth(cap.k + ' ');
    doc.text(cap.k, cursorX + 3, capY + 3.8);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(cap.v, cursorX + 3 + wKey, capY + 3.8);

    cursorX += w + gapCaps;
  });

  // --- LEYENDA DE RANGOS Y REFERENCIAS ---
  const leyY = 31.5;
  const badges = [
    { rango: '70-100%', desc: 'Logrado', bg: [220, 252, 231], txt: [21, 128, 61] },
    { rango: '51-69%', desc: 'En proceso', bg: [254, 243, 199], txt: [180, 83, 9] },
    { rango: '0-50%', desc: 'Requiere apoyo', bg: [254, 226, 226], txt: [185, 28, 28] }
  ];

  doc.setFontSize(6.8);
  let lx = marginX + 18;
  badges.forEach(b => {
    const wBadge = doc.getTextWidth(b.rango) + 4;
    doc.setFillColor(...b.bg);
    doc.roundedRect(lx, leyY, wBadge, 4.2, 1.2, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...b.txt);
    doc.text(b.rango, lx + 2, leyY + 3);
    lx += wBadge + 1.5;

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(b.desc, lx, leyY + 3);
    lx += doc.getTextWidth(b.desc) + 5;
  });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('•  (R) Retirado   •  — Sin calificación / No aplica', lx, leyY + 3);

  // --- CABECERA DE 3 NIVELES ---
  const filaHead1 = [
    { content: 'N°', rowSpan: 3, styles: { halign: 'center', valign: 'middle', fillColor: [241, 245, 249], textColor: [30, 41, 59] } },
    { content: 'NOMBRE COMPLETO', rowSpan: 3, styles: { halign: 'center', valign: 'middle', fillColor: [241, 245, 249], textColor: [30, 41, 59] } }
  ];
  const filaHead2 = [];
  const filaHead3 = [];
  const metaCols = [];

  grupos.forEach(g => {
    if (g.acts.length === 0) {
      filaHead1.push({ content: '', colSpan: 1, styles: { fillColor: [248, 250, 252] } });
      filaHead2.push({ content: '', rowSpan: 2, styles: { fillColor: [248, 250, 252], minCellHeight: 28 } });
      metaCols.push({
        tipo: 'SUBTOTAL',
        verticalText: `${g.nombre} (${g.puntajeMax})`,
        textColor: [30, 41, 59],
        maxPuntaje: g.puntajeMax
      });
      return;
    }

    if (g.tieneSubtotal) {
      filaHead1.push({
        content: g.nombre,
        colSpan: g.acts.length,
        styles: {
          halign: 'center',
          valign: 'middle',
          fillColor: g.paleta.headerBg,
          textColor: g.paleta.headerText,
          fontStyle: 'bold'
        }
      });
      filaHead1.push({
        content: '',
        rowSpan: 3,
        styles: { fillColor: [248, 250, 252], minCellHeight: 33 }
      });

      g.acts.forEach(act => {
        filaHead2.push({
          content: '',
          styles: { fillColor: g.paleta.subBg, minCellHeight: 25 }
        });
        filaHead3.push({
          content: `/${g.escala}`,
          styles: {
            halign: 'center',
            valign: 'middle',
            fillColor: g.paleta.subBg,
            textColor: g.paleta.headerText,
            fontStyle: 'bold',
            fontSize: 6.2
          }
        });
        metaCols.push({
          tipo: 'ACTIVIDAD',
          verticalText: act.TITULO.toUpperCase(),
          textColor: g.paleta.subText,
          maxPuntaje: g.escala
        });
      });

      metaCols.push({
        tipo: 'SUBTOTAL',
        verticalText: `TOT ${g.nombre} (${g.puntajeMax})`,
        textColor: [30, 41, 59],
        maxPuntaje: g.puntajeMax
      });
    } else {
      const actUnica = g.acts[0];
      filaHead1.push({
        content: '',
        rowSpan: 3,
        styles: { fillColor: [248, 250, 252], minCellHeight: 33 }
      });
      metaCols.push({
        tipo: 'UNICA',
        verticalText: `${g.nombre} (${g.puntajeMax})`,
        subTitle: actUnica.TITULO,
        textColor: [30, 41, 59],
        maxPuntaje: g.escala
      });
    }
  });

  filaHead1.push({
    content: 'TOTAL\n100',
    rowSpan: 3,
    styles: {
      halign: 'center',
      valign: 'middle',
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold'
    }
  });
  metaCols.push({ tipo: 'TOTAL_FINAL', maxPuntaje: 100 });

  const bodyRows = calculo.resultadosEstudiantes.map((res, idx) => {
    const est = res.estudiante;
    const fila = [
      { content: String(idx + 1), styles: { halign: 'center', fontStyle: 'bold', textColor: [51, 65, 85] } },
      { content: est.APELLIDOS_NOMBRES, styles: { halign: 'left', textColor: [15, 23, 42] } }
    ];

    grupos.forEach(g => {
      if (g.acts.length === 0) {
        const subVal = g.tipo === 'EXTRA_CURSO' ? res.sumaExtracurricular : (res.detalleDimensiones[g.dim.ID_DIM] ?? 0);
        fila.push({
          content: String(subVal),
          styles: { halign: 'center', fontStyle: 'bold', textColor: [30, 41, 59] }
        });
        return;
      }

      if (g.tieneSubtotal) {
        g.acts.forEach(act => {
          const val = calculo.mapaNotas.get(`${est.ID_EST}__${act.ID_ACT}`);
          fila.push({
            content: val !== undefined ? String(val) : '—',
            styles: {
              halign: 'center',
              textColor: val !== undefined ? [30, 41, 59] : [148, 163, 184]
            }
          });
        });

        const subVal = g.tipo === 'EXTRA_CURSO' ? res.sumaExtracurricular : (res.detalleDimensiones[g.dim.ID_DIM] ?? 0);
        const sem = obtenerColorSemaforoRGB(subVal, g.puntajeMax);
        fila.push({
          content: String(subVal),
          styles: {
            halign: 'center',
            fontStyle: 'bold',
            textColor: sem.text,
            fillColor: [248, 250, 252]
          }
        });
      } else {
        const actUnica = g.acts[0];
        const val = calculo.mapaNotas.get(`${est.ID_EST}__${actUnica.ID_ACT}`);
        fila.push({
          content: val !== undefined ? String(val) : '—',
          styles: {
            halign: 'center',
            fontStyle: 'bold',
            textColor: val !== undefined ? [30, 41, 59] : [148, 163, 184]
          }
        });
      }
    });

    const semTotal = obtenerColorSemaforoRGB(res.notaFinalPeriodo, 100);
    fila.push({
      content: String(res.notaFinalPeriodo),
      styles: {
        halign: 'center',
        fontStyle: 'bold',
        fillColor: [241, 245, 249],
        textColor: semTotal.text
      }
    });

    return fila;
  });

  doc.autoTable({
    startY: 37.5,
    margin: { left: marginX, right: marginX, bottom: 10 },
    head: [filaHead1, filaHead2, filaHead3],
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize: 7,
      cellPadding: 1.1,
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      valign: 'middle'
    },
    columnStyles: {
      0: { cellWidth: 7 },
      1: { cellWidth: 54 }
    },
    didDrawCell: (data) => {
      if (data.section !== 'head') return;
      const colIndex = data.column.index;
      if (colIndex < 2) return;

      const meta = metaCols[colIndex - 2];
      if (!meta || !meta.verticalText) return;

      const esActividad = meta.tipo === 'ACTIVIDAD' && data.row.index === 1;
      const esColumnaCompleta = (meta.tipo === 'SUBTOTAL' || meta.tipo === 'UNICA') && data.row.index === 0;
      if (!esActividad && !esColumnaCompleta) return;

      const cell = data.cell;
      doc.saveGraphicsState();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(...meta.textColor);

      const maxAnchoTexto = cell.height - 2.5;
      const lineas = doc.splitTextToSize(meta.verticalText, maxAnchoTexto).slice(0, 2);
      const lineSpacing = 2.6;
      const startX = cell.x + (cell.width / 2) + ((lineas.length - 1) * lineSpacing) / 2 + 0.8;
      const startY = cell.y + cell.height - 1.5;

      lineas.forEach((linea, idxLinea) => {
        doc.text(linea, startX - idxLinea * lineSpacing, startY, { angle: 90 });
      });

      doc.restoreGraphicsState();
    }
  });

  doc.save(`Registro_Central_${curso.CURSO}_${periodo.NOMBRE}.pdf`);
}

// ============================================================================
// 2. EXPORTAR EXCEL (.XLSX) — REGISTRO CENTRAL DE CALIFICACIONES
// ============================================================================
export function exportarSabanaExcel(db, idCol, idCur, idPer) {
  if (!window.XLSX) return alert('Librería SheetJS no disponible.');
  const { colegio, curso, periodo, calculo, grupos } = construirEstructuraCentral(db, idCol, idCur, idPer);
  if (!colegio || !curso || !periodo) return alert('Seleccione Colegio, Curso y Periodo.');

  const docente = obtenerNombreDocente();
  const wb = XLSX.utils.book_new();
  const wsData = [];
  const merges = [];

  wsData.push(['REGISTRO CENTRAL DE CALIFICACIONES']);
  wsData.push(['Reporte Oficial Detallado por Estudiante y Dimensión']);
  wsData.push([
    `Docente: ${docente}`,
    '',
    `Curso: ${curso.CURSO}`,
    `Materia: ${curso.AREA}`,
    `Periodo: ${periodo.NOMBRE}`,
    `Gestión: ${colegio.GESTION}`
  ]);
  wsData.push([
    'Referencias:',
    '70-100% Logrado | 51-69% En proceso | 0-50% Requiere apoyo | — Sin calificación'
  ]);
  wsData.push([]);

  const rowDim = ['N°', 'NOMBRE COMPLETO'];
  const rowAct = ['', ''];
  const rowEsc = ['', ''];

  let colCursor = 2;
  merges.push({ s: { r: 5, c: 0 }, e: { r: 7, c: 0 } });
  merges.push({ s: { r: 5, c: 1 }, e: { r: 7, c: 1 } });

  grupos.forEach(g => {
    if (g.acts.length === 0) {
      rowDim.push(`${g.nombre} (${g.puntajeMax})`);
      rowAct.push('');
      rowEsc.push(`/${g.puntajeMax}`);
      colCursor += 1;
      return;
    }

    if (g.tieneSubtotal) {
      const startC = colCursor;
      g.acts.forEach((act, idxA) => {
        rowDim.push(idxA === 0 ? g.nombre : '');
        rowAct.push(act.TITULO.toUpperCase());
        rowEsc.push(`/${g.escala}`);
        colCursor++;
      });
      if (g.acts.length > 1) {
        merges.push({ s: { r: 5, c: startC }, e: { r: 5, c: colCursor - 1 } });
      }

      rowDim.push(`TOT ${g.nombre} (${g.puntajeMax})`);
      rowAct.push('');
      rowEsc.push(`/${g.puntajeMax}`);
      merges.push({ s: { r: 5, c: colCursor }, e: { r: 6, c: colCursor } });
      colCursor++;
    } else {
      rowDim.push(`${g.nombre} (${g.puntajeMax})`);
      rowAct.push(g.acts[0].TITULO.toUpperCase());
      rowEsc.push(`/${g.escala}`);
      colCursor++;
    }
  });

  rowDim.push('TOTAL 100');
  rowAct.push('');
  rowEsc.push('/100');
  merges.push({ s: { r: 5, c: colCursor }, e: { r: 7, c: colCursor } });

  const totalColumnas = colCursor + 1;
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: totalColumnas - 1 } });
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: totalColumnas - 1 } });

  wsData.push(rowDim, rowAct, rowEsc);

  calculo.resultadosEstudiantes.forEach((res, idx) => {
    const est = res.estudiante;
    const fila = [idx + 1, est.APELLIDOS_NOMBRES];

    grupos.forEach(g => {
      if (g.acts.length === 0) {
        fila.push(g.tipo === 'EXTRA_CURSO' ? res.sumaExtracurricular : (res.detalleDimensiones[g.dim.ID_DIM] ?? 0));
        return;
      }

      if (g.tieneSubtotal) {
        g.acts.forEach(act => {
          const val = calculo.mapaNotas.get(`${est.ID_EST}__${act.ID_ACT}`);
          fila.push(val !== undefined ? Number(val) : '—');
        });
        fila.push(g.tipo === 'EXTRA_CURSO' ? res.sumaExtracurricular : (res.detalleDimensiones[g.dim.ID_DIM] ?? 0));
      } else {
        const val = calculo.mapaNotas.get(`${est.ID_EST}__${g.acts[0].ID_ACT}`);
        fila.push(val !== undefined ? Number(val) : '—');
      }
    });

    fila.push(res.notaFinalPeriodo);
    wsData.push(fila);
  });

  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!merges'] = merges;

  const colsWidth = [{ wch: 5 }, { wch: 38 }];
  for (let c = 2; c < totalColumnas; c++) {
    colsWidth.push({ wch: 11 });
  }
  ws['!cols'] = colsWidth;

  XLSX.utils.book_append_sheet(wb, ws, 'Registro Central');
  XLSX.writeFile(wb, `Registro_Central_${curso.CURSO}_${periodo.NOMBRE}.xlsx`);
}

// ============================================================================
// 3. EXPORTACIONES DE ASISTENCIA Y FICHA INDIVIDUAL
// ============================================================================
export function exportarAsistenciaExcel(db, idCol, idCur, fechaDesde, fechaHasta) {
  if (!window.XLSX) return alert('Librería SheetJS no disponible.');
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  if (!curso) return;

  const docente = obtenerNombreDocente();
  const ests = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => a.APELLIDOS_NOMBRES.localeCompare(b.APELLIDOS_NOMBRES));

  const asisCurso = db.asistencia.filter(a =>
    a.ID_CURSO === idCur && a.FECHA >= fechaDesde && a.FECHA <= fechaHasta && a.ESTADO
  );
  const fechasUnicas = [...new Set(asisCurso.map(a => a.FECHA))].sort();

  const header = ['N°', 'APELLIDOS Y NOMBRES', ...fechasUnicas, 'P', 'F', 'R', 'L', '% ASIST.'];
  const rows = ests.map((est, idx) => {
    let p = 0, f = 0, r = 0, l = 0;
    const celdasFecha = fechasUnicas.map(fec => {
      const reg = asisCurso.find(a => a.ID_EST === est.ID_EST && a.FECHA === fec);
      const st = reg ? reg.ESTADO : '';
      if (st === 'P') p++;
      else if (st === 'F') f++;
      else if (st === 'R') r++;
      else if (st === 'L') l++;
      return st;
    });
    const total = p + f + r + l;
    const pct = total > 0 ? Math.round(((p + r + l) / total) * 100) : 100;
    return [idx + 1, est.APELLIDOS_NOMBRES, ...celdasFecha, p, f, r, l, `${pct}%`];
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    [`CONTROL DE ASISTENCIA — ${curso.CURSO} (${curso.AREA})`],
    [`Docente: ${docente} | Periodo: ${fechaDesde} al ${fechaHasta}`],
    [],
    header,
    ...rows
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Asistencia');
  XLSX.writeFile(wb, `Asistencia_${curso.CURSO}_${fechaDesde}_al_${fechaHasta}.xlsx`);
}

export function exportarAsistenciaPDF(db, idCol, idCur, fechaDesde, fechaHasta) {
  if (!window.jspdf) return alert('Librería jsPDF no disponible.');
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  if (!curso) return;

  const docente = obtenerNombreDocente();
  const ests = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => a.APELLIDOS_NOMBRES.localeCompare(b.APELLIDOS_NOMBRES));

  const asisCurso = db.asistencia.filter(a =>
    a.ID_CURSO === idCur && a.FECHA >= fechaDesde && a.FECHA <= fechaHasta && a.ESTADO
  );

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`CONSOLIDADO DE ASISTENCIA — ${curso.CURSO} (${curso.AREA})`, 14, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Docente: ${docente}   |   Rango: ${fechaDesde} al ${fechaHasta}`, 14, 21);

  const body = ests.map((est, idx) => {
    const regs = asisCurso.filter(a => a.ID_EST === est.ID_EST);
    const p = regs.filter(x => x.ESTADO === 'P').length;
    const f = regs.filter(x => x.ESTADO === 'F').length;
    const r = regs.filter(x => x.ESTADO === 'R').length;
    const l = regs.filter(x => x.ESTADO === 'L').length;
    const tot = p + f + r + l;
    const pct = tot > 0 ? Math.round(((p + r + l) / tot) * 100) : 100;
    return [idx + 1, est.APELLIDOS_NOMBRES, p, f, r, l, `${pct}%`];
  });

  doc.autoTable({
    startY: 26,
    head: [['N°', 'Estudiante', 'Presente', 'Falta', 'Retraso', 'Licencia', '% Asist.']],
    body,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [30, 27, 75] }
  });

  doc.save(`Asistencia_${curso.CURSO}_${fechaDesde}_al_${fechaHasta}.pdf`);
}

export function exportarFichaEstudiantePDF(db, idCol, idCur, idEst) {
  if (!window.jspdf) return alert('Librería jsPDF no disponible.');
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idCol);
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const est = db.estudiantes.find(e => e.ID_EST === idEst);
  if (!colegio || !curso || !est) return;

  const docente = obtenerNombreDocente();
  const periodos = db.periodos.filter(p => p.ID_COLEGIO === idCol);
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('FICHA DE RENDIMIENTO ACADÉMICO INDIVIDUAL', 14, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Unidad Educativa: ${colegio.NOMBRE} (${colegio.GESTION})`, 14, 23);
  doc.text(`Docente: ${docente}`, 14, 28);
  doc.text(`Curso: ${curso.CURSO} — ${curso.AREA}`, 14, 33);
  doc.text(`Estudiante: ${est.APELLIDOS_NOMBRES}   |   CI: ${est.CI || 'S/N'}`, 14, 38);

  const filasBoletin = periodos.map(per => {
    const calc = calcularRendimientoPeriodo(db, idCol, idCur, per.ID_PERIODO);
    const resEst = calc.resultadosEstudiantes.find(r => r.estudiante.ID_EST === idEst);
    const dimsTxt = calc.dimensiones
      .map(d => `${d.NOMBRE}: ${resEst?.detalleDimensiones[d.ID_DIM] ?? 0}/${d.PUNTAJE_MAX}`)
      .join('  |  ');
    return [per.NOMBRE, dimsTxt, resEst ? `${resEst.notaFinalPeriodo} pts` : '0 pts'];
  });

  doc.autoTable({
    startY: 44,
    head: [['Periodo', 'Detalle por Dimensiones', 'Nota Final']],
    body: filasBoletin,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2 },
    headStyles: { fillColor: [30, 27, 75] }
  });

  doc.save(`Ficha_${est.APELLIDOS_NOMBRES.replace(/\s+/g, '_')}.pdf`);
}
