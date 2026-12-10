import { calcularRendimientoPeriodo } from './calculos.js';

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function obtenerNombreDocente() {
  return localStorage.getItem('reg_pedagogico_nombre_docente') || 'DANIEL MAURICIO DELGADO CAMARGO';
}

function textoMayus(val) {
  return String(val ?? '').trim().toUpperCase();
}

function formatearFechaCortaAsis(iso) {
  if (!iso || iso.length < 10) return String(iso ?? '');
  const dia = Number(iso.slice(8, 10));
  const mesIdx = Number(iso.slice(5, 7)) - 1;
  return `${dia}-${MESES_CORTOS[mesIdx] || iso.slice(5, 7)}`;
}

function obtenerFechaHoraExportacion() {
  const ahora = new Date();
  const dd = String(ahora.getDate()).padStart(2, '0');
  const mm = String(ahora.getMonth() + 1).padStart(2, '0');
  const yyyy = ahora.getFullYear();
  const hh = String(ahora.getHours()).padStart(2, '0');
  const min = String(ahora.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function dibujarBannerInstitucionalPDF(doc, tituloReporte, colegio, curso, periodo, docente, marginX, anchoUtilTabla) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const nombreColegio = textoMayus(colegio.NOMBRE);

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(100, 116, 139);
  doc.roundedRect(marginX, 6, anchoUtilTabla, 15, 1.8, 1.8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(tituloReporte, pageWidth / 2, 10.8, { align: 'center' });

  const capsulas = [
    { k: 'U.E.:', v: nombreColegio },
    { k: 'Docente:', v: docente },
    { k: 'Curso:', v: String(curso.CURSO ?? '') },
    { k: 'Materia:', v: String(curso.AREA ?? '') },
    { k: 'Periodo:', v: String(periodo.NOMBRE ?? '') },
    { k: 'Gestión:', v: String(colegio.GESTION ?? '') }
  ];

  let fontCaps = 6.2;
  doc.setFontSize(fontCaps);
  let gapCaps = 1.6;
  let anchosCaps = capsulas.map(c => doc.getTextWidth(`${c.k} ${c.v}`) + 3.2);
  let totalAnchoCaps = anchosCaps.reduce((a, b) => a + b, 0) + gapCaps * (capsulas.length - 1);

  if (totalAnchoCaps > anchoUtilTabla - 4) {
    fontCaps = 5.4;
    gapCaps = 1.2;
    doc.setFontSize(fontCaps);
    anchosCaps = capsulas.map(c => doc.getTextWidth(`${c.k} ${c.v}`) + 2.6);
    totalAnchoCaps = anchosCaps.reduce((a, b) => a + b, 0) + gapCaps * (capsulas.length - 1);
  }

  let cursorX = (pageWidth - totalAnchoCaps) / 2;
  const capY = 13.6;

  capsulas.forEach((cap, idx) => {
    const w = anchosCaps[idx];
    const padInterno = fontCaps < 6 ? 1.3 : 1.6;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(148, 163, 184);
    doc.roundedRect(cursorX, capY, w, 4.8, 1.2, 1.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const wKey = doc.getTextWidth(cap.k + ' ');
    doc.text(cap.k, cursorX + padInterno, capY + 3.3);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    doc.text(cap.v, cursorX + padInterno + wKey, capY + 3.3);

    cursorX += w + gapCaps;
  });
}

function dibujarFirmasYPiePDF(doc, docente, fechaHoraExport, marginX, marginBottom, anchoUtilTabla) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  let finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY : 40;
  const alturaBloqueFirmas = 22;

  if (finalY + alturaBloqueFirmas > pageHeight - marginBottom) {
    doc.addPage();
    finalY = 18;
  }

  const firmaY = finalY + 14;
  const anchoLineaFirma = 68;
  const centroIzq = marginX + anchoUtilTabla * 0.28;
  const centroDer = marginX + anchoUtilTabla * 0.72;

  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.3);

  doc.line(centroIzq - anchoLineaFirma / 2, firmaY, centroIzq + anchoLineaFirma / 2, firmaY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  doc.text(docente, centroIzq, firmaY + 3.6, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text('FIRMA DEL DOCENTE', centroIzq, firmaY + 6.8, { align: 'center' });

  doc.line(centroDer - anchoLineaFirma / 2, firmaY, centroDer + anchoLineaFirma / 2, firmaY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  doc.text('V° B° DIRECCIÓN', centroDer, firmaY + 3.6, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text('SELLO Y FIRMA', centroDer, firmaY + 6.8, { align: 'center' });

  const totalPaginas = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPaginas; i++) {
    doc.setPage(i);
    const pieY = pageHeight - 5.5;

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(marginX, pieY - 3, pageWidth - marginX, pieY - 3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(`Exportado: ${fechaHoraExport}`, marginX, pieY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`${i}/${totalPaginas}`, pageWidth - marginX, pieY, { align: 'right' });
  }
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
      nombre: textoMayus(dim.NOMBRE),
      puntajeMax: Number(dim.PUNTAJE_MAX),
      escala,
      acts,
      tieneSubtotal: acts.length > 1 || dim.MODO_EVALUACION === 'PONDERADO_100'
    });
  });

  const actsExtraCurso = calculo.actividadesPeriodo.filter(a => a.ID_DIM === 'EXTRA_CURSO');
  actsExtraCurso.forEach(act => {
    grupos.push({
      tipo: 'EXTRA_INDIVIDUAL',
      dim: { ID_DIM: 'EXTRA_CURSO', NOMBRE: String(act.TITULO ?? ''), PUNTAJE_MAX: 10 },
      nombre: textoMayus(act.TITULO),
      puntajeMax: 10,
      escala: 100,
      acts: [act],
      tieneSubtotal: false
    });
  });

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
  const fechaHoraExport = obtenerFechaHoraExportacion();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 7;
  const marginBottom = 13;
  const anchoUtilTabla = pageWidth - marginX * 2;

  dibujarBannerInstitucionalPDF(
    doc,
    'REGISTRO CENTRAL DE CALIFICACIONES',
    colegio,
    curso,
    periodo,
    docente,
    marginX,
    anchoUtilTabla
  );

  const fontSizeVertical = 4.6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fontSizeVertical);

  let maxLenTexto = 18;
  grupos.forEach(g => {
    g.acts.forEach(a => {
      const lenAct = textoMayus(a.TITULO).length;
      if (lenAct > maxLenTexto) maxLenTexto = lenAct;
    });
    const etqTot = `TOTAL ${g.nombre} (${g.puntajeMax})`;
    if (etqTot.length > maxLenTexto) maxLenTexto = etqTot.length;
  });

  const altoFilaDim = 4.2;
  const altoFilaEscala = 3.5;
  const altoFilaActividad = Math.min(34, Math.max(22, Math.ceil(maxLenTexto * 0.38)));
  const altoColumnaCompleta = altoFilaDim + altoFilaActividad + altoFilaEscala;

  const filaHead1 = [
    { content: 'N°', rowSpan: 3, styles: { halign: 'center', valign: 'middle', fillColor: [226, 232, 240], textColor: [15, 23, 42], cellPadding: 0.4 } },
    { content: 'NOMBRE COMPLETO', rowSpan: 3, styles: { halign: 'center', valign: 'middle', fillColor: [226, 232, 240], textColor: [15, 23, 42], cellPadding: 0.6 } }
  ];
  const filaHead2 = [];
  const filaHead3 = [];
  const metaCols = [];
  const anchosMinimosCols = [];

  grupos.forEach(g => {
    if (g.acts.length === 0) {
      const textoCol = `${g.nombre} (${g.puntajeMax})`;
      const lineas = doc.splitTextToSize(textoCol, altoColumnaCompleta - 2);
      const anchoNecesario = Math.max(6.2, lineas.length * 1.9 + 1.2);

      filaHead1.push({ content: '', rowSpan: 3, styles: { fillColor: [241, 245, 249], cellPadding: 0 } });
      metaCols.push({ tipo: 'UNICA', verticalText: textoCol, textColor: [15, 23, 42] });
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
          cellPadding: { top: 0.25, bottom: 0.25, left: 0.3, right: 0.3 }
        }
      });

      const textoTotalDim = `TOTAL ${g.nombre} (${g.puntajeMax})`;
      const lineasTot = doc.splitTextToSize(textoTotalDim, altoColumnaCompleta - 2);
      const anchoTot = Math.max(6.8, lineasTot.length * 1.9 + 1.2);

      filaHead1.push({ content: '', rowSpan: 3, styles: { fillColor: [241, 245, 249], cellPadding: 0 } });

      g.acts.forEach(act => {
        const tituloAct = textoMayus(act.TITULO);
        const lineasAct = doc.splitTextToSize(tituloAct, altoFilaActividad - 2);
        const anchoAct = Math.max(6, lineasAct.length * 1.85 + 1.2);

        filaHead2.push({ content: '', styles: { fillColor: [255, 255, 255], cellPadding: 0 } });
        filaHead3.push({
          content: `/${g.escala}`,
          styles: {
            halign: 'center',
            valign: 'middle',
            fillColor: [248, 250, 252],
            textColor: [30, 41, 59],
            fontStyle: 'bold',
            fontSize: 5.5,
            cellPadding: { top: 0.15, bottom: 0.15, left: 0.2, right: 0.2 }
          }
        });
        metaCols.push({ tipo: 'ACTIVIDAD', verticalText: tituloAct, textColor: [15, 23, 42] });
        anchosMinimosCols.push(anchoAct);
      });

      metaCols.push({ tipo: 'SUBTOTAL', verticalText: textoTotalDim, textColor: [15, 23, 42] });
      anchosMinimosCols.push(anchoTot);
    } else {
      const actUnica = g.acts[0];
      const tituloCol = g.tipo === 'EXTRA_INDIVIDUAL'
        ? textoMayus(actUnica.TITULO)
        : `${g.nombre} (${g.puntajeMax})`;

      const lineasUnica = doc.splitTextToSize(tituloCol, altoColumnaCompleta - 2);
      const anchoUnica = Math.max(6.5, lineasUnica.length * 1.9 + 1.2);

      filaHead1.push({ content: '', rowSpan: 3, styles: { fillColor: [241, 245, 249], cellPadding: 0 } });
      metaCols.push({ tipo: 'UNICA', verticalText: tituloCol, textColor: [15, 23, 42] });
      anchosMinimosCols.push(anchoUnica);
    }
  });

  filaHead1.push({
    content: 'TOTAL\n100',
    rowSpan: 3,
    styles: {
      halign: 'center',
      valign: 'middle',
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 6.4,
      cellPadding: 0.3
    }
  });
  metaCols.push({ tipo: 'TOTAL_FINAL' });
  anchosMinimosCols.push(9);

  filaHead1.push({
    content: 'ESTADO',
    rowSpan: 3,
    styles: {
      halign: 'center',
      valign: 'middle',
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 6.4,
      cellPadding: 0.4
    }
  });
  metaCols.push({ tipo: 'ESTADO' });
  const anchoColEstado = 19;

  const anchoColNum = 6.5;
  const numColsNotas = anchosMinimosCols.length;
  const anchoColNombre = numColsNotas > 18 ? 52 : (numColsNotas > 12 ? 58 : 64);
  const anchoFijoBase = anchoColNum + anchoColNombre + anchoColEstado;
  const espacioDisponibleNotas = Math.max(60, anchoUtilTabla - anchoFijoBase);
  const sumaMinimosNotas = anchosMinimosCols.reduce((a, b) => a + b, 0);

  const columnStyles = {
    0: { cellWidth: anchoColNum },
    1: { cellWidth: anchoColNombre }
  };

  anchosMinimosCols.forEach((wMin, idx) => {
    const wFinal = sumaMinimosNotas > 0
      ? (wMin / sumaMinimosNotas) * espacioDisponibleNotas
      : espacioDisponibleNotas / numColsNotas;
    columnStyles[idx + 2] = { cellWidth: wFinal };
  });

  columnStyles[numColsNotas + 2] = { cellWidth: anchoColEstado };

  const bodyRows = calculo.resultadosEstudiantes.map((res, idx) => {
    const est = res.estudiante;
    const fila = [
      { content: String(idx + 1), styles: { halign: 'center', fontStyle: 'bold', textColor: [30, 41, 59] } },
      { content: String(est.APELLIDOS_NOMBRES ?? ''), styles: { halign: 'left', textColor: [15, 23, 42] } }
    ];

    grupos.forEach(g => {
      if (g.acts.length === 0) {
        const subVal = res.detalleDimensiones[g.dim.ID_DIM] ?? 0;
        fila.push({ content: String(subVal), styles: { halign: 'center', fontStyle: 'bold', textColor: [15, 23, 42] } });
        return;
      }

      if (g.tieneSubtotal) {
        g.acts.forEach(act => {
          const val = calculo.mapaNotas.get(`${est.ID_EST}__${act.ID_ACT}`);
          fila.push({
            content: val !== undefined ? String(val) : '—',
            styles: { halign: 'center', textColor: val !== undefined ? [15, 23, 42] : [148, 163, 184] }
          });
        });

        const subVal = res.detalleDimensiones[g.dim.ID_DIM] ?? 0;
        fila.push({
          content: String(subVal),
          styles: { halign: 'center', fontStyle: 'bold', textColor: [15, 23, 42], fillColor: [248, 250, 252] }
        });
      } else {
        const actUnica = g.acts[0];
        const val = calculo.mapaNotas.get(`${est.ID_EST}__${actUnica.ID_ACT}`);
        fila.push({
          content: val !== undefined ? String(val) : '—',
          styles: { halign: 'center', fontStyle: 'bold', textColor: val !== undefined ? [15, 23, 42] : [148, 163, 184] }
        });
      }
    });

    const esAprobado = Number(res.notaFinalPeriodo) >= 51;
    fila.push({
      content: String(res.notaFinalPeriodo),
      styles: { halign: 'center', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] }
    });

    fila.push({
      content: esAprobado ? 'APROBADO' : 'REPROBADO',
      styles: {
        halign: 'center',
        fontStyle: 'bold',
        fontSize: 5.8,
        fillColor: esAprobado ? [255, 255, 255] : [241, 245, 249],
        textColor: [15, 23, 42]
      }
    });

    return fila;
  });

  doc.autoTable({
    startY: 22.8,
    margin: { left: marginX, right: marginX, bottom: marginBottom },
    tableWidth: anchoUtilTabla,
    head: [filaHead1, filaHead2, filaHead3],
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize: 6.6,
      cellPadding: { top: 0.75, bottom: 0.75, left: 0.4, right: 0.4 },
      lineColor: [71, 85, 105],
      lineWidth: 0.2,
      valign: 'middle'
    },
    columnStyles,
    didParseCell: (data) => {
      if (data.section === 'head') {
        if (data.row.index === 0) data.row.height = altoFilaDim;
        else if (data.row.index === 1) data.row.height = altoFilaActividad;
        else if (data.row.index === 2) data.row.height = altoFilaEscala;
      }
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
      doc.setFontSize(fontSizeVertical);
      doc.setTextColor(...meta.textColor);

      const maxAltoTexto = cell.height - 2;
      const lineSpacing = 1.85;
      const maxLineasPermitidas = Math.max(1, Math.floor((cell.width - 1) / lineSpacing));
      const lineas = doc.splitTextToSize(meta.verticalText, maxAltoTexto).slice(0, maxLineasPermitidas);
      const anchoBloque = (lineas.length - 1) * lineSpacing;
      const firstLineX = cell.x + (cell.width / 2) - (anchoBloque / 2) + 0.65;
      const startY = cell.y + cell.height - 1.2;

      lineas.forEach((linea, idxLinea) => {
        doc.text(linea, firstLineX + idxLinea * lineSpacing, startY, { angle: 90 });
      });

      doc.restoreGraphicsState();
    }
  });

  dibujarFirmasYPiePDF(doc, docente, fechaHoraExport, marginX, marginBottom, anchoUtilTabla);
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
  const nombreColegio = textoMayus(colegio.NOMBRE);
  const fechaHoraExport = obtenerFechaHoraExportacion();
  const wb = XLSX.utils.book_new();
  const wsData = [];
  const merges = [];

  const bordeFino = {
    top: { style: 'thin', color: { rgb: '475569' } },
    bottom: { style: 'thin', color: { rgb: '475569' } },
    left: { style: 'thin', color: { rgb: '475569' } },
    right: { style: 'thin', color: { rgb: '475569' } }
  };

  const estiloTituloBanner = {
    font: { name: 'Calibri', sz: 12, bold: true, color: { rgb: '0F172A' } },
    fill: { fgColor: { rgb: 'F1F5F9' } },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: bordeFino
  };

  const estiloMetaBanner = {
    font: { name: 'Calibri', sz: 8.5, bold: true, color: { rgb: '1E293B' } },
    fill: { fgColor: { rgb: 'F8FAFC' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border: bordeFino
  };

  const estiloHeadGrisOscuro = {
    font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: '0F172A' } },
    fill: { fgColor: { rgb: 'E2E8F0' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border: bordeFino
  };

  const estiloHeadVertical = {
    font: { name: 'Calibri', sz: 7, bold: true, color: { rgb: '0F172A' } },
    fill: { fgColor: { rgb: 'FFFFFF' } },
    alignment: { horizontal: 'center', vertical: 'bottom', textRotation: 90, wrapText: true },
    border: bordeFino
  };

  const estiloHeadVerticalGris = {
    font: { name: 'Calibri', sz: 7, bold: true, color: { rgb: '0F172A' } },
    fill: { fgColor: { rgb: 'F1F5F9' } },
    alignment: { horizontal: 'center', vertical: 'bottom', textRotation: 90, wrapText: true },
    border: bordeFino
  };

  const estiloEscala = {
    font: { name: 'Calibri', sz: 8, bold: true, color: { rgb: '334155' } },
    fill: { fgColor: { rgb: 'F8FAFC' } },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: bordeFino
  };

  wsData.push(['REGISTRO CENTRAL DE CALIFICACIONES']);
  wsData.push([
    `U.E.: ${nombreColegio}  |  Docente: ${docente}  |  Curso: ${curso.CURSO}  |  Materia: ${curso.AREA}  |  Periodo: ${periodo.NOMBRE}  |  Gestión: ${colegio.GESTION}  |  Exportado: ${fechaHoraExport}`
  ]);
  wsData.push([]);

  const rowDim = ['N°', 'NOMBRE COMPLETO'];
  const rowAct = ['', ''];
  const rowEsc = ['', ''];
  const tiposColExcel = ['NUM', 'NOMBRE'];

  let colCursor = 2;
  merges.push({ s: { r: 3, c: 0 }, e: { r: 5, c: 0 } });
  merges.push({ s: { r: 3, c: 1 }, e: { r: 5, c: 1 } });

  grupos.forEach(g => {
    if (g.acts.length === 0) {
      rowDim.push(`${g.nombre} (${g.puntajeMax})`);
      rowAct.push('');
      rowEsc.push('');
      merges.push({ s: { r: 3, c: colCursor }, e: { r: 5, c: colCursor } });
      tiposColExcel.push('UNICA');
      colCursor += 1;
      return;
    }

    if (g.tieneSubtotal) {
      const startC = colCursor;
      g.acts.forEach((act, idxA) => {
        rowDim.push(idxA === 0 ? g.nombre : '');
        rowAct.push(textoMayus(act.TITULO));
        rowEsc.push(`/${g.escala}`);
        tiposColExcel.push('ACTIVIDAD');
        colCursor++;
      });
      if (g.acts.length > 1) {
        merges.push({ s: { r: 3, c: startC }, e: { r: 3, c: colCursor - 1 } });
      }

      rowDim.push(`TOTAL ${g.nombre} (${g.puntajeMax})`);
      rowAct.push('');
      rowEsc.push('');
      merges.push({ s: { r: 3, c: colCursor }, e: { r: 5, c: colCursor } });
      tiposColExcel.push('SUBTOTAL');
      colCursor++;
    } else {
      const tituloCol = g.tipo === 'EXTRA_INDIVIDUAL'
        ? textoMayus(g.acts[0].TITULO)
        : `${g.nombre} (${g.puntajeMax})`;
      rowDim.push(tituloCol);
      rowAct.push('');
      rowEsc.push('');
      merges.push({ s: { r: 3, c: colCursor }, e: { r: 5, c: colCursor } });
      tiposColExcel.push('UNICA');
      colCursor++;
    }
  });

  rowDim.push('TOTAL 100', 'ESTADO');
  rowAct.push('', '');
  rowEsc.push('', '');
  tiposColExcel.push('TOTAL_FINAL', 'ESTADO');
  merges.push({ s: { r: 3, c: colCursor }, e: { r: 5, c: colCursor } });
  merges.push({ s: { r: 3, c: colCursor + 1 }, e: { r: 5, c: colCursor + 1 } });

  const totalColumnas = colCursor + 2;
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: totalColumnas - 1 } });
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: totalColumnas - 1 } });

  while (wsData[0].length < totalColumnas) wsData[0].push('');
  while (wsData[1].length < totalColumnas) wsData[1].push('');

  wsData.push(rowDim, rowAct, rowEsc);

  calculo.resultadosEstudiantes.forEach((res, idx) => {
    const est = res.estudiante;
    const fila = [idx + 1, String(est.APELLIDOS_NOMBRES ?? '')];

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

  const idxFinEstudiantes = wsData.length - 1;

  wsData.push([]);
  wsData.push([]);
  const idxFilaLineaFirma = wsData.length;
  const filaLineaFirma = new Array(totalColumnas).fill('');
  const filaCargoFirma = new Array(totalColumnas).fill('');

  const colFinIzq = Math.max(2, Math.floor(totalColumnas * 0.42));
  const colIniDer = Math.min(totalColumnas - 2, Math.floor(totalColumnas * 0.58));

  filaLineaFirma[1] = `_____________________________\n${docente}`;
  filaCargoFirma[1] = 'FIRMA DEL DOCENTE';

  filaLineaFirma[colIniDer] = '_____________________________\nV° B° DIRECCIÓN';
  filaCargoFirma[colIniDer] = 'SELLO Y FIRMA';

  wsData.push(filaLineaFirma, filaCargoFirma);

  merges.push({ s: { r: idxFilaLineaFirma, c: 1 }, e: { r: idxFilaLineaFirma, c: colFinIzq } });
  merges.push({ s: { r: idxFilaLineaFirma + 1, c: 1 }, e: { r: idxFilaLineaFirma + 1, c: colFinIzq } });
  merges.push({ s: { r: idxFilaLineaFirma, c: colIniDer }, e: { r: idxFilaLineaFirma, c: totalColumnas - 1 } });
  merges.push({ s: { r: idxFilaLineaFirma + 1, c: colIniDer }, e: { r: idxFilaLineaFirma + 1, c: totalColumnas - 1 } });

  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!merges'] = merges;
  ws['!HeaderFooter'] = { oddFooter: `&L&8Exportado: ${fechaHoraExport}&R&8&P/&N` };

  const totalFilas = wsData.length;
  for (let r = 0; r < totalFilas; r++) {
    for (let c = 0; c < totalColumnas; c++) {
      const ref = XLSX.utils.encode_cell({ r, c });
      if (!ws[ref]) ws[ref] = { t: 's', v: '' };

      if (r === 0) ws[ref].s = estiloTituloBanner;
      else if (r === 1) ws[ref].s = estiloMetaBanner;
      else if (r >= 3 && r <= 5) {
        const tipo = tiposColExcel[c];
        if (c === 0 || c === 1 || tipo === 'TOTAL_FINAL' || tipo === 'ESTADO') ws[ref].s = estiloHeadGrisOscuro;
        else if (tipo === 'SUBTOTAL' || tipo === 'UNICA') ws[ref].s = estiloHeadVerticalGris;
        else if (tipo === 'ACTIVIDAD') {
          if (r === 3) ws[ref].s = estiloHeadGrisOscuro;
          else if (r === 4) ws[ref].s = estiloHeadVertical;
          else if (r === 5) ws[ref].s = estiloEscala;
        }
      } else if (r >= 6 && r <= idxFinEstudiantes) {
        const tipo = tiposColExcel[c];
        const esTotalFinal = tipo === 'TOTAL_FINAL';
        const esSubtotal = tipo === 'SUBTOTAL';
        const esEstado = tipo === 'ESTADO';
        const esReprobado = esEstado && ws[ref].v === 'REPROBADO';

        ws[ref].s = {
          font: {
            name: 'Calibri',
            sz: esEstado ? 8.5 : 9.5,
            bold: c === 0 || esSubtotal || esTotalFinal || esEstado,
            color: { rgb: ws[ref].v === '—' ? '94A3B8' : '0F172A' }
          },
          fill: { fgColor: { rgb: esTotalFinal ? 'E2E8F0' : (esSubtotal || esReprobado ? 'F1F5F9' : 'FFFFFF') } },
          alignment: { horizontal: c === 1 ? 'left' : 'center', vertical: 'center' },
          border: bordeFino
        };
      } else if (r === idxFilaLineaFirma) {
        ws[ref].s = {
          font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: '0F172A' } },
          alignment: { horizontal: 'center', vertical: 'bottom', wrapText: true }
        };
      } else if (r === idxFilaLineaFirma + 1) {
        ws[ref].s = {
          font: { name: 'Calibri', sz: 8, bold: false, color: { rgb: '475569' } },
          alignment: { horizontal: 'center', vertical: 'top' }
        };
      }
    }
  }

  const colsWidth = [{ wch: 4.5 }, { wch: 36 }];
  for (let c = 2; c < totalColumnas - 1; c++) {
    const tipo = tiposColExcel[c];
    colsWidth.push({ wch: tipo === 'TOTAL_FINAL' ? 8.5 : 6.2 });
  }
  colsWidth.push({ wch: 13 });
  ws['!cols'] = colsWidth;

  const rowsHeight = [{ hpt: 22 }, { hpt: 20 }, { hpt: 6 }, { hpt: 15 }, { hpt: 105 }, { hpt: 13 }];
  for (let r = 6; r <= idxFinEstudiantes; r++) rowsHeight.push({ hpt: 17 });
  rowsHeight.push({ hpt: 12 }, { hpt: 12 }, { hpt: 28 }, { hpt: 15 });
  ws['!rows'] = rowsHeight;

  XLSX.utils.book_append_sheet(wb, ws, 'Registro Central');
  XLSX.writeFile(wb, `Registro_Central_${curso.CURSO}_${periodo.NOMBRE}.xlsx`);
}

// ============================================================================
// 3. EXPORTAR PDF — REGISTRO DE ASISTENCIA POR TRIMESTRE (COMBINADO)
// ============================================================================
export function exportarAsistenciaPDF(db, idCol, idCur, idPer) {
  if (!window.jspdf) return alert('Librería jsPDF no disponible.');
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idCol);
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const periodo = db.periodos.find(p => p.ID_PERIODO === idPer);
  if (!colegio || !curso || !periodo) return alert('Seleccione Colegio, Curso y Periodo.');

  const docente = obtenerNombreDocente();
  const fechaHoraExport = obtenerFechaHoraExportacion();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 7;
  const marginBottom = 13;
  const anchoUtilTabla = pageWidth - marginX * 2;

  dibujarBannerInstitucionalPDF(
    doc,
    'REGISTRO CENTRAL DE ASISTENCIA',
    colegio,
    curso,
    periodo,
    docente,
    marginX,
    anchoUtilTabla
  );

  const ests = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  const asisPeriodo = db.asistencia.filter(a =>
    a.ID_CURSO === idCur && a.FECHA >= periodo.FECHA_INICIO && a.FECHA <= periodo.FECHA_FIN && a.ESTADO
  );
  const fechasUnicas = [...new Set(asisPeriodo.map(a => a.FECHA))].sort();
  const etiquetasFechas = fechasUnicas.map(f => formatearFechaCortaAsis(f));

  const altoFilaGrupo = 4.2;
  const altoFilaFechas = 13.5;

  const filaHead1 = [
    { content: 'N°', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fillColor: [226, 232, 240], textColor: [15, 23, 42], cellPadding: 0.4 } },
    { content: 'ESTUDIANTE', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fillColor: [226, 232, 240], textColor: [15, 23, 42], cellPadding: 0.6 } }
  ];
  const filaHead2 = [];

  if (fechasUnicas.length > 0) {
    filaHead1.push({
      content: 'ASISTENCIA',
      colSpan: fechasUnicas.length,
      styles: {
        halign: 'center',
        valign: 'middle',
        fillColor: [226, 232, 240],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 6.4,
        cellPadding: { top: 0.25, bottom: 0.25 }
      }
    });
    etiquetasFechas.forEach(() => {
      filaHead2.push({ content: '', styles: { fillColor: [255, 255, 255], cellPadding: 0 } });
    });
  }

  filaHead1.push({
    content: 'RESUMEN',
    colSpan: 5,
    styles: {
      halign: 'center',
      valign: 'middle',
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 6.4,
      cellPadding: { top: 0.25, bottom: 0.25 }
    }
  });

  ['P', 'F', 'R', 'L', '%'].forEach(etq => {
    filaHead2.push({
      content: etq,
      styles: {
        halign: 'center',
        valign: 'middle',
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 6.5,
        cellPadding: 0.3
      }
    });
  });

  // Distribución automática al 100% del ancho de la hoja horizontal
  const numFechas = fechasUnicas.length;
  const anchoColNum = 6.5;
  const anchoColNombre = numFechas > 24 ? 50 : (numFechas > 16 ? 56 : 64);
  const anchoResumenTotal = 36; // P, F, R, L, %
  const espacioFechas = Math.max(20, anchoUtilTabla - anchoColNum - anchoColNombre - anchoResumenTotal);
  const anchoCadaFecha = numFechas > 0 ? espacioFechas / numFechas : 0;

  const columnStyles = {
    0: { cellWidth: anchoColNum },
    1: { cellWidth: anchoColNombre }
  };
  for (let i = 0; i < numFechas; i++) {
    columnStyles[2 + i] = { cellWidth: anchoCadaFecha };
  }
  const inicioResumenIdx = 2 + numFechas;
  columnStyles[inicioResumenIdx] = { cellWidth: 6.5 };
  columnStyles[inicioResumenIdx + 1] = { cellWidth: 6.5 };
  columnStyles[inicioResumenIdx + 2] = { cellWidth: 6.5 };
  columnStyles[inicioResumenIdx + 3] = { cellWidth: 6.5 };
  columnStyles[inicioResumenIdx + 4] = { cellWidth: 10 };

  const bodyRows = ests.map((est, idx) => {
    let p = 0, f = 0, r = 0, l = 0;
    const celdasFecha = fechasUnicas.map(fec => {
      const reg = asisPeriodo.find(a => a.ID_EST === est.ID_EST && a.FECHA === fec);
      const st = reg ? reg.ESTADO : '—';
      if (st === 'P') p++;
      else if (st === 'F') f++;
      else if (st === 'R') r++;
      else if (st === 'L') l++;

      return {
        content: st,
        styles: {
          halign: 'center',
          fontStyle: st === 'F' ? 'bold' : 'normal',
          fillColor: st === 'F' ? [241, 245, 249] : [255, 255, 255],
          textColor: st === '—' ? [148, 163, 184] : [15, 23, 42]
        }
      };
    });

    const tot = fechasUnicas.length;
    const pct = tot > 0 ? Math.round(((p + r + l) / tot) * 100) : 100;

    return [
      { content: String(idx + 1), styles: { halign: 'center', fontStyle: 'bold', textColor: [30, 41, 59] } },
      { content: String(est.APELLIDOS_NOMBRES ?? ''), styles: { halign: 'left', textColor: [15, 23, 42] } },
      ...celdasFecha,
      { content: String(p), styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252], textColor: [15, 23, 42] } },
      { content: String(f), styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252], textColor: [15, 23, 42] } },
      { content: String(r), styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252], textColor: [15, 23, 42] } },
      { content: String(l), styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252], textColor: [15, 23, 42] } },
      { content: `${pct}%`, styles: { halign: 'center', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] } }
    ];
  });

  doc.autoTable({
    startY: 22.8,
    margin: { left: marginX, right: marginX, bottom: marginBottom },
    tableWidth: anchoUtilTabla,
    head: [filaHead1, filaHead2],
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: { top: 0.75, bottom: 0.75, left: 0.3, right: 0.3 },
      lineColor: [71, 85, 105],
      lineWidth: 0.2,
      valign: 'middle'
    },
    columnStyles,
    didParseCell: (data) => {
      if (data.section === 'head') {
        if (data.row.index === 0) data.row.height = altoFilaGrupo;
        else if (data.row.index === 1) data.row.height = altoFilaFechas;
      }
    },
    didDrawCell: (data) => {
      if (data.section !== 'head' || data.row.index !== 1) return;
      const idxFecha = data.column.index - 2;
      if (idxFecha < 0 || idxFecha >= etiquetasFechas.length) return;

      const textoFecha = etiquetasFechas[idxFecha];
      const cell = data.cell;

      doc.saveGraphicsState();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.4);
      doc.setTextColor(15, 23, 42);

      const xPos = cell.x + cell.width / 2 + 0.8;
      const yPos = cell.y + cell.height - 1.3;
      doc.text(textoFecha, xPos, yPos, { angle: 90 });
      doc.restoreGraphicsState();
    }
  });

  dibujarFirmasYPiePDF(doc, docente, fechaHoraExport, marginX, marginBottom, anchoUtilTabla);
  doc.save(`Asistencia_${curso.CURSO}_${periodo.NOMBRE}.pdf`);
}

// ============================================================================
// 4. EXPORTAR EXCEL (.XLSX) — REGISTRO DE ASISTENCIA POR TRIMESTRE (COMBINADO)
// ============================================================================
export function exportarAsistenciaExcel(db, idCol, idCur, idPer) {
  if (!window.XLSX) return alert('Librería SheetJS no disponible.');
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idCol);
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const periodo = db.periodos.find(p => p.ID_PERIODO === idPer);
  if (!colegio || !curso || !periodo) return alert('Seleccione Colegio, Curso y Periodo.');

  const docente = obtenerNombreDocente();
  const nombreColegio = textoMayus(colegio.NOMBRE);
  const fechaHoraExport = obtenerFechaHoraExportacion();

  const ests = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  const asisPeriodo = db.asistencia.filter(a =>
    a.ID_CURSO === idCur && a.FECHA >= periodo.FECHA_INICIO && a.FECHA <= periodo.FECHA_FIN && a.ESTADO
  );
  const fechasUnicas = [...new Set(asisPeriodo.map(a => a.FECHA))].sort();
  const etiquetasFechas = fechasUnicas.map(f => formatearFechaCortaAsis(f));

  const wb = XLSX.utils.book_new();
  const wsData = [];
  const merges = [];

  const bordeFino = {
    top: { style: 'thin', color: { rgb: '475569' } },
    bottom: { style: 'thin', color: { rgb: '475569' } },
    left: { style: 'thin', color: { rgb: '475569' } },
    right: { style: 'thin', color: { rgb: '475569' } }
  };

  const estiloTituloBanner = {
    font: { name: 'Calibri', sz: 12, bold: true, color: { rgb: '0F172A' } },
    fill: { fgColor: { rgb: 'F1F5F9' } },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: bordeFino
  };

  const estiloMetaBanner = {
    font: { name: 'Calibri', sz: 8.5, bold: true, color: { rgb: '1E293B' } },
    fill: { fgColor: { rgb: 'F8FAFC' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border: bordeFino
  };

  const estiloHeadGrisOscuro = {
    font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: '0F172A' } },
    fill: { fgColor: { rgb: 'E2E8F0' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border: bordeFino
  };

  const estiloHeadFechaVertical = {
    font: { name: 'Calibri', sz: 8, bold: true, color: { rgb: '0F172A' } },
    fill: { fgColor: { rgb: 'FFFFFF' } },
    alignment: { horizontal: 'center', vertical: 'bottom', textRotation: 90 },
    border: bordeFino
  };

  const estiloHeadResumen = {
    font: { name: 'Calibri', sz: 8.5, bold: true, color: { rgb: '0F172A' } },
    fill: { fgColor: { rgb: 'F1F5F9' } },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: bordeFino
  };

  const numFechas = fechasUnicas.length;
  const totalColumnas = 2 + numFechas + 5;

  wsData.push(['REGISTRO CENTRAL DE ASISTENCIA']);
  wsData.push([
    `U.E.: ${nombreColegio}  |  Docente: ${docente}  |  Curso: ${curso.CURSO}  |  Materia: ${curso.AREA}  |  Periodo: ${periodo.NOMBRE}  |  Gestión: ${colegio.GESTION}  |  Exportado: ${fechaHoraExport}`
  ]);
  wsData.push([]);

  while (wsData[0].length < totalColumnas) wsData[0].push('');
  while (wsData[1].length < totalColumnas) wsData[1].push('');

  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: totalColumnas - 1 } });
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: totalColumnas - 1 } });

  // Fila 3 y Fila 4: Cabecera de tabla
  const rowGrupo = ['N°', 'ESTUDIANTE'];
  const rowSub = ['', ''];

  merges.push({ s: { r: 3, c: 0 }, e: { r: 4, c: 0 } });
  merges.push({ s: { r: 3, c: 1 }, e: { r: 4, c: 1 } });

  if (numFechas > 0) {
    etiquetasFechas.forEach((etq, i) => {
      rowGrupo.push(i === 0 ? 'ASISTENCIA' : '');
      rowSub.push(etq);
    });
    if (numFechas > 1) {
      merges.push({ s: { r: 3, c: 2 }, e: { r: 3, c: 1 + numFechas } });
    }
  }

  const colIniRes = 2 + numFechas;
  rowGrupo.push('RESUMEN', '', '', '', '');
  rowSub.push('P', 'F', 'R', 'L', '%');
  merges.push({ s: { r: 3, c: colIniRes }, e: { r: 3, c: totalColumnas - 1 } });

  wsData.push(rowGrupo, rowSub);

  ests.forEach((est, idx) => {
    let p = 0, f = 0, r = 0, l = 0;
    const celdasFecha = fechasUnicas.map(fec => {
      const reg = asisPeriodo.find(a => a.ID_EST === est.ID_EST && a.FECHA === fec);
      const st = reg ? reg.ESTADO : '—';
      if (st === 'P') p++;
      else if (st === 'F') f++;
      else if (st === 'R') r++;
      else if (st === 'L') l++;
      return st;
    });
    const tot = fechasUnicas.length;
    const pct = tot > 0 ? Math.round(((p + r + l) / tot) * 100) : 100;
    wsData.push([idx + 1, String(est.APELLIDOS_NOMBRES ?? ''), ...celdasFecha, p, f, r, l, `${pct}%`]);
  });

  const idxFinEstudiantes = wsData.length - 1;

  // Firmas al pie del Excel
  wsData.push([]);
  wsData.push([]);
  const idxFilaLineaFirma = wsData.length;
  const filaLineaFirma = new Array(totalColumnas).fill('');
  const filaCargoFirma = new Array(totalColumnas).fill('');

  const colFinIzq = Math.max(2, Math.floor(totalColumnas * 0.42));
  const colIniDer = Math.min(totalColumnas - 2, Math.floor(totalColumnas * 0.58));

  filaLineaFirma[1] = `_____________________________\n${docente}`;
  filaCargoFirma[1] = 'FIRMA DEL DOCENTE';

  filaLineaFirma[colIniDer] = '_____________________________\nV° B° DIRECCIÓN';
  filaCargoFirma[colIniDer] = 'SELLO Y FIRMA';

  wsData.push(filaLineaFirma, filaCargoFirma);

  merges.push({ s: { r: idxFilaLineaFirma, c: 1 }, e: { r: idxFilaLineaFirma, c: colFinIzq } });
  merges.push({ s: { r: idxFilaLineaFirma + 1, c: 1 }, e: { r: idxFilaLineaFirma + 1, c: colFinIzq } });
  merges.push({ s: { r: idxFilaLineaFirma, c: colIniDer }, e: { r: idxFilaLineaFirma, c: totalColumnas - 1 } });
  merges.push({ s: { r: idxFilaLineaFirma + 1, c: colIniDer }, e: { r: idxFilaLineaFirma + 1, c: totalColumnas - 1 } });

  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!merges'] = merges;
  ws['!HeaderFooter'] = { oddFooter: `&L&8Exportado: ${fechaHoraExport}&R&8&P/&N` };

  const totalFilas = wsData.length;
  for (let r = 0; r < totalFilas; r++) {
    for (let c = 0; c < totalColumnas; c++) {
      const ref = XLSX.utils.encode_cell({ r, c });
      if (!ws[ref]) ws[ref] = { t: 's', v: '' };

      if (r === 0) ws[ref].s = estiloTituloBanner;
      else if (r === 1) ws[ref].s = estiloMetaBanner;
      else if (r === 3 || r === 4) {
        if (c === 0 || c === 1 || r === 3) ws[ref].s = estiloHeadGrisOscuro;
        else if (c >= 2 && c < colIniRes) ws[ref].s = estiloHeadFechaVertical;
        else ws[ref].s = estiloHeadResumen;
      } else if (r >= 5 && r <= idxFinEstudiantes) {
        const val = ws[ref].v;
        const esResumen = c >= colIniRes;
        const esPct = c === totalColumnas - 1;
        const esFalta = c >= 2 && c < colIniRes && val === 'F';

        ws[ref].s = {
          font: {
            name: 'Calibri',
            sz: 9.5,
            bold: c === 0 || esResumen || esFalta,
            color: { rgb: val === '—' ? '94A3B8' : '0F172A' }
          },
          fill: {
            fgColor: {
              rgb: esPct ? 'E2E8F0' : (esResumen || esFalta ? 'F1F5F9' : 'FFFFFF')
            }
          },
          alignment: { horizontal: c === 1 ? 'left' : 'center', vertical: 'center' },
          border: bordeFino
        };
      } else if (r === idxFilaLineaFirma) {
        ws[ref].s = {
          font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: '0F172A' } },
          alignment: { horizontal: 'center', vertical: 'bottom', wrapText: true }
        };
      } else if (r === idxFilaLineaFirma + 1) {
        ws[ref].s = {
          font: { name: 'Calibri', sz: 8, bold: false, color: { rgb: '475569' } },
          alignment: { horizontal: 'center', vertical: 'top' }
        };
      }
    }
  }

  const colsWidth = [{ wch: 4.5 }, { wch: 36 }];
  for (let i = 0; i < numFechas; i++) colsWidth.push({ wch: 4.2 });
  colsWidth.push({ wch: 5 }, { wch: 5 }, { wch: 5 }, { wch: 5 }, { wch: 7.5 });
  ws['!cols'] = colsWidth;

  const rowsHeight = [{ hpt: 22 }, { hpt: 20 }, { hpt: 6 }, { hpt: 15 }, { hpt: 44 }];
  for (let r = 5; r <= idxFinEstudiantes; r++) rowsHeight.push({ hpt: 17 });
  rowsHeight.push({ hpt: 12 }, { hpt: 12 }, { hpt: 28 }, { hpt: 15 });
  ws['!rows'] = rowsHeight;

  XLSX.utils.book_append_sheet(wb, ws, 'Asistencia');
  XLSX.writeFile(wb, `Asistencia_${curso.CURSO}_${periodo.NOMBRE}.xlsx`);
}

// ============================================================================
// 5. EXPORTAR FICHA INDIVIDUAL PDF
// ============================================================================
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

  doc.save(`Ficha_${String(est.APELLIDOS_NOMBRES ?? '').replace(/\s+/g, '_')}.pdf`);
}
