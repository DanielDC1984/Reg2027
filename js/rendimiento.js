import { obtenerDBLocal } from './storage.js';
import { calcularRendimientoPeriodo, promedioAnualDesdePeriodos, calcularAsistenciaPeriodo } from './calculos.js';
import { prepararVistaFicha, indicePeriodoDetalle, textoResumenConducta } from './ficha.js';
import { llamarServidor, haySesionNube } from './api.js';
import { mostrarMensajeBreve } from './interfaz.js';
import { dibujarLogoPDF } from './logo.js';
import { esc, hoyLocal } from './utils.js';

let fichaActualDocente = null;
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function obtenerNombreDocente() {
  return String(localStorage.getItem('reg_pedagogico_nombre_docente') || 'DANIEL MAURICIO DELGADO CAMARGO');
}

function mayus(val) {
  return String(val ?? '').trim().toUpperCase();
}

function formatearFechaCorta(iso) {
  const s = String(iso ?? '');
  if (s.length < 10) return s;
  const dia = Number(s.slice(8, 10));
  const mesIdx = Number(s.slice(5, 7)) - 1;
  return `${dia}-${MESES_CORTOS[mesIdx] || s.slice(5, 7)}`;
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

function generarDataUrlQR(texto) {
  if (typeof window.qrcode !== 'function') return null;
  const qr = window.qrcode(0, 'L');
  qr.addData(String(texto));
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
    ? db.colegios.map(c => `<option value="${esc(c.ID_COLEGIO)}">${esc(c.NOMBRE)} (${esc(c.GESTION)})</option>`).join('')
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
    ? cursos.map(c => `<option value="${esc(c.ID_CURSO)}">${esc(c.CURSO)} — ${esc(c.AREA)}</option>`).join('')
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
    ? estudiantes.map(e => `<option value="${esc(e.ID_EST)}">${esc(e.APELLIDOS_NOMBRES)}</option>`).join('')
    : '<option value="">-- Sin estudiantes --</option>';

  if (estActual && estudiantes.some(e => e.ID_EST === estActual)) {
    selEst.value = estActual;
  }
  renderizarFichaDocente();
}

export function construirDatosFichaLocal(db, idCol, idCur, idEst) {
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idCol);
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const est = db.estudiantes.find(e => e.ID_EST === idEst);
  if (!colegio || !curso || !est) return null;

  const hoy = hoyLocal();
  const periodos = db.periodos.filter(p => p.ID_COLEGIO === idCol);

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

    const ap = calcularAsistenciaPeriodo(db.asistencia, idCur, idEst, per);

    return {
      idPeriodo: per.ID_PERIODO,
      periodo: mayus(per.NOMBRE),
      fechaInicio: String(per.FECHA_INICIO || ''),
      fechaFin: String(per.FECHA_FIN || ''),
      enDesarrollo,
      dimensiones,
      actividadesExtra,
      extracurricular: resEst?.sumaExtracurricular ?? 0,
      notaFinal: resEst?.notaFinalPeriodo ?? 0,
      conDatos: calc.periodoConDatos,
      asistenciaPeriodo: {
        totalDias: ap.totalDias,
        p: ap.p,
        f: ap.f,
        r: ap.r,
        l: ap.l,
        sinRegistro: ap.sinRegistro,
        pct: ap.pct,
        fechas: ap.fechas.map(x => ({ fechaIso: String(x.fecha), fechaCorta: formatearFechaCorta(x.fecha), estado: String(x.estado) }))
      }
    };
  });

  // Periodo que se muestra en detalle (el que corre hoy o, si no hay, el último iniciado).
  const idxDetalle = indicePeriodoDetalle(boletinPeriodos, hoy);
  boletinPeriodos.forEach((b, i) => { b.detalle = i === idxDetalle; });

  const promedioAnual = promedioAnualDesdePeriodos(
    boletinPeriodos.map(b => ({ nota: b.notaFinal, conDatos: b.conDatos }))
  );

  // Asistencia anual = suma de los periodos (misma base que las filas por periodo).
  let p = 0, f = 0, r = 0, l = 0, totalDias = 0;
  boletinPeriodos.forEach(b => {
    p += b.asistenciaPeriodo.p; f += b.asistenciaPeriodo.f; r += b.asistenciaPeriodo.r; l += b.asistenciaPeriodo.l;
    totalDias += b.asistenciaPeriodo.totalDias;
  });
  const pctAsistencia = totalDias > 0 ? Math.round(((p + r + l) / totalDias) * 100) : 100;

  const comportamiento = db.comportamiento
    .filter(c => c.ID_EST === idEst && c.ID_CURSO === idCur)
    .sort((a, b) => String(b.FECHA).localeCompare(String(a.FECHA)));

  const periodoActivo = boletinPeriodos.find(b => b.enDesarrollo);

  return {
    colegio: `${mayus(colegio.NOMBRE)} (${String(colegio.GESTION ?? '')})`,
    colegioNombre: mayus(colegio.NOMBRE),
    gestion: String(colegio.GESTION ?? ''),
    curso: `${mayus(curso.CURSO)} — ${mayus(curso.AREA)}`,
    cursoNombre: mayus(curso.CURSO),
    areaNombre: mayus(curso.AREA),
    docente: obtenerNombreDocente(),
    idEst: est.ID_EST,
    estudiante: mayus(est.APELLIDOS_NOMBRES),
    ci: String(est.CI ?? '').trim() || 'S/N',
    periodoEnDesarrollo: periodoActivo ? periodoActivo.periodo : null,
    boletinPeriodos,
    promedioAnual,
    asistencia: { totalDias, p, f, r, l, pctAsistencia },
    comportamiento
  };
}

export function generarHtmlBoletinIndividual(ficha, opciones = {}) {
  const vista = prepararVistaFicha(ficha, opciones);
  const tarjetasPeriodos = vista.periodos.map(b => {
    const badgeEstadoPeriodo = b.enDesarrollo
      ? '<span class="bg-amber-200 text-amber-950 border border-amber-400 px-2 py-0.5 rounded-full text-[10px] font-black uppercase">EN DESARROLLO</span>'
      : '';

    const badgeNota = b.notaFinal === 50
      ? 'bg-amber-300 text-amber-950 border-amber-500'
      : (b.notaFinal >= 51
          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
          : 'bg-rose-100 text-rose-900 border-rose-300');

    if (!b.mostrarDetalle) {
      const chipsDims = (b.dimensiones || []).map(d => `
        <span class="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px]">
          <span class="font-extrabold text-indigo-950 uppercase">${esc(d.nombre)}</span>
          <span class="font-black text-slate-800">${esc(d.nota)} / ${esc(d.puntajeMax)}</span>
        </span>`).join('');
      const chipExtra = b.extracurricular > 0
        ? `<span class="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 text-[11px]"><span class="font-extrabold text-amber-900">🏅 EXTRA</span><span class="font-black text-amber-900">+${esc(b.extracurricular)}</span></span>`
        : '';
      return `
        <div class="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/60">
          <div class="bg-slate-100 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
            <span class="font-black text-xs text-slate-900 uppercase">${esc(b.periodo)}</span>
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-bold text-slate-500 uppercase">Nota Periodo:</span>
              <span class="border px-3 py-0.5 rounded-lg font-black text-sm ${badgeNota}">${esc(b.notaFinal)} pts</span>
            </div>
          </div>
          <div class="p-3 space-y-1.5">
            <div class="flex flex-wrap gap-1.5">${chipsDims}${chipExtra}</div>
            <p class="text-[11px] text-slate-500 italic">Resumen del periodo: el detalle de actividades se muestra solo para el periodo en desarrollo.</p>
          </div>
        </div>`;
    }

    const tarjetasDims = (b.dimensiones || []).map(d => {
      const subBajo51 = d.puntajeMax > 0 && (d.nota / d.puntajeMax) < 0.51;
      const filasActs = (d.actividades || []).length
        ? d.actividades.map(a => {
            const valTxt = a.nota !== null ? `${a.nota}/${a.max}` : `—/${a.max}`;
            const bajo51 = a.nota !== null && a.max > 0 && (a.nota / a.max) < 0.51;
            return `
              <div class="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-b-0 text-[11px]">
                <span class="text-slate-700 leading-tight">${esc(a.titulo)}</span>
                <span class="font-mono font-bold shrink-0 ${bajo51 ? 'text-rose-600' : 'text-slate-900'}">${valTxt}</span>
              </div>
            `;
          }).join('')
        : '<p class="text-[11px] text-slate-400 italic py-1">Sin criterios evaluados</p>';

      return `
        <div class="bg-white border border-slate-200 rounded-xl p-2.5 flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-200">
              <span class="font-extrabold text-[11px] text-indigo-950 uppercase">${esc(d.nombre)}</span>
              <span class="font-black text-xs px-2 py-0.5 rounded-md bg-slate-100 ${subBajo51 ? 'text-rose-600' : 'text-indigo-800'}">
                ${d.nota} / ${d.puntajeMax}
              </span>
            </div>
            <div class="divide-y divide-slate-100">
              ${filasActs}
            </div>
          </div>
        </div>
      `;
    }).join('');

    const tarjetaExtra = (b.actividadesExtra && b.actividadesExtra.length > 0) || b.extracurricular > 0
      ? `
        <div class="bg-amber-50/60 border border-amber-200 rounded-xl p-2.5">
          <div class="flex items-center justify-between pb-1.5 mb-1.5 border-b border-amber-200">
            <span class="font-extrabold text-[11px] text-amber-900 uppercase">🏅 EXTRA</span>
            <span class="font-black text-xs px-2 py-0.5 rounded-md bg-amber-100 text-amber-900">+${b.extracurricular} pts</span>
          </div>
          <div class="divide-y divide-amber-100">
            ${(b.actividadesExtra || []).map(ex => `
              <div class="flex items-center justify-between gap-2 py-1 text-[11px]">
                <span class="text-amber-950">${esc(ex.titulo)}</span>
                <span class="font-mono font-bold text-amber-800 shrink-0">+${ex.nota}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `
      : '';

    return `
      <div class="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/60">
        <div class="bg-slate-100 border-b border-slate-200 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="font-black text-xs text-slate-900 uppercase">${esc(b.periodo)}</span>
            ${badgeEstadoPeriodo}
          </div>
          <div class="flex items-center gap-2">
            <span class="text-[11px] font-bold text-slate-500 uppercase">Nota Periodo:</span>
            <span class="border px-3 py-0.5 rounded-lg font-black text-sm ${badgeNota}">${b.notaFinal} pts</span>
          </div>
        </div>
        <div class="p-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          ${tarjetasDims}
          ${tarjetaExtra}
        </div>
      </div>
    `;
  }).join('');

  const bloquesAsisTrimestre = vista.periodos
    .filter(b => b.asistenciaPeriodo)
    .map(b => {
      const ap = b.asistenciaPeriodo;
      const pillsFechas = !b.mostrarDetalle
        ? ''
        : (ap.fechas.length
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
        : '<span class="text-[10px] text-slate-500 italic">Sin llamadas de lista registradas en este periodo.</span>');

      return `
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-1">
            <div class="flex items-center gap-1.5">
              <strong class="text-slate-900 text-xs">${esc(b.periodo)} (${ap.totalDias} clases)</strong>
              ${b.enDesarrollo ? '<span class="bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full text-[9px] font-black">EN DESARROLLO</span>' : ''}
            </div>
          </div>

          <div class="grid grid-cols-5 gap-1.5 text-center">
            <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-1.5">
              <span class="block font-black text-emerald-800 text-sm">${ap.p}</span>
              <span class="text-[10px] text-emerald-700 font-bold">Presente</span>
            </div>
            <div class="bg-rose-50 border border-rose-200 rounded-xl p-1.5">
              <span class="block font-black text-rose-800 text-sm">${ap.f}</span>
              <span class="text-[10px] text-rose-700 font-bold">Faltas</span>
            </div>
            <div class="bg-amber-50 border border-amber-200 rounded-xl p-1.5">
              <span class="block font-black text-amber-800 text-sm">${ap.r}</span>
              <span class="text-[10px] text-amber-700 font-bold">Retrasos</span>
            </div>
            <div class="bg-sky-50 border border-sky-200 rounded-xl p-1.5">
              <span class="block font-black text-sky-800 text-sm">${ap.l}</span>
              <span class="text-[10px] text-sky-700 font-bold">Licencias</span>
            </div>
            <div class="bg-white border border-slate-300 rounded-xl p-1.5">
              <span class="block font-black text-slate-900 text-sm">${ap.pct}%</span>
              <span class="text-[10px] text-slate-600 font-bold">Asist.</span>
            </div>
          </div>

          ${ap.sinRegistro > 0 ? `<p class="text-[11px] text-slate-500">Sin registro en ${esc(ap.sinRegistro)} ${ap.sinRegistro === 1 ? 'clase' : 'clases'} (cuenta como no asistida).</p>` : ''}
          ${pillsFechas ? `<div class="flex flex-wrap gap-1 pt-0.5">${pillsFechas}</div>` : ''}
        </div>
      `;
    }).join('');

  const filasComp = vista.conductaDetalle.length
    ? vista.conductaDetalle.map(c => `
      <div class="p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
        <div class="flex items-center justify-between">
          <strong class="text-slate-800">${esc(c.TIPO)}</strong>
          <span class="font-mono text-[11px] text-slate-500">${esc(c.FECHA)}</span>
        </div>
        <p class="text-slate-600 mt-0.5">${esc(c.DETALLE)}</p>
      </div>
    `).join('')
    : (ficha.conductaOculta
      ? '<p class="text-xs text-slate-500 italic">El colegio no publica este apartado en línea. Consulte la conducta directamente con su docente.</p>'
      : '<p class="text-xs text-slate-500 italic">Sin observaciones disciplinarias en el periodo en desarrollo.</p>');
  const resumenesConducta = (vista.conductaResumen.length || vista.conductaFuera) ? `
    <div class="pt-2 mt-1 border-t border-slate-200 space-y-1">
      <p class="text-[11px] font-extrabold uppercase text-slate-600">Otros periodos (resumen)</p>
      ${vista.conductaResumen.map(r => `<p class="text-[11px] text-slate-700"><strong>${esc(r.periodo)}:</strong> ${esc(textoResumenConducta(r))}</p>`).join('')}
      ${vista.conductaFuera ? `<p class="text-[11px] text-slate-700"><strong>Fuera de periodos:</strong> ${esc(vista.conductaFuera)} ${vista.conductaFuera === 1 ? 'registro' : 'registros'}</p>` : ''}
    </div>` : '';

  return `
    <div class="space-y-4 text-xs">
      <!-- Encabezado Estudiante -->
      <div class="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-[11px] font-bold text-indigo-700 uppercase">${esc(ficha.colegio)}</p>
          <h3 class="text-base font-black text-slate-900">${esc(ficha.estudiante)}</h3>
          <p class="text-slate-600 font-semibold">${esc(ficha.curso)} • CI: ${esc(ficha.ci)}</p>
          ${ficha.periodoEnDesarrollo ? `<p class="mt-1 inline-block bg-amber-100 text-amber-950 border border-amber-300 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold">📌 Periodo vigente: ${esc(ficha.periodoEnDesarrollo)} (EN DESARROLLO)</p>` : ''}
        </div>
        <div class="text-right bg-white border border-slate-200 px-4 py-2 rounded-xl">
          <span class="block text-[10px] font-bold uppercase text-slate-500">Promedio Anual</span>
          <span class="text-xl font-black ${ficha.promedioAnual >= 51 ? 'text-emerald-700' : 'text-rose-600'}">${ficha.promedioAnual} pts</span>
        </div>
      </div>

      <!-- Calificaciones Reorganizadas en Cuadrícula por Periodo y Dimensión -->
      <div class="space-y-3">
        <div class="bg-indigo-950 text-white px-3.5 py-2 rounded-xl font-extrabold uppercase text-[11px]">
          Rendimiento Académico Detallado por Periodo
        </div>
        ${tarjetasPeriodos || '<p class="p-4 text-center text-slate-400">Sin periodos configurados.</p>'}
      </div>

      <!-- Asistencia por Trimestre y Comportamiento -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div class="lg:col-span-7 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
          <h4 class="font-extrabold uppercase text-[11px] text-slate-700">Asistencia por Trimestre / Periodo</h4>
          <div class="space-y-2.5">
            ${bloquesAsisTrimestre}
          </div>
        </div>

        <div class="lg:col-span-5 border border-slate-200 rounded-2xl p-3.5 space-y-2">
          <h4 class="font-extrabold uppercase text-[11px] text-slate-700">Historial de Comportamiento</h4>
          <div class="space-y-1.5 max-h-96 overflow-y-auto">${filasComp}</div>
          ${resumenesConducta}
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

  const chk = document.getElementById('chkFichaCompleta');
  contenedor.innerHTML = generarHtmlBoletinIndividual(fichaActualDocente, { completo: Boolean(chk && chk.checked) });
}

// ============================================================================
// EXPORTAR FICHA INDIVIDUAL PDF — ESTILO INSTITUCIONAL + DETALLE + QR COMPACTO
// ============================================================================
export async function exportarFichaEstudiantePDF(ficha, opciones = {}) {
  if (!ficha) return alert('Seleccione un estudiante primero.');
  if (!window.jspdf) return alert('Librería jsPDF no disponible.');
  const vista = prepararVistaFicha(ficha, { completo: Boolean(opciones.completo) });

  const docenteNombre = String(ficha.docente || obtenerNombreDocente());
  let fechaHoraExport = obtenerFechaHoraActual();

  // El código y el QR los emite el SERVIDOR: el QR contiene solo el código y la
  // verificación consulta el registro guardado, por lo que no se puede falsificar.
  let avisoSinQr = false;
  let codigoVerif = 'SIN VERIFICACIÓN EN LÍNEA';
  let qrDataUrl = null;

  try {
    if (navigator.onLine) {
      let resp;
      if (opciones.ci && opciones.fechaNac) {
        resp = await llamarServidor('emitirInforme', { ci: opciones.ci, fechaNac: opciones.fechaNac });
      } else if (ficha.idEst && haySesionNube()) {
        const snapshot = {
          u: String(ficha.colegioNombre || ''),
          g: String(ficha.gestion || ''),
          e: String(ficha.estudiante || ''),
          i: String(ficha.ci || 'S/N'),
          r: `${ficha.cursoNombre || ''} (${ficha.areaNombre || ''})`,
          d: docenteNombre,
          p: Number(ficha.promedioAnual || 0),
          s: (ficha.boletinPeriodos || []).map(b => [
            String(b.periodo),
            Number(b.notaFinal || 0),
            b.enDesarrollo ? 1 : 0,
            b.asistenciaPeriodo ? `${b.asistenciaPeriodo.pct}%` : ''
          ]),
          m: fechaHoraExport
        };
        // sinCerrarSesion: si la sesión venció, el PDF se genera igual (sin QR) en vez de sacar al docente del sistema.
        resp = await llamarServidor('emitirInforme', { idEst: ficha.idEst, snapshot }, { sinCerrarSesion: true });
        if (resp && resp.sesionInvalida) avisoSinQr = true;
      } else if (ficha.idEst) {
        avisoSinQr = true;
      }
      if (resp && resp.ok && resp.cod) {
        codigoVerif = resp.cod;
        if (resp.emitido) fechaHoraExport = resp.emitido;
        const baseUrl = `${window.location.origin}${window.location.pathname}`;
        qrDataUrl = generarDataUrlQR(`${baseUrl}#verificar=${resp.cod}`);
      }
    }
  } catch {
    /* sin conexión: el PDF se genera igual, sin código verificable */
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 9;
  const marginBottom = 13;
  const anchoUtil = pageWidth - marginX * 2;

  // --- ENCABEZADO SUPERIOR BICROMÁTICO CON CÁPSULAS ---
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(100, 116, 139);
  doc.roundedRect(marginX, 6, anchoUtil, 21.5, 1.8, 1.8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('INFORME PEDAGÓGICO INDIVIDUAL DEL ESTUDIANTE', pageWidth / 2, 10.8, { align: 'center' });
  dibujarLogoPDF(doc, marginX + 2, 6.9, 5.4, 16);

  const dibujarFilaCapsulas = (listaCaps, yCap) => {
    const capsSeguras = listaCaps.map(c => ({
      k: String(c.k ?? ''),
      v: String(c.v ?? '')
    }));

    let fontC = 6.2;
    let gapC = 1.6;
    doc.setFontSize(fontC);
    let anchos = capsSeguras.map(c => doc.getTextWidth(`${c.k} ${c.v}`) + 3.2);
    let totalW = anchos.reduce((a, b) => a + b, 0) + gapC * (capsSeguras.length - 1);

    if (totalW > anchoUtil - 4) {
      fontC = 5.4;
      gapC = 1.2;
      doc.setFontSize(fontC);
      anchos = capsSeguras.map(c => doc.getTextWidth(`${c.k} ${c.v}`) + 2.4);
      totalW = anchos.reduce((a, b) => a + b, 0) + gapC * (capsSeguras.length - 1);
    }

    let curX = (pageWidth - totalW) / 2;
    capsSeguras.forEach((cap, idx) => {
      const w = anchos[idx];
      const pad = fontC < 6 ? 1.2 : 1.6;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(148, 163, 184);
      doc.roundedRect(curX, yCap, w, 4.8, 1.2, 1.2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      const wK = doc.getTextWidth(`${cap.k} `);
      doc.text(cap.k, curX + pad, yCap + 3.3);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(cap.v, curX + pad + wK, yCap + 3.3);

      curX += w + gapC;
    });
  };

  dibujarFilaCapsulas([
    { k: 'U.E.:', v: String(ficha.colegioNombre || '') },
    { k: 'Docente:', v: docenteNombre },
    { k: 'Gestión:', v: String(ficha.gestion || '') }
  ], 13.4);

  dibujarFilaCapsulas([
    { k: 'Estudiante:', v: String(ficha.estudiante || '') },
    { k: 'CI:', v: String(ficha.ci || 'S/N') },
    { k: 'Curso:', v: `${ficha.cursoNombre || ''} (${ficha.areaNombre || ''})` },
    { k: 'Prom. Anual:', v: `${ficha.promedioAnual || 0} pts` }
  ], 19.6);

  let cursorY = 30.2;

  if (ficha.periodoEnDesarrollo) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(100, 116, 139);
    doc.roundedRect(marginX, cursorY, anchoUtil, 5.4, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `ESTADO DEL REGISTRO: ${String(ficha.periodoEnDesarrollo)} SE ENCUENTRA ACTUALMENTE EN DESARROLLO (NOTAS PARCIALES SUJETAS A ACTUALIZACIÓN)`,
      pageWidth / 2,
      cursorY + 3.6,
      { align: 'center' }
    );
    cursorY += 7.2;
  }

  // --- TABLA 1: RENDIMIENTO ACADÉMICO ESTRUCTURADO POR PERIODO Y DIMENSIÓN ---
  const bodyNotas = [];
  vista.periodos.forEach(b => {
    const tituloPer = b.enDesarrollo
      ? `${b.periodo}\n(EN DESARROLLO)\n\nNOTA: ${b.notaFinal} pts`
      : `${b.periodo}\n\nNOTA: ${b.notaFinal} pts\n(${b.notaFinal >= 51 ? 'APROBADO' : 'REPROBADO'})`;

    // Periodos que no están en desarrollo: solo promedios y totales (sin lista de actividades).
    if (!b.mostrarDetalle) {
      const resumenDims = (b.dimensiones || []).map(d => `${d.nombre} ${d.nota}/${d.puntajeMax}`).join('   •   ')
        + (b.extracurricular > 0 ? `   •   EXTRA +${b.extracurricular}` : '');
      bodyNotas.push([
        { content: tituloPer, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] } },
        { content: `${resumenDims}\nResumen del periodo: el detalle de actividades se incluye solo para el periodo en desarrollo.`, colSpan: 2, styles: { halign: 'left', valign: 'middle', textColor: [15, 23, 42] } }
      ]);
      return;
    }

    const filasDim = (b.dimensiones || []).map(d => {
      const actsTxt = (d.actividades || []).length
        ? d.actividades.map(a => `${a.titulo}: ${a.nota !== null ? a.nota : '—'}/${a.max}`).join('  •  ')
        : 'Sin actividades evaluadas';
      return {
        dim: `${d.nombre}\n(${d.nota}/${d.puntajeMax})`,
        acts: actsTxt
      };
    });

    if ((b.actividadesExtra && b.actividadesExtra.length > 0) || b.extracurricular > 0) {
      const extrasTxt = (b.actividadesExtra || []).map(ex => `${ex.titulo}: +${ex.nota}`).join('  •  ');
      filasDim.push({
        dim: `EXTRA\n(+${b.extracurricular} pts)`,
        acts: extrasTxt || '—'
      });
    }

    if (!filasDim.length) {
      filasDim.push({ dim: '—', acts: 'Sin dimensiones configuradas' });
    }

    filasDim.forEach((fd, idxD) => {
      const fila = [];
      if (idxD === 0) {
        fila.push({
          content: tituloPer,
          rowSpan: filasDim.length,
          styles: {
            halign: 'center',
            valign: 'middle',
            fontStyle: 'bold',
            fillColor: b.enDesarrollo ? [241, 245, 249] : [226, 232, 240],
            textColor: [15, 23, 42]
          }
        });
      }
      fila.push({
        content: fd.dim,
        styles: {
          halign: 'center',
          valign: 'middle',
          fontStyle: 'bold',
          fillColor: [248, 250, 252],
          textColor: [15, 23, 42]
        }
      });
      fila.push({
        content: fd.acts,
        styles: {
          halign: 'left',
          valign: 'middle',
          textColor: [15, 23, 42]
        }
      });
      bodyNotas.push(fila);
    });
  });

  doc.autoTable({
    startY: cursorY,
    margin: { left: marginX, right: marginX, bottom: marginBottom },
    tableWidth: anchoUtil,
    head: [[
      { content: '1. RENDIMIENTO ACADÉMICO (DETALLE DEL PERIODO EN DESARROLLO Y RESUMEN DE LOS DEMÁS)', colSpan: 3, styles: { halign: 'left', fillColor: [226, 232, 240], textColor: [15, 23, 42], fontSize: 7.4 } }
    ], [
      { content: 'PERIODO / NOTA', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: 'DIMENSIÓN', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
      { content: 'ACTIVIDADES EVALUADAS Y CALIFICACIONES', styles: { halign: 'left', fillColor: [241, 245, 249], textColor: [15, 23, 42] } }
    ]],
    body: bodyNotas,
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: { top: 1.1, bottom: 1.1, left: 1.3, right: 1.3 },
      lineColor: [71, 85, 105],
      lineWidth: 0.2,
      valign: 'middle'
    },
    columnStyles: {
      0: { cellWidth: 30 },
      1: { cellWidth: 26 },
      2: { cellWidth: anchoUtil - 56 }
    }
  });

  // --- TABLA 2: ASISTENCIA DETALLADA POR TRIMESTRE (CON FECHAS) ---
  const bodyAsis = vista.periodos.map(b => {
    const ap = b.asistenciaPeriodo || { p: 0, f: 0, r: 0, l: 0, pct: 100, fechas: [] };
    const tituloPer = b.enDesarrollo ? `${b.periodo}\n(EN DESARROLLO)` : String(b.periodo);
    const sinReg = ap.sinRegistro > 0 ? `  —  Sin registro en ${ap.sinRegistro} ${ap.sinRegistro === 1 ? 'clase' : 'clases'} (cuenta como no asistida)` : '';
    const fechasStr = !b.mostrarDetalle
      ? `Resumen del periodo: ${ap.totalDias} ${ap.totalDias === 1 ? 'clase' : 'clases'}${sinReg}`
      : ((ap.fechas.length
          ? ap.fechas.map(fc => `${fc.fechaCorta}:${fc.estado}`).join('  ')
          : 'Sin llamadas de lista registradas en este periodo') + sinReg);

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

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 3.5,
    margin: { left: marginX, right: marginX, bottom: marginBottom },
    tableWidth: anchoUtil,
    head: [[
      { content: '2. CONTROL DE ASISTENCIA (FECHAS DEL PERIODO EN DESARROLLO; P: Presente, F: Falta, R: Retraso, L: Licencia)', colSpan: 7, styles: { halign: 'left', fillColor: [226, 232, 240], textColor: [15, 23, 42], fontSize: 7.2 } }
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
  const filasResumenConducta = [
    ...vista.conductaResumen.map(r => [
      { content: '—', styles: { halign: 'center' } },
      { content: `RESUMEN ${r.periodo}`, styles: { halign: 'left', fontStyle: 'bold' } },
      { content: textoResumenConducta(r), styles: { halign: 'left' } }
    ]),
    ...(vista.conductaFuera ? [[
      { content: '—', styles: { halign: 'center' } },
      { content: 'FUERA DE PERIODOS', styles: { halign: 'left', fontStyle: 'bold' } },
      { content: `${vista.conductaFuera} ${vista.conductaFuera === 1 ? 'registro' : 'registros'}`, styles: { halign: 'left' } }
    ]] : [])
  ];
  const bodyComp = vista.conductaDetalle.length || filasResumenConducta.length
    ? [
        ...vista.conductaDetalle.map(c => [
          { content: String(c.FECHA ?? ''), styles: { halign: 'center', fontStyle: 'bold' } },
          { content: String(c.TIPO ?? ''), styles: { halign: 'left', fontStyle: 'bold' } },
          { content: String(c.DETALLE ?? ''), styles: { halign: 'left' } }
        ]),
        ...filasResumenConducta
      ]
    : [[
        { content: '—', styles: { halign: 'center' } },
        { content: ficha.conductaOculta ? 'NO PUBLICADO' : 'SIN NOVEDADES', styles: { halign: 'left', fontStyle: 'bold' } },
        { content: ficha.conductaOculta
            ? 'Este apartado no se publica en línea. Consulte directamente con el docente.'
            : 'No se registran observaciones disciplinarias en el periodo en desarrollo.', styles: { halign: 'left' } }
      ]];

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 3.5,
    margin: { left: marginX, right: marginX, bottom: marginBottom },
    tableWidth: anchoUtil,
    head: [[
      { content: '3. COMPORTAMIENTO Y SEGUIMIENTO (DETALLE DEL PERIODO EN DESARROLLO)', colSpan: 3, styles: { halign: 'left', fillColor: [226, 232, 240], textColor: [15, 23, 42], fontSize: 7.4 } }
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
  doc.text(`Código de Verificación: ${String(codigoVerif)}   |   Docente: ${docenteNombre}`, textX, boxY + 18.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  doc.setTextColor(71, 85, 105);
  doc.text(`Fecha y hora de emisión: ${String(fechaHoraExport)}   |   Documento validado electrónicamente (sin firma manuscrita)`, textX, boxY + 22.2);

  // --- PIE DE PÁGINA EN TODAS LAS HOJAS ---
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
    doc.text(`Exportado: ${String(fechaHoraExport)}  •  Verif: ${String(codigoVerif)}`, marginX, pieY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`${i}/${totalPaginas}`, pageWidth - marginX, pieY, { align: 'right' });
  }

  doc.save(`Ficha_${String(ficha.estudiante).replace(/\s+/g, '_')}.pdf`);
  if (avisoSinQr) {
    mostrarMensajeBreve('PDF generado sin código QR de verificación. Para incluirlo, vuelva a ingresar su PIN (la sesión en la nube venció o ingresó sin conexión).');
  }
}

function asignarEventosRendimiento() {
  document.getElementById('rendSelectColegio').addEventListener('change', actualizarCursosRendimiento);
  document.getElementById('rendSelectCurso').addEventListener('change', actualizarEstudiantesRendimiento);
  document.getElementById('rendSelectEstudiante').addEventListener('change', renderizarFichaDocente);

  const chkCompleta = document.getElementById('chkFichaCompleta');
  chkCompleta.addEventListener('change', renderizarFichaDocente);
  document.getElementById('btnExportFichaPdf').addEventListener('click', () => {
    exportarFichaEstudiantePDF(fichaActualDocente, { completo: chkCompleta.checked });
  });
}
