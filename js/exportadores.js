import { calcularRendimientoPeriodo } from './calculos.js';

function obtenerNombreDocente() {
  return localStorage.getItem('reg_pedagogico_nombre_docente') || 'DANIEL MAURICIO DELGADO CAMARGO';
}

function construirEstructuraCentral(db, idCol, idCur, idPer) {
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idCol);
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const periodo = db.periodos.find(p => p.ID_PERIODO === idPer);
  const calculo = calcularRendimientoPeriodo(db, idCol, idCur, idPer);

  const grupos = [];
  calculo.dimensiones.forEach(dim => {
    const acts = calculo.actividadesPeriodo.filter(a => a.ID_DIM === dim.ID_DIM);
    const escala = dim.MODO_EVALUACION === 'PONDERADO_100' ? 100 : Number(dim.PUNTAJE_MAX);

    grupos.push({
      tipo: 'DIMENSION',
      dim,
      nombre: dim.NOMBRE.toUpperCase(),
      puntajeMax: Number(dim.PUNTAJE_MAX),
      escala,
      acts,
      tieneSubtotal: acts.length > 1 || dim.MODO_EVALUACION === 'PONDERADO_100'
    });
  });

  // Cada actividad extracurricular se agrega como columna individual directa
  const actsExtraCurso = calculo.actividadesPeriodo.filter(a => a.ID_DIM === 'EXTRA_CURSO');
  actsExtraCurso.forEach(act => {
    grupos.push({
      tipo: 'EXTRA_INDIVIDUAL',
      dim: { ID_DIM: 'EXTRA_CURSO', NOMBRE: act.TITULO, PUNTAJE_MAX: 10 },
      nombre: act.TITULO.toUpperCase(),
      puntajeMax: 10,
      escala: 100,
      acts: [act],
      tieneSubtotal: false
    });
  });

  return { colegio, curso, periodo, calculo, grupos };
}

// ============================================================================
// 1. EXPORTAR PDF — REGISTRO CENTRAL VERTICAL, COMPACTO Y ANCHO COMPLETO
// ============================================================================
export function exportarSabanaPDF(db, idCol, idCur, idPer) {
  if (!window.jspdf) return alert('Librería jsPDF no disponible.');
  const { colegio, curso, periodo, calculo, grupos } = construirEstructuraCentral(db, idCol, idCur, idPer);
  if (!colegio || !curso || !periodo) return alert('Seleccione Colegio, Curso y Periodo.');

  const docente = obtenerNombreDocente();
  const { jsPDF } = window.jspdf;
  // Orientación VERTICAL (portrait) tamaño Carta
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth(); // ~215.9 mm
  const marginX = 7;
  const anchoUtilTabla = pageWidth - marginX * 2; // ~201.9 mm

  // --- ENCABEZADO SUPERIOR COMPACTO BICROMÁTICO ---
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(100, 116, 139);
  doc.roundedRect(marginX, 6, anchoUtilTabla, 15.5, 1.8, 1.8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('REGISTRO CENTRAL DE CALIFICACIONES', pageWidth / 2, 11, { align: 'center' });

  const capsulas = [
    { k: 'Docente:', v: docente },
    { k: 'Curso:', v: curso.CURSO },
    { k: 'Materia:', v: curso.AREA },
    { k: 'Periodo:', v: periodo.NOMBRE },
    { k: 'Gestión:', v: String(colegio.GESTION) }
  ];

  doc.setFontSize(6.4);
  const anchosCaps = capsulas.map(c => doc.getTextWidth(`${c.k} ${c.v}`) + 3.6);
  const gapCaps = 1.5;
  const totalAnchoCaps = anchosCaps.reduce((a, b) => a + b, 0) + gapCaps * (capsulas.length - 1);
  let cursorX = (pageWidth - totalAnchoCaps) / 2;
  const capY = 14;

  capsulas.forEach((cap, idx) => {
    const w = anchosCaps[idx];
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(148, 163, 184);
    doc.roundedRect(cursorX, capY, w, 4.8, 1.2, 1.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const wKey = doc.getTextWidth(cap.k + ' ');
    doc.text(cap.k, cursorX + 1.8, capY + 3.3);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    doc.text(cap.v, cursorX + 1.8 + wKey, capY + 3.3);

    cursorX += w + gapCaps;
  });

  // --- CALCULAR ALTURA ÓPTIMA DE CABECERA SIN RECORTAR CRITERIOS LARGOS ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.5);
  let maxLenTexto = 18;
  grupos.forEach(g => {
    g.acts.forEach(a => {
      if (a.TITULO.length > maxLenTexto) maxLenTexto = a.TITULO.length;
    });
    const etqTot = `TOTAL ${g.nombre} (${g.puntajeMax})`;
    if (etqTot.length > maxLenTexto) maxLenTexto = etqTot.length;
  });

  // Filas 1 (Dimensión) y 3 (/100) ultra-compactas; fila 2 suficiente para criterios largos
  const altoFilaDim = 5.2;
  const altoFilaEscala = 4.4;
  const altoFilaActividad = Math.min(36, Math.max(25, Math.ceil(maxLenTexto * 0.45)));
  const altoColumnaCompleta = altoFilaDim + altoFilaActividad + altoFilaEscala;

  // --- CABECERA DE 3 NIVELES (BICROMÁTICA Y COMPACTA) ---
  const filaHead1 = [
    { content: 'N°', rowSpan: 3, styles: { halign: 'center', valign: 'middle', fillColor: [226, 232, 240], textColor: [15, 23, 42], cellPadding: 0.5 } },
    { content: 'NOMBRE COMPLETO', rowSpan: 3, styles: { halign: 'center', valign: 'middle', fillColor: [226, 232, 240], textColor: [15, 23, 42], cellPadding: 0.8 } }
  ];
  const filaHead2 = [];
  const filaHead3 = [];
  const metaCols = [];
  const anchosMinimosCols = []; // Anchos mínimos de las columnas de notas/totales

  grupos.forEach(g => {
    if (g.acts.length === 0) {
      const textoCol = `${g.nombre} (${g.puntajeMax})`;
      const lineas = doc.splitTextToSize(textoCol, altoColumnaCompleta - 2);
      const anchoNecesario = Math.max(6.2, lineas.length * 2.3 + 1.4);

      filaHead1.push({
        content: '',
        rowSpan: 3,
        styles: { fillColor: [241, 245, 249], minCellHeight: altoColumnaCompleta, cellPadding: 0 }
      });
      metaCols.push({
        tipo: 'UNICA',
        verticalText: textoCol,
        textColor: [15, 23, 42]
      });
      anchosMinimosCols.push(anchoNecesario);
      return;
    }

    if (g.tieneSubtotal) {
      filaHead1.push({
        content: g.nombre,
        colSpan: g.acts.length,
        styles: {
          halign: 'center',
          valign: 'middle',
          fillColor: [226, 232, 240],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
          fontSize: 6.2,
          minCellHeight: altoFilaDim,
          cellPadding: { top: 0.4, bottom: 0.4, left: 0.5, right: 0.5 }
        }
      });

      const textoTotalDim = `TOTAL ${g.nombre} (${g.puntajeMax})`;
      const lineasTot = doc.splitTextToSize(textoTotalDim, altoColumnaCompleta - 2);
      const anchoTot = Math.max(6.8, lineasTot.length * 2.3 + 1.4);

      filaHead1.push({
        content: '',
        rowSpan: 3,
        styles: { fillColor: [241, 245, 249], minCellHeight: altoColumnaCompleta, cellPadding: 0 }
      });

      g.acts.forEach(act => {
        const tituloAct = act.TITULO.toUpperCase();
        const lineasAct = doc.splitTextToSize(tituloAct, altoFilaActividad - 2);
        const anchoAct = Math.max(6, lineasAct.length * 2.25 + 1.4);

        filaHead2.push({
          content: '',
          styles: { fillColor: [255, 255, 255], minCellHeight: altoFilaActividad, cellPadding: 0 }
        });
        filaHead3.push({
          content: `/${g.escala}`,
          styles: {
            halign: 'center',
            valign: 'middle',
            fillColor: [248, 250, 252],
            textColor: [30, 41, 59],
            fontStyle: 'bold',
            fontSize: 5.5,
            minCellHeight: altoFilaEscala,
            cellPadding: { top: 0.3, bottom: 0.3, left: 0.2, right: 0.2 }
          }
        });
        metaCols.push({
          tipo: 'ACTIVIDAD',
          verticalText: tituloAct,
          textColor: [15, 23, 42]
        });
        anchosMinimosCols.push(anchoAct);
      });

      metaCols.push({
        tipo: 'SUBTOTAL',
        verticalText: textoTotalDim,
        textColor: [15, 23, 42]
      });
      anchosMinimosCols.push(anchoTot);
    } else {
      const actUnica = g.acts[0];
      const tituloCol = g.tipo === 'EXTRA_INDIVIDUAL'
        ? actUnica.TITULO.toUpperCase()
        : `${g.nombre} (${g.puntajeMax})`;

      const lineasUnica = doc.splitTextToSize(tituloCol, altoColumnaCompleta - 2);
      const anchoUnica = Math.max(6.5, lineasUnica.length * 2.3 + 1.4);

      filaHead1.push({
        content: '',
        rowSpan: 3,
        styles: { fillColor: [241, 245, 249], minCellHeight: altoColumnaCompleta, cellPadding: 0 }
      });
      metaCols.push({
        tipo: 'UNICA',
        verticalText: tituloCol,
        textColor: [15, 23, 42]
      });
      anchosMinimosCols.push(anchoUnica);
    }
  });

  // Penúltima columna: TOTAL 100
  filaHead1.push({
    content: 'TOTAL\n100',
    rowSpan: 3,
    styles: {
      halign: 'center',
      valign: 'middle',
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 6.2,
      cellPadding: 0.4
    }
  });
  metaCols.push({ tipo: 'TOTAL_FINAL' });
  anchosMinimosCols.push(8.5);

  // Última columna: ESTADO (APROBADO / REPROBADO)
  filaHead1.push({
    content: 'ESTADO',
    rowSpan: 3,
    styles: {
      halign: 'center',
      valign: 'middle',
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 6.2,
      cellPadding: 0.5
    }
  });
  metaCols.push({ tipo: 'ESTADO' });
  const anchoColEstado = 17.5;

  // --- DISTRIBUCIÓN AUTOMÁTICA EN TODO EL ANCHO DE LA HOJA VERTICAL ---
  const anchoColNum = 5.8;
  const numColsNotas = anchosMinimosCols.length;
  const anchoColNombre = numColsNotas > 14 ? 43 : (numColsNotas > 10 ? 48 : 54);
  const anchoFijoBase = anchoColNum + anchoColNombre + anchoColEstado;
  const espacioDisponibleNotas = Math.max(40, anchoUtilTabla - anchoFijoBase);
  const sumaMinimosNotas = anchosMinimosCols.reduce((a, b) => a + b, 0);

  const columnStyles = {
    0: { cellWidth: anchoColNum },
    1: { cellWidth: anchoColNombre }
  };

  anchosMinimosCols.forEach((wMin, idx) => {
    // Escala proporcional para llenar exactamente el 100% del ancho de la página
    const wFinal = sumaMinimosNotas > 0
      ? (wMin / sumaMinimosNotas) * espacioDisponibleNotas
      : espacioDisponibleNotas / numColsNotas;
    columnStyles[idx + 2] = { cellWidth: wFinal };
  });

  columnStyles[numColsNotas + 2] = { cellWidth: anchoColEstado };

  // --- FILAS DE ESTUDIANTES ---
  const bodyRows = calculo.resultadosEstudiantes.map((res, idx) => {
    const est = res.estudiante;
    const fila = [
      { content: String(idx + 1), styles: { halign: 'center', fontStyle: 'bold', textColor: [30, 41, 59] } },
      { content: est.APELLIDOS_NOMBRES, styles: { halign: 'left', textColor: [15, 23, 42] } }
    ];

    grupos.forEach(g => {
      if (g.acts.length === 0) {
        const subVal = res.detalleDimensiones[g.dim.ID_DIM] ?? 0;
        fila.push({
          content: String(subVal),
          styles: { halign: 'center', fontStyle: 'bold', textColor: [15, 23, 42] }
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
              textColor: val !== undefined ? [15, 23, 42] : [148, 163, 184]
            }
          });
        });

        const subVal = res.detalleDimensiones[g.dim.ID_DIM] ?? 0;
        fila.push({
          content: String(subVal),
          styles: {
            halign: 'center',
            fontStyle: 'bold',
            textColor: [15, 23, 42],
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
            textColor: val !== undefined ? [15, 23, 42] : [148, 163, 184]
          }
        });
      }
    });

    const esAprobado = Number(res.notaFinalPeriodo) >= 51;
    fila.push({
      content: String(res.notaFinalPeriodo),
      styles: {
        halign: 'center',
        fontStyle: 'bold',
        fillColor: [226, 232, 240],
        textColor: [15, 23, 42]
      }
    });

    fila.push({
      content: esAprobado ? 'APROBADO' : 'REPROBADO',
      styles: {
        halign: 'center',
        fontStyle: 'bold',
        fontSize: 5.5,
        fillColor: esAprobado ? [255, 255, 255] : [241, 245, 249],
        textColor: [15, 23, 42]
      }
    });

    return fila;
  });

  // --- RENDERIZAR TABLA CON TEXTO VERTICAL LEGIBLE DE IZQUIERDA A DERECHA ---
  doc.autoTable({
    startY: 23.5,
    margin: { left: marginX, right: marginX, bottom: 8 },
    tableWidth: anchoUtilTabla,
    head: [filaHead1, filaHead2, filaHead3],
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize: 6.3,
      cellPadding: { top: 0.75, bottom: 0.75, left: 0.4, right: 0.4 },
      lineColor: [71, 85, 105],
      lineWidth: 0.2,
      valign: 'middle'
    },
    columnStyles,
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
      doc.setFontSize(5.5);
      doc.setTextColor(...meta.textColor);

      const maxAltoTexto = cell.height - 2.2;
      const lineas = doc.splitTextToSize(meta.verticalText, maxAltoTexto);
      const lineSpacing = 2.3;
      const anchoBloque = (lineas.length - 1) * lineSpacing;
      // Orden natural: línea 0 a la izquierda, siguientes avanzan hacia la derecha
      const firstLineX = cell.x + (cell.width / 2) - (anchoBloque / 2) + 0.75;
      const startY = cell.y + cell.height - 1.3;

      lineas.forEach((linea, idxLinea) => {
        doc.text(linea, firstLineX + idxLinea * lineSpacing, startY, { angle: 90 });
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
  wsData.push([
    `Docente: ${docente}`,
    '',
    `Curso: ${curso.CURSO}`,
    `Materia: ${curso.AREA}`,
    `Periodo: ${periodo.NOMBRE}`,
    `Gestión: ${colegio.GESTION}`
  ]);
  wsData.push([]);

  const rowDim = ['N°', 'NOMBRE COMPLETO'];
  const rowAct = ['', ''];
  const rowEsc = ['', ''];

  let colCursor = 2;
  merges.push({ s: { r: 3, c: 0 }, e: { r: 5, c: 0 } });
  merges.push({ s: { r: 3, c: 1 }, e: { r: 5, c: 1 } });

  grupos.forEach(g => {
    if (g.acts.length === 0) {
      rowDim.push(`${g.nombre} (${g.puntajeMax})`);
      rowAct.push('');
      rowEsc.push(`/${g.puntajeMax}`);
      merges.push({ s: { r: 3, c: colCursor }, e: { r: 4, c: colCursor } });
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
        merges.push({ s: { r: 3, c: startC }, e: { r: 3, c: colCursor - 1 } });
      }

      rowDim.push(`TOTAL ${g.nombre} (${g.puntajeMax})`);
      rowAct.push('');
      rowEsc.push(`/${g.puntajeMax}`);
      merges.push({ s: { r: 3, c: colCursor }, e: { r: 4, c: colCursor } });
      colCursor++;
    } else {
      const tituloCol = g.tipo === 'EXTRA_INDIVIDUAL'
        ? g.acts[0].TITULO.toUpperCase()
        : `${g.nombre} (${g.puntajeMax})`;
      rowDim.push(tituloCol);
      rowAct.push('');
      rowEsc.push(`/${g.escala}`);
      merges.push({ s: { r: 3, c: colCursor }, e: { r: 5, c: colCursor } });
      colCursor++;
    }
  });

  rowDim.push('TOTAL 100', 'ESTADO');
  rowAct.push('', '');
  rowEsc.push('/100', '');
  merges.push({ s: { r: 3, c: colCursor }, e: { r: 5, c: colCursor } });
  merges.push({ s: { r: 3, c: colCursor + 1 }, e: { r: 5, c: colCursor + 1 } });

  const totalColumnas = colCursor + 2;
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: totalColumnas - 1 } });

  wsData.push(rowDim, rowAct, rowEsc);

  calculo.resultadosEstudiantes.forEach((res, idx) => {
    const est = res.estudiante;
    const fila = [idx + 1, est.APELLIDOS_NOMBRES];

    grupos.forEach(g => {
      if (g.acts.length === 0) {
        fila.push(res.detalleDimensiones[g.dim.ID_DIM] ?? 0);
        return;
      }

      if (g.tieneSubtotal) {
        g.acts.forEach(act => {
          const val = calculo.mapaNotas.get(`${est.ID_EST}__${act.ID_ACT}`);
          fila.push(val !== undefined ? Number(val) : '—');
        });
        fila.push(res.detalleDimensiones[g.dim.ID_DIM] ?? 0);
      } else {
        const val = calculo.mapaNotas.get(`${est.ID_EST}__${g.acts[0].ID_ACT}`);
        fila.push(val !== undefined ? Number(val) : '—');
      }
    });

    const esAprobado = Number(res.notaFinalPeriodo) >= 51;
    fila.push(res.notaFinalPeriodo, esAprobado ? 'APROBADO' : 'REPROBADO');
    wsData.push(fila);
  });

  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!merges'] = merges;

  const colsWidth = [{ wch: 5 }, { wch: 38 }];
  for (let c = 2; c < totalColumnas - 1; c++) {
    colsWidth.push({ wch: 15 });
  }
  colsWidth.push({ wch: 14 });
  ws['!cols'] = colsWidth;
  ws['!rows'] = [{ hpt: 22 }, { hpt: 18 }, { hpt: 8 }, { hpt: 22 }, { hpt: 48 }, { hpt: 16 }];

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
    headStyles: { fillColor: [30, 41, 59] }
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
    headStyles: { fillColor: [30, 41, 59] }
  });

  doc.save(`Ficha_${est.APELLIDOS_NOMBRES.replace(/\s+/g, '_')}.pdf`);
}
