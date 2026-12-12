import { obtenerDBLocal } from './storage.js';
import { calcularRendimientoPeriodo } from './calculos.js';

let fichaActualDocente = null;
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function obtenerNombreDocente() {
  return localStorage.getItem('reg_pedagogico_nombre_docente') || 'DANIEL MAURICIO DELGADO CAMARGO';
}

function mayus(val) {
  return String(val ?? '').trim().toUpperCase();
}

function formatearFechaCorta(iso) {
  if (!iso || iso.length < 10) return String(iso ?? '');
  const dia = Number(iso.slice(8, 10));
  const mesIdx = Number(iso.slice(5, 7)) - 1;
  return `${dia}-${MESES_CORTOS[mesIdx] || iso.slice(5, 7)}`;
}

function obtenerFechaHoraActual() {
  const ahora = new Date();
  const dd = String(ahora.getDate()).padStart(2, '0');
  const mm = String(ahora.getMonth() + 1).padStart(2, '0');
  const yyyy = ahora.getFullYear();
  const hh = String(ahora.getHours()).padStart(2, '0');
  const min = String(ahora.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function calcularCodigoVerificacion(ficha, fechaHora) {
  const base = `${ficha.colegioNombre}|${ficha.estudiante}|${ficha.ci}|${ficha.cursoNombre}|${ficha.promedioAnual}|${fechaHora}|REG2027`;
  let h1 = 5381;
  let h2 = 52711;
  for (let i = 0; i < base.length; i++) {
    const ch = base.charCodeAt(i);
    h1 = ((h1 << 5) + h1) ^ ch;
    h2 = ((h2 << 5) + h2) ^ (ch * 7);
  }
  const hex1 = (h1 >>> 0).toString(16).toUpperCase().padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).toUpperCase().padStart(6, '0');
  return `CP-${hex1.slice(0, 4)}-${hex2.slice(0, 4)}`;
}

function codificarBase64Url(obj) {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generarDataUrlQR(texto) {
  if (typeof window.qrcode !== 'function') return null;
  const qr = window.qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  return qr.createDataURL(4, 2);
}

export function inicializarModuloRendimiento() {
  asignarEventosRendimiento();
  refrescarFiltrosRendimiento();
}

export function refrescarFiltrosRendimiento() {
  const db = obtenerDBLocal();
  const selCol = document.getElementById('rendSelectColegio');
  const colActual = selCol.value;

  selCol.innerHTML = db.colegios.length
    ? db.colegios.map(c => `<option value="${c.ID_COLEGIO}">${c.NOMBRE} (${c.GESTION})</option>`).join('')
    : '<option value="">-- Sin colegios --</option>';

  if (colActual && db.colegios.some(c => c.ID_COLEGIO === colActual)) {
    selCol.value = colActual;
  }
  actualizarCursosRendimiento();
}

function actualizarCursosRendimiento() {
  const db = obtenerDBLocal();
  const idCol = document.getElementById('rendSelectColegio').value;
  const selCur = document.getElementById('rendSelectCurso');
  const curActual = selCur.value;

  const cursos = db.cursos.filter(c => c.ID_COLEGIO === idCol);
  selCur.innerHTML = cursos.length
    ? cursos.map(c => `<option value="${c.ID_CURSO}">${c.CURSO} — ${c.AREA}</option>`).join('')
    : '<option value="">-- Sin cursos --</option>';

  if (curActual && cursos.some(c => c.ID_CURSO === curActual)) {
    selCur.value = curActual;
  }
  actualizarEstudiantesRendimiento();
}

function actualizarEstudiantesRendimiento() {
  const db = obtenerDBLocal();
  const idCur = document.getElementById('rendSelectCurso').value;
  const selEst = document.getElementById('rendSelectEstudiante');
  const estActual = selEst.value;

  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  selEst.innerHTML = estudiantes.length
    ? estudiantes.map(e => `<option value="${e.ID_EST}">${e.APELLIDOS_NOMBRES}</option>`).join('')
    : '<option value="">-- Sin estudiantes --</option>';

  if (estActual && estudiantes.some(e => e.ID_EST === estActual)) {
    selEst.value = estActual;
  }
  renderizarFichaDocente();
}

function construirDatosFichaLocal(db, idCol, idCur, idEst) {
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idCol);
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const est = db.estudiantes.find(e => e.ID_EST === idEst);
  if (!colegio || !curso || !est) return null;

  const hoy = new Date().toISOString().split('T')[0];
  const periodos = db.periodos.filter(p => p.ID_COLEGIO === idCol);
  const asisCursoEst = db.asistencia.filter(a => a.ID_EST === idEst && a.ID_CURSO === idCur && a.ESTADO);

  const boletinPeriodos = periodos.map(per => {
    const calc = calcularRendimientoPeriodo(db, idCol, idCur, per.ID_PERIODO);
    const resEst = calc.resultadosEstudiantes.find(r => r.estudiante.ID_EST === idEst);
    const enDesarrollo = Boolean(per.FECHA_INICIO && per.FECHA_FIN && hoy >= per.FECHA_INICIO && hoy <= per.FECHA_FIN);

    const dimensiones = calc.dimensiones.map(d => {
      const escala = d.MODO_EVALUACION === 'PONDERADO_100' ? 100 : Number(d.PUNTAJE_MAX);
      const actsDim = calc.actividadesPeriodo
        .filter(a => a.ID_DIM === d.ID_DIM)
        .map(a => {
          const val = calc.mapaNotas.get(`${idEst}__${a.ID_ACT}`);
          return {
            titulo: mayus(a.TITULO),
            nota: val !== undefined ? Number(val) : null,
            max: escala
          };
        });

      return {
        nombre: mayus(d.NOMBRE),
        puntajeMax: Number(d.PUNTAJE_MAX),
        nota: resEst?.detalleDimensiones[d.ID_DIM] ?? 0,
        extra: d.ES_EXTRACURRICULAR === 'SI',
        actividades: actsDim
      };
    });

    const actividadesExtra = calc.actividadesPeriodo
      .filter(a => a.ID_DIM === 'EXTRA_CURSO')
      .map(a => {
        const val = calc.mapaNotas.get(`${idEst}__${a.ID_ACT}`);
        return {
          titulo: mayus(a.TITULO),
          nota: val !== undefined ? Number(val) : null
        };
      })
      .filter(x => x.nota !== null && x.nota > 0);

    // Asistencia detallada del trimestre
    const regsPer = asisCursoEst
      .filter(a => a.FECHA >= per.FECHA_INICIO && a.FECHA <= per.FECHA_FIN)
      .sort((a, b) => String(a.FECHA).localeCompare(String(b.FECHA)));

    let pPer = 0, fPer = 0, rPer = 0, lPer = 0;
    const fechasDetalle = regsPer.map(reg => {
      if (reg.ESTADO === 'P') pPer++;
      else if (reg.ESTADO === 'F') fPer++;
      else if (reg.ESTADO === 'R') rPer++;
      else if (reg.ESTADO === 'L') lPer++;
      return {
        fechaIso: reg.FECHA,
        fechaCorta: formatearFechaCorta(reg.FECHA),
        estado: reg.ESTADO
      };
    });
    const totPer = regsPer.length;
    const pctPer = totPer > 0 ? Math.round(((pPer + rPer + lPer) / totPer) * 100) : 100;

    return {
      idPeriodo: per.ID_PERIODO,
      periodo: mayus(per.NOMBRE),
      fechaInicio: per.FECHA_INICIO || '',
      fechaFin: per.FECHA_FIN || '',
      enDesarrollo,
      dimensiones,
      actividadesExtra,
      extracurricular: resEst?.sumaExtracurricular ?? 0,
      notaFinal: resEst?.notaFinalPeriodo ?? 0,
      asistenciaPeriodo: {
        totalDias: totPer,
        p: pPer,
        f: fPer,
        r: rPer,
        l: lPer,
        pct: pctPer,
        fechas: fechasDetalle
      }
    };
  });

  const sumaAnual = boletinPeriodos.reduce((acc, b) => acc + b.notaFinal, 0);
  const promedioAnual = boletinPeriodos.length > 0 ? Math.round(sumaAnual / boletinPeriodos.length) : 0;

  let p = 0, f = 0, r = 0, l = 0;
  asisCursoEst.forEach(a => {
    if (a.ESTADO === 'P') p++;
    else if (a.ESTADO === 'F') f++;
    else if (a.ESTADO === 'R') r++;
    else if (a.ESTADO === 'L') l++;
  });
  const totalDias = asisCursoEst.length;
  const pctAsistencia = totalDias > 0 ? Math.round(((p + r + l) / totalDias) * 100) : 100;

  const comportamiento = db.comportamiento
    .filter(c => c.ID_EST === idEst && c.ID_CURSO === idCur)
    .sort((a, b) => String(b.FECHA).localeCompare(String(a.FECHA)));

  const periodoActivo = boletinPeriodos.find(b => b.enDesarrollo);

  return {
    colegio: `${mayus(colegio.NOMBRE)} (${colegio.GESTION})`,
    colegioNombre: mayus(colegio.NOMBRE),
    gestion: String(colegio.GESTION ?? ''),
    curso: `${mayus(curso.CURSO)} — ${mayus(curso.AREA)}`,
    cursoNombre: mayus(curso.CURSO),
    areaNombre: mayus(curso.AREA),
    docente: obtenerNombreDocente(),
    estudiante: mayus(est.APELLIDOS_NOMBRES),
    ci: est.CI || 'S/N',
    periodoEnDesarrollo: periodoActivo ? periodoActivo.periodo : null,
    boletinPeriodos,
    promedioAnual,
    asistencia: { totalDias, p, f, r, l, pctAsistencia },
    comportamiento
  };
}

export function generarHtmlBoletinIndividual(ficha) {
  const filasNotas = ficha.boletinPeriodos.map(b => {
    const bloquesDims = b.dimensiones.map(d => {
      const listaActs = (d.actividades || []).length
        ? d.actividades.map(a => {
            const valTxt = a.nota !== null ? a.nota : '—';
            const bajo51 = a.nota !== null && a.max > 0 && (a.nota / a.max) < 0.51;
            return `<span class="inline-block bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5 text-[10px] mr-1 mb-1 ${bajo51 ? 'text-rose-600 font-bold' : 'text-slate-700'}">${a.titulo}: <strong>${valTxt}</strong>/${a.max}</span>`;
          }).join('')
        : '<span class="text-[10px] text-slate-400 italic">Sin criterios</span>';

      return `
        <div class="mb-1.5 last:mb-0">
          <div class="text-[11px] font-extrabold text-indigo-950">
            ${d.nombre}: <span class="text-indigo-700">${d.nota}/${d.puntajeMax}</span>
          </div>
          <div class="mt-0.5 pl-2 flex flex-wrap">${listaActs}</div>
        </div>
      `;
    }).join('');

    const bloqueExtra = (b.actividadesExtra && b.actividadesExtra.length > 0) || b.extracurricular > 0
      ? `
        <div class="mt-1.5 pt-1 border-t border-amber-200">
          <div class="text-[11px] font-extrabold text-amber-800">
            EXTRA: +${b.extracurricular} pts
          </div>
          <div class="mt-0.5 pl-2 flex flex-wrap">
            ${(b.actividadesExtra || []).map(ex => `<span class="inline-block bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 text-[10px] text-amber-900 mr-1 mb-1">${ex.titulo}: <strong>+${ex.nota}</strong></span>`).join('')}
          </div>
        </div>
      `
      : '';

    const badgeEstadoPeriodo = b.enDesarrollo
      ? '<span class="mt-1 inline-block bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full text-[9px] font-black uppercase">EN DESARROLLO</span>'
      : '';

    const badgeNota = b.notaFinal === 50
      ? 'bg-amber-200 text-amber-950 border-amber-400'
      : (b.notaFinal >= 51
          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
          : 'bg-rose-100 text-rose-900 border-rose-300');

    return `
      <tr class="border-b border-slate-200 align-top">
        <td class="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap">
          <div>${b.periodo}</div>
          ${badgeEstadoPeriodo}
        </td>
        <td class="py-2.5 px-3 text-slate-600">
          ${bloquesDims || 'Sin dimensiones'}
          ${bloqueExtra}
        </td>
        <td class="py-2.5 px-3 text-right align-middle">
          <span class="border px-2.5 py-1 rounded-lg font-black text-xs ${badgeNota}">${b.notaFinal}</span>
        </td>
      </tr>
    `;
  }).join('');

  // Asistencia por trimestre con fechas
  const bloquesAsisTrimestre = ficha.boletinPeriodos
    .filter(b => b.asistenciaPeriodo)
    .map(b => {
      const ap = b.asistenciaPeriodo;
      const pillsFechas = ap.fechas.length
        ? ap.fechas.map(fc => {
            const clsEst = fc.estado === 'P'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : (fc.estado === 'F'
                  ? 'bg-rose-50 text-rose-700 border-rose-200 font-black'
                  : (fc.estado === 'R'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-sky-50 text-sky-800 border-sky-200'));
            return `<span class="inline-block border rounded px-1.5 py-0.5 text-[10px] font-mono ${clsEst}">${fc.fechaCorta}: <strong>${fc.estado}</strong></span>`;
          }).join(' ')
        : '<span class="text-[10px] text-slate-400 italic">Sin llamadas registradas en este periodo.</span>';

      return `
        <div class="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
          <div class="flex flex-wrap items-center justify-between gap-1">
            <div class="flex items-center gap-1.5">
              <strong class="text-slate-800 text-[11px]">${b.periodo}</strong>
              ${b.enDesarrollo ? '<span class="bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.2 rounded text-[9px] font-black">EN DESARROLLO</span>' : ''}
            </div>
            <span class="text-[10px] font-bold text-slate-600">
              P:${ap.p} • F:${ap.f} • R:${ap.r} • L:${ap.l} — <strong class="text-slate-900">${ap.pct}%</strong>
            </span>
          </div>
          <div class="flex flex-wrap gap-1">${pillsFechas}</div>
        </div>
      `;
    }).join('');

  const filasComp = ficha.comportamiento.length
    ? ficha.comportamiento.map(c => `
      <div class="p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
        <div class="flex items-center justify-between">
          <strong class="text-slate-800">${c.TIPO}</strong>
          <span class="font-mono text-[11px] text-slate-500">${c.FECHA}</span>
        </div>
        <p class="text-slate-600 mt-0.5">${c.DETALLE}</p>
      </div>
    `).join('')
    : '<p class="text-xs text-slate-400 italic">Sin observaciones disciplinarias registradas.</p>';

  return `
    <div class="space-y-4 text-xs">
      <!-- Encabezado Estudiante -->
      <div class="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-[11px] font-bold text-indigo-700 uppercase">${ficha.colegio}</p>
          <h3 class="text-base font-black text-slate-900">${ficha.estudiante}</h3>
          <p class="text-slate-600 font-semibold">${ficha.curso} • CI: ${ficha.ci}</p>
          ${ficha.periodoEnDesarrollo ? `<p class="mt-1 inline-block bg-amber-100 text-amber-950 border border-amber-300 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold">📌 Periodo vigente: ${ficha.periodoEnDesarrollo} (EN DESARROLLO)</p>` : ''}
        </div>
        <div class="text-right bg-white border border-slate-200 px-4 py-2 rounded-xl">
          <span class="block text-[10px] font-bold uppercase text-slate-500">Promedio Anual</span>
          <span class="text-xl font-black ${ficha.promedioAnual >= 51 ? 'text-emerald-700' : 'text-rose-600'}">${ficha.promedioAnual} pts</span>
        </div>
      </div>

      <!-- Tabla Calificaciones Detalladas -->
      <div class="border border-slate-200 rounded-2xl overflow-hidden">
        <div class="bg-indigo-950 text-white px-3 py-2 font-extrabold uppercase text-[11px]">Rendimiento Académico Detallado por Periodo</div>
        <table class="w-full text-left">
          <thead class="bg-slate-100 text-slate-600">
            <tr>
              <th class="py-2 px-3">Periodo</th>
              <th class="py-2 px-3">Desglose de Actividades y Dimensiones</th>
              <th class="py-2 px-3 text-right">Nota</th>
            </tr>
          </thead>
          <tbody>${filasNotas || '<tr><td colspan="3" class="p-4 text-center text-slate-400">Sin periodos configurados.</td></tr>'}</tbody>
        </table>
      </div>

      <!-- Asistencia por Trimestre y Comportamiento -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div class="lg:col-span-7 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
          <div class="flex items-center justify-between">
            <h4 class="font-extrabold uppercase text-[11px] text-slate-700">Asistencia por Trimestre (${ficha.asistencia.totalDias} clases totales)</h4>
            <span class="bg-slate-100 border border-slate-300 px-2 py-0.5 rounded-md font-black text-[11px] text-slate-900">Global: ${ficha.asistencia.pctAsistencia}%</span>
          </div>
          <div class="grid grid-cols-5 gap-1.5 text-center">
            <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-1.5">
              <span class="block font-black text-emerald-800 text-sm">${ficha.asistencia.p}</span>
              <span class="text-[10px] text-emerald-700 font-bold">Presente</span>
            </div>
            <div class="bg-rose-50 border border-rose-200 rounded-xl p-1.5">
              <span class="block font-black text-rose-800 text-sm">${ficha.asistencia.f}</span>
              <span class="text-[10px] text-rose-700 font-bold">Faltas</span>
            </div>
            <div class="bg-amber-50 border border-amber-200 rounded-xl p-1.5">
              <span class="block font-black text-amber-800 text-sm">${ficha.asistencia.r}</span>
              <span class="text-[10px] text-amber-700 font-bold">Retrasos</span>
            </div>
            <div class="bg-sky-50 border border-sky-200 rounded-xl p-1.5">
              <span class="block font-black text-sky-800 text-sm">${ficha.asistencia.l}</span>
              <span class="text-[10px] text-sky-700 font-bold">Licencias</span>
            </div>
            <div class="bg-slate-100 border border-slate-300 rounded-xl p-1.5">
              <span class="block font-black text-slate-900 text-sm">${ficha.asistencia.pctAsistencia}%</span>
              <span class="text-[10px] text-slate-600 font-bold">Asist.</span>
            </div>
          </div>
          <div class="space-y-2 max-h-60 overflow-y-auto pr-0.5">
            ${bloquesAsisTrimestre}
          </div>
        </div>

        <div class="lg:col-span-5 border border-slate-200 rounded-2xl p-3.5 space-y-2">
          <h4 class="font-extrabold uppercase text-[11px] text-slate-700">Historial de Comportamiento</h4>
          <div class="space-y-1.5 max-h-72 overflow-y-auto">${filasComp}</div>
        </div>
      </div>
    </div>
  `;
}

export function renderizarFichaDocente() {
  const db = obtenerDBLocal();
  const idCol = document.getElementById('rendSelectColegio').value;
  const idCur = document.getElementById('rendSelectCurso').value;
  const idEst = document.getElementById('rendSelectEstudiante').value;
  const contenedor = document.getElementById('contenedorFichaRendimiento');

  fichaActualDocente = construirDatosFichaLocal(db, idCol, idCur, idEst);
  if (!fichaActualDocente) {
    contenedor.innerHTML = '<p class="p-8 text-center text-xs text-slate-400">Seleccione colegio, curso y estudiante.</p>';
    return;
  }

  contenedor.innerHTML = generarHtmlBoletinIndividual(fichaActualDocente);
}

// ============================================================================
// EXPORTAR FICHA INDIVIDUAL PDF — ESTILO INSTITUCIONAL + DETALLE + QR VERIFICACIÓN
// ============================================================================
function exportarFichaEstudiantePDF(ficha) {
  if (!ficha) return alert('Seleccione un estudiante primero.');
  if (!window.jspdf) return alert('Librería jsPDF no disponible.');

  const fechaHoraExport = obtenerFechaHoraActual();
  const codigoVerif = calcularCodigoVerificacion(ficha, fechaHoraExport);

  const payloadQR = {
    v: 1,
    cod: codigoVerif,
    ue: ficha.colegioNombre,
    gest: ficha.gestion,
    est: ficha.estudiante,
    ci: ficha.ci,
    cur: ficha.cursoNombre,
    area: ficha.areaNombre,
    doc: ficha.docente,
    prom: ficha.promedioAnual,
    des: ficha.periodoEnDesarrollo || 'NINGUNO',
    pers: ficha.boletinPeriodos.map(b => ({ p: b.periodo, n: b.notaFinal, d: b.enDesarrollo ? 1 : 0 })),
    asis: `${ficha.asistencia.pctAsistencia}% (${ficha.asistencia.p}P/${ficha.asistencia.f}F/${ficha.asistencia.r}R/${ficha.asistencia.l}L)`,
    emit: fechaHoraExport
  };

  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const urlVerificacion = `${baseUrl}?verificar=${codificarBase64Url(payloadQR)}`;
  const qrDataUrl = generarDataUrlQR(urlVerificacion);

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 9;
  const marginBottom = 13;
  const anchoUtil = pageWidth - marginX * 2;

  // --- ENCABEZADO SUPERIOR BICROMÁTICO CON CÁPSULAS (MISMO ESTILO QUE SÁBANA) ---
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(100, 116, 139);
  doc.roundedRect(marginX, 6, anchoUtil, 21.5, 1.8, 1.8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('INFORME PEDAGÓGICO INDIVIDUAL DEL ESTUDIANTE', pageWidth / 2, 10.8, { align: 'center' });

  const dibujarFilaCapsulas = (listaCaps, yCap) => {
    let fontC = 6.2;
    let gapC = 1.6;
    doc.setFontSize(fontC);
    let anchos = listaCaps.map(c => doc.getTextWidth(`${c.k} ${c.v}`) + 3.2);
    let totalW = anchos.reduce((a, b) => a + b, 0) + gapC * (listaCaps.length - 1);

    if (totalW > anchoUtil - 4) {
      fontC = 5.4;
      gapC = 1.2;
      doc.setFontSize(fontC);
      anchos = listaCaps.map(c => doc.getTextWidth(`${c.k} ${c.v}`) + 2.4);
      totalW = anchos.reduce((a, b) => a + b, 0) + gapC * (listaCaps.length - 1);
    }

    let curX = (pageWidth - totalW) / 2;
    listaCaps.forEach((cap, idx) => {
      const w = anchos[idx];
      const pad = fontC < 6 ? 1.2 : 1.6;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(148, 163, 184);
      doc.roundedRect(curX, yCap, w, 4.8, 1.2, 1.2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      const wK = doc.getTextWidth(cap.k + ' ');
      doc.text(cap.k, curX + pad, yCap + 3.3);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(cap.v, curX + pad + wK, yCap + 3.3);

      curX += w + gapC;
    });
  };

  dibujarFilaCapsulas([
    { k: 'U.E.:', v: ficha.colegioNombre },
    { k: 'Docente:', v: ficha.docente },
    { k: 'Gestión:', v: ficha.gestion }
  ], 13.4);

  dibujarFilaCapsulas([
    { k: 'Estudiante:', v: ficha.estudiante },
    { k: 'CI:', v: ficha.ci },
    { k: 'Curso:', v: `${ficha.cursoNombre} (${ficha.areaNombre})` },
    { k: 'Prom. Anual:', v: `${ficha.promedioAnual} pts` }
  ], 19.6);

  let cursorY = 30.2;

  // --- FRANJA DE ESTADO DE TRIMESTRE EN DESARROLLO ---
  if (ficha.periodoEnDesarrollo) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(100, 116, 139);
    doc.roundedRect(marginX, cursorY, anchoUtil, 5.4, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `ESTADO DEL REGISTRO: ${ficha.periodoEnDesarrollo} SE ENCUENTRA ACTUALMENTE EN DESARROLLO (NOTAS PARCIALES SUJETAS A ACTUALIZACIÓN)`,
      pageWidth / 2,
      cursorY + 3.6,
      { align: 'center' }
    );
    cursorY += 7.2;
  }

  // --- TABLA 1: RENDIMIENTO ACADÉMICO DETALLADO POR PERIODO ---
  const bodyNotas = ficha.boletinPeriodos.map(b => {
    const tituloPer = b.enDesarrollo ? `${b.periodo}\n(EN DESARROLLO)` : b.periodo;

    const lineasDetalle = b.dimensiones.map(d => {
      const actsTxt = (d.actividades || []).length
        ? d.actividades.map(a => `${a.titulo}: ${a.nota !== null ? a.nota : '—'}/${a.max}`).join('  |  ')
        : 'Sin actividades registradas';
      return `${d.nombre} (${d.nota}/${d.puntajeMax}): ${actsTxt}`;
    });

    if ((b.actividadesExtra && b.actividadesExtra.length > 0) || b.extracurricular > 0) {
      const extrasTxt = (b.actividadesExtra || []).map(ex => `${ex.titulo}: +${ex.nota}`).join('  |  ');
      lineasDetalle.push(`EXTRA (+${b.extracurricular} pts): ${extrasTxt || '—'}`);
    }

    const estadoNota = b.enDesarrollo
      ? `${b.notaFinal} pts\n(PARCIAL)`
      : `${b.notaFinal} pts\n(${b.notaFinal >= 51 ? 'APROBADO' : 'REPROBADO'})`;

    return [
      {
        content: tituloPer,
        styles: {
          halign: 'center',
          fontStyle: 'bold',
          fillColor: b.enDesarrollo ? [241, 245, 249] : [255, 255, 255],
          textColor: [15, 23, 42]
        }
      },
      {
        content: lineasDetalle.join('\n'),
        styles: { halign: 'left', textColor: [15, 23, 42] }
      },
      {
        content: estadoNota,
        styles: {
          halign: 'center',
          fontStyle: 'bold',
          fillColor: [226, 232, 240],
          textColor: [15, 23, 42]
        }
      }
    ];
  });

  doc.autoTable({
    startY: cursorY,
    margin: { left: marginX, right: marginX, bottom: marginBottom },
    tableWidth: anchoUtil,
    head: [[
      { content: '1. RENDIMIENTO ACADÉMICO DETALLADO POR PERIODO Y ACTIVIDADES', colSpan: 3, styles: { halign: 'left', fillColor: [226, 232, 240], textColor: [15, 23, 42], fontSize: 7.4 } }
    ], [
      { content: 'PERIODO', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: 'DESGLOSE DE DIMENSIONES, CRITERIOS EVALUADOS Y EXTRA', styles: { halign: 'left', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: 'NOTA', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] } }
    ]],
    body: bodyNotas,
    theme: 'grid',
    styles: {
      fontSize: 6.7,
      cellPadding: { top: 1.3, bottom: 1.3, left: 1.5, right: 1.5 },
      lineColor: [71, 85, 105],
      lineWidth: 0.2,
      valign: 'middle'
    },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: anchoUtil - 50 },
      2: { cellWidth: 22 }
    }
  });

  // --- TABLA 2: ASISTENCIA DETALLADA POR TRIMESTRE (CON FECHAS) ---
  const bodyAsis = ficha.boletinPeriodos.map(b => {
    const ap = b.asistenciaPeriodo;
    const tituloPer = b.enDesarrollo ? `${b.periodo}\n(EN DESARROLLO)` : b.periodo;
    const fechasStr = ap.fechas.length
      ? ap.fechas.map(fc => `${fc.fechaCorta}:${fc.estado}`).join('  ')
      : 'Sin llamadas de lista registradas en este periodo';

    return [
      { content: tituloPer, styles: { halign: 'center', fontStyle: 'bold', textColor: [15, 23, 42] } },
      { content: fechasStr, styles: { halign: 'left', textColor: [30, 41, 59] } },
      { content: String(ap.p), styles: { halign: 'center', fontStyle: 'bold' } },
      { content: String(ap.f), styles: { halign: 'center', fontStyle: 'bold' } },
      { content: String(ap.r), styles: { halign: 'center', fontStyle: 'bold' } },
      { content: String(ap.l), styles: { halign: 'center', fontStyle: 'bold' } },
      { content: `${ap.pct}%`, styles: { halign: 'center', fontStyle: 'bold', fillColor: [226, 232, 240] } }
    ];
  });

  // Fila total acumulado anual de asistencia
  bodyAsis.push([
    { content: 'TOTAL ANUAL', styles: { halign: 'center', fontStyle: 'bold', fillColor: [226, 232, 240] } },
    { content: `Consolidado general (${ficha.asistencia.totalDias} clases registradas) — P: Presente, F: Falta, R: Retraso, L: Licencia`, styles: { halign: 'left', fontStyle: 'bold', fillColor: [248, 250, 252] } },
    { content: String(ficha.asistencia.p), styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252] } },
    { content: String(ficha.asistencia.f), styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252] } },
    { content: String(ficha.asistencia.r), styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252] } },
    { content: String(ficha.asistencia.l), styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252] } },
    { content: `${ficha.asistencia.pctAsistencia}%`, styles: { halign: 'center', fontStyle: 'bold', fillColor: [226, 232, 240] } }
  ]);

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 3.5,
    margin: { left: marginX, right: marginX, bottom: marginBottom },
    tableWidth: anchoUtil,
    head: [[
      { content: '2. CONTROL DE ASISTENCIA DETALLADO POR TRIMESTRE Y FECHAS', colSpan: 7, styles: { halign: 'left', fillColor: [226, 232, 240], textColor: [15, 23, 42], fontSize: 7.4 } }
    ], [
      { content: 'PERIODO', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: 'REGISTRO POR FECHAS', styles: { halign: 'left', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: 'P', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: 'F', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: 'R', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: 'L', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: '%', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] } }
    ]],
    body: bodyAsis,
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: { top: 1.1, bottom: 1.1, left: 1.2, right: 1.2 },
      lineColor: [71, 85, 105],
      lineWidth: 0.2,
      valign: 'middle'
    },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: anchoUtil - 65 },
      2: { cellWidth: 6.5 },
      3: { cellWidth: 6.5 },
      4: { cellWidth: 6.5 },
      5: { cellWidth: 6.5 },
      6: { cellWidth: 11 }
    }
  });

  // --- TABLA 3: HISTORIAL DE COMPORTAMIENTO ---
  const bodyComp = ficha.comportamiento.length
    ? ficha.comportamiento.map(c => [
        { content: String(c.FECHA ?? ''), styles: { halign: 'center', fontStyle: 'bold' } },
        { content: String(c.TIPO ?? ''), styles: { halign: 'left', fontStyle: 'bold' } },
        { content: String(c.DETALLE ?? ''), styles: { halign: 'left' } }
      ])
    : [[
        { content: '—', styles: { halign: 'center' } },
        { content: 'SIN NOVEDADES', styles: { halign: 'left', fontStyle: 'bold' } },
        { content: 'No se registran observaciones disciplinarias en el periodo.', styles: { halign: 'left' } }
      ]];

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 3.5,
    margin: { left: marginX, right: marginX, bottom: marginBottom },
    tableWidth: anchoUtil,
    head: [[
      { content: '3. HISTORIAL DE COMPORTAMIENTO Y SEGUIMIENTO', colSpan: 3, styles: { halign: 'left', fillColor: [226, 232, 240], textColor: [15, 23, 42], fontSize: 7.4 } }
    ], [
      { content: 'FECHA', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: 'TIPO DE REPORTE', styles: { halign: 'left', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: 'DESCRIPCIÓN / DETALLE', styles: { halign: 'left', fillColor: [241, 245, 249], textColor: [15, 23, 42] } }
    ]],
    body: bodyComp,
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: { top: 1.1, bottom: 1.1, left: 1.2, right: 1.2 },
      lineColor: [71, 85, 105],
      lineWidth: 0.2,
      valign: 'middle'
    },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 38 },
      2: { cellWidth: anchoUtil - 60 }
    }
  });

  // --- BLOQUE DE VERIFICACIÓN CON CÓDIGO QR (EN LUGAR DE FIRMAS) ---
  let finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY : 50;
  const altoBloqueQR = 27;

  if (finalY + altoBloqueQR + 4 > pageHeight - marginBottom) {
    doc.addPage();
    finalY = 14;
  }

  const boxY = finalY + 4;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(100, 116, 139);
  doc.roundedRect(marginX, boxY, anchoUtil, altoBloqueQR, 1.8, 1.8, 'FD');

  const qrSize = 22;
  const qrX = marginX + 3;
  const qrY = boxY + 2.5;

  if (qrDataUrl) {
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
  } else {
    doc.rect(qrX, qrY, qrSize, qrSize);
    doc.setFontSize(6);
    doc.text('QR', qrX + qrSize / 2, qrY + qrSize / 2, { align: 'center' });
  }

  const textX = qrX + qrSize + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  doc.text('VERIFICACIÓN DIGITAL DE AUTENTICIDAD DEL INFORME', textX, boxY + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(30, 41, 59);
  doc.text(
    'Escanee el código QR con la cámara de su dispositivo móvil para comprobar la veracidad de las calificaciones,',
    textX,
    boxY + 9.8
  );
  doc.text(
    'asistencia y estado académico emitidos directamente desde el Cuaderno Pedagógico Digital del Docente.',
    textX,
    boxY + 13.3
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(15, 23, 42);
  doc.text(`Código de Verificación: ${codigoVerif}   |   Docente: ${ficha.docente}`, textX, boxY + 18.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  doc.setTextColor(71, 85, 105);
  doc.text(`Fecha y hora de emisión: ${fechaHoraExport}   |   Documento validado electrónicamente (sin firma manuscrita)`, textX, boxY + 22.2);

  // --- PIE DE PÁGINA EN TODAS LAS HOJAS (FECHA/HORA + PAGINACIÓN 1/N) ---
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
    doc.text(`Exportado: ${fechaHoraExport}  •  Verif: ${codigoVerif}`, marginX, pieY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`${i}/${totalPaginas}`, pageWidth - marginX, pieY, { align: 'right' });
  }

  doc.save(`Ficha_${ficha.estudiante.replace(/\s+/g, '_')}.pdf`);
}

function asignarEventosRendimiento() {
  document.getElementById('rendSelectColegio').addEventListener('change', actualizarCursosRendimiento);
  document.getElementById('rendSelectCurso').addEventListener('change', actualizarEstudiantesRendimiento);
  document.getElementById('rendSelectEstudiante').addEventListener('change', renderizarFichaDocente);

  document.getElementById('btnExportFichaPdf').addEventListener('click', () => {
    exportarFichaEstudiantePDF(fichaActualDocente);
  });
}
