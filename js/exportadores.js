// ============================================================================
// 6. EXPORTAR PDF — CENTRALIZADOR DE NOTAS (MÓDULO ASESORÍA)
// ============================================================================
export function exportarCentralizadorAsesorPDF(db, idCol, idCur, { colsArea, mostrarCuadroHonor, datos }) {
  if (!window.jspdf) return alert('Librería jsPDF no disponible.');
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idCol);
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  if (!colegio || !curso) return;

  const areas = datos.areasTodas || [];
  const docente = obtenerNombreDocente();
  const fechaHoraExport = obtenerFechaHoraExportacion();
  const gestion = textoMayus(colegio.GESTION || new Date().getFullYear());
  const { jsPDF } = window.jspdf;

  // Hoja Oficio apaisada (330 x 216 mm) para alojar la sábana + el cuadro lateral de Mejores Promedios
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [330, 216]
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 6;
  const marginBottom = 13;
  const anchoTotalHoja = pageWidth - marginX * 2;

  const tienePanelLateral = Boolean(mostrarCuadroHonor && datos.mejoresPromedios.length > 0);
  const anchoPanelLateral = tienePanelLateral ? 72 : 0;
  const gapPanel = tienePanelLateral ? 3 : 0;
  const anchoTablaCentral = anchoTotalHoja - anchoPanelLateral - gapPanel;

  const etiquetaFiltro = colsArea.map(c => (c === 'pa' ? 'ANUAL' : c.toUpperCase())).join(' + ');
  dibujarBannerInstitucionalPDF(
    doc,
    `CENTRALIZADOR DE NOTAS (${etiquetaFiltro})`,
    colegio,
    { CURSO: curso.CURSO, AREA: 'SECUNDARIA COMUNITARIA PRODUCTIVA' },
    { NOMBRE: etiquetaFiltro },
    docente,
    marginX,
    anchoTotalHoja
  );

  const head1 = [
    { content: 'N°', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
    { content: 'APELLIDOS Y NOMBRES', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
    { content: 'CÓDIGO\nRUDE', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fontSize: 5 } },
    { content: 'G', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } }
  ];
  const head2 = [];

  areas.forEach(a => {
    head1.push({
      content: textoMayus(a.SIGLA),
      colSpan: colsArea.length,
      styles: { halign: 'center', valign: 'middle', fontSize: 6 }
    });
    colsArea.forEach(c => {
      head2.push({
        content: c === 'pa' ? 'PA' : c.toUpperCase(),
        styles: {
          halign: 'center',
          valign: 'middle',
          fontSize: 5,
          fillColor: c === 'pa' ? [203, 213, 225] : [241, 245, 249],
          textColor: [15, 23, 42]
        }
      });
    });
  });

  // Columnas PROM y REP por cada periodo seleccionado
  colsArea.forEach(k => {
    const etq = k === 'pa' ? 'AN' : k.toUpperCase();
    head1.push(
      { content: 'PROM', styles: { halign: 'center', valign: 'middle', fontSize: 4.8 } },
      { content: 'REP', styles: { halign: 'center', valign: 'middle', fontSize: 4.8 } }
    );
    head2.push(
      { content: etq, styles: { halign: 'center', valign: 'middle', fontSize: 4.8, fillColor: [226, 232, 240], textColor: [15, 23, 42] } },
      { content: etq, styles: { halign: 'center', valign: 'middle', fontSize: 4.8, fillColor: [241, 245, 249], textColor: [15, 23, 42] } }
    );
  });

  head1.push({ content: 'OBS', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fontSize: 5.5 } });

  const body = datos.filas.map((f, idx) => {
    const est = f.estudiante;
    const fila = [
      { content: String(idx + 1), styles: { halign: 'center', fontStyle: 'bold' } },
      { content: textoMayus(est.APELLIDOS_NOMBRES), styles: { halign: 'left' } },
      { content: textoMayus(est.RUDE || ''), styles: { halign: 'center', fontSize: 4.6 } },
      { content: textoMayus(est.GENERO || '-'), styles: { halign: 'center' } }
    ];

    areas.forEach(a => {
      const reg = f.porArea[a.ID_AREA_ASESOR] || {};
      colsArea.forEach(c => {
        const val = reg[c];
        const esPA = c === 'pa';
        const reprob = val !== '' && Number(val) < 51;
        fila.push({
          content: val !== '' && val !== undefined ? String(val) : '',
          styles: {
            halign: 'center',
            fontStyle: esPA || reprob ? 'bold' : 'normal',
            fillColor: esPA ? [241, 245, 249] : [255, 255, 255],
            textColor: [15, 23, 42]
          }
        });
      });
    });

    colsArea.forEach(k => {
      const resP = f.resumenPeriodosEst[k] || { prom: '', rep: '' };
      fila.push(
        {
          content: resP.prom !== '' ? String(resP.prom) : '',
          styles: { halign: 'center', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] }
        },
        {
          content: resP.rep !== '' ? String(resP.rep) : '',
          styles: {
            halign: 'center',
            fontStyle: 'bold',
            fillColor: resP.rep !== '' ? [241, 245, 249] : [255, 255, 255],
            textColor: [15, 23, 42]
          }
        }
      );
    });

    fila.push({ content: '', styles: { halign: 'center' } });
    return fila;
  });

  // Fila inferior: PROMEDIOS POR ÁREA
  const filaProm = [
    { content: '', styles: { fillColor: [226, 232, 240] } },
    { content: 'PROMEDIOS POR ÁREA', styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240] } },
    { content: '', styles: { fillColor: [226, 232, 240] } },
    { content: '', styles: { fillColor: [226, 232, 240] } }
  ];
  areas.forEach(a => {
    const pA = datos.promediosPorArea[a.ID_AREA_ASESOR] || {};
    colsArea.forEach(c => {
      filaProm.push({
        content: String(pA[c] ?? '—'),
        styles: { halign: 'center', fontStyle: 'bold', fillColor: c === 'pa' ? [203, 213, 225] : [226, 232, 240] }
      });
    });
  });
  colsArea.forEach(k => {
    filaProm.push(
      { content: String(datos.promediosResumenCurso[k] ?? '—'), styles: { halign: 'center', fontStyle: 'bold', fillColor: [203, 213, 225] } },
      { content: '', styles: { fillColor: [226, 232, 240] } }
    );
  });
  filaProm.push({ content: '', styles: { fillColor: [226, 232, 240] } });
  body.push(filaProm);

  // Distribución proporcional de columnas para que quepa todo sin desbordar
  const totalColsNotas = areas.length * colsArea.length + colsArea.length * 2;
  const wNum = 5.5;
  const wNombre = totalColsNotas > 40 ? 44 : 52;
  const wRude = 18.5;
  const wGen = 4.5;
  const wObs = 10;
  const espacioNotas = Math.max(60, anchoTablaCentral - (wNum + wNombre + wRude + wGen + wObs));
  const wCadaNota = totalColsNotas > 0 ? espacioNotas / totalColsNotas : 5;

  const columnStyles = {
    0: { cellWidth: wNum },
    1: { cellWidth: wNombre },
    2: { cellWidth: wRude },
    3: { cellWidth: wGen }
  };
  for (let i = 0; i < totalColsNotas; i++) {
    columnStyles[4 + i] = { cellWidth: wCadaNota };
  }
  columnStyles[4 + totalColsNotas] = { cellWidth: wObs };

  const startYTabla = 22.8;
  const cantFilas = body.length;
  const padV = cantFilas > 35 ? 0.42 : 0.65;
  const fontBody = totalColsNotas > 40 ? 5.0 : 5.8;

  doc.autoTable({
    startY: startYTabla,
    margin: { left: marginX, right: marginX + anchoPanelLateral + gapPanel, bottom: marginBottom },
    tableWidth: anchoTablaCentral,
    head: [head1, head2],
    body,
    theme: 'grid',
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      cellPadding: { top: 0.6, bottom: 0.6, left: 0.15, right: 0.15 }
    },
    styles: {
      fontSize: fontBody,
      cellPadding: { top: padV, bottom: padV, left: 0.15, right: 0.15 },
      lineColor: [71, 85, 105],
      lineWidth: 0.18,
      valign: 'middle'
    },
    columnStyles
  });

  const finalYTablaPrincipal = doc.lastAutoTable.finalY;

  // Bloque lateral derecho: GESTIÓN, CURSO, PROMEDIO GENERAL DEL CURSO y MEJORES PROMEDIOS
  if (tienePanelLateral) {
    const xPanel = marginX + anchoTablaCentral + gapPanel;
    const centroPanel = xPanel + anchoPanelLateral / 2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`GESTIÓN ${gestion}`, centroPanel, startYTabla + 4, { align: 'center' });
    doc.text(`CURSO: ${textoMayus(curso.CURSO)}`, centroPanel, startYTabla + 8.5, { align: 'center' });

    doc.setFontSize(7.5);
    doc.text(`PROMEDIO GENERAL DEL CURSO: ${datos.promedioGeneralCurso}`, centroPanel, startYTabla + 13.5, { align: 'center' });

    doc.setFontSize(7.2);
    doc.text('MEJORES PROMEDIOS', centroPanel, startYTabla + 19, { align: 'center' });

    doc.autoTable({
      startY: startYTabla + 21,
      margin: { left: xPanel, right: marginX, bottom: marginBottom },
      tableWidth: anchoPanelLateral,
      head: [[
        { content: 'N°', styles: { halign: 'center' } },
        { content: 'APELLIDOS Y NOMBRES', styles: { halign: 'center' } },
        { content: 'P. A.', styles: { halign: 'center' } }
      ]],
      body: datos.mejoresPromedios.map((m, i) => [
        { content: String(i + 1), styles: { halign: 'center', fontStyle: 'bold' } },
        { content: textoMayus(m.estudiante.APELLIDOS_NOMBRES), styles: { halign: 'left' } },
        { content: Number(m.promGeneral).toFixed(2).replace('.', ','), styles: { halign: 'center', fontStyle: 'bold' } }
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontSize: 5.8,
        fontStyle: 'bold',
        cellPadding: { top: 0.7, bottom: 0.7, left: 0.3, right: 0.3 }
      },
      styles: {
        fontSize: 5.4,
        cellPadding: { top: 0.65, bottom: 0.65, left: 0.35, right: 0.35 },
        lineColor: [71, 85, 105],
        lineWidth: 0.18,
        valign: 'middle'
      },
      columnStyles: {
        0: { cellWidth: 6.5 },
        1: { cellWidth: anchoPanelLateral - 18.5 },
        2: { cellWidth: 12 }
      }
    });

    if (doc.lastAutoTable.finalY > finalYTablaPrincipal) {
      doc.lastAutoTable.finalY = doc.lastAutoTable.finalY;
    } else {
      doc.lastAutoTable.finalY = finalYTablaPrincipal;
    }
  }

  dibujarFirmasYPiePDF(doc, docente, fechaHoraExport, marginX, marginBottom, anchoTotalHoja);
  doc.save(`Centralizador_${textoMayus(curso.CURSO).replace(/\s+/g, '_')}_${gestion}.pdf`);
}
