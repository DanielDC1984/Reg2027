import { formatoPDFVisual } from './presentacion.js';
import { obtenerDBLocal, guardarDBLocal } from './storage.js';
import { prepararIndiceAsistencia, calcularAsistenciaIndexada } from './calculos.js';
import { enviarConRespaldoOffline } from './api.js';
import { exportarAsistenciaExcel, exportarAsistenciaPDF } from './exportadores.js';
import { esc } from './utils.js';
import { hoyAsistenciaBolivia, permiteAsistencia, fechaAsistenciaValida } from './asistencia-fechas.js';

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function formatearFechaCorta(iso) {
  if (!iso || iso.length < 10) return iso || '';
  const dia = Number(iso.slice(8, 10));
  const mesIdx = Number(iso.slice(5, 7)) - 1;
  return `${dia}-${MESES_CORTOS[mesIdx] || iso.slice(5, 7)}`;
}

export function inicializarModuloAsistencia() {
  const hoy = hoyAsistenciaBolivia();
  document.getElementById('asisFechaPase').value = hoy;

  asignarEventosAsistencia();
  refrescarFiltrosAsistencia();
}

export function refrescarFiltrosAsistencia() {
  const db = obtenerDBLocal();
  const selCol = document.getElementById('asisSelectColegio');
  const colActual = selCol.value;

  selCol.innerHTML = db.colegios.length
    ? db.colegios.map(c => `<option value="${esc(c.ID_COLEGIO)}">${esc(c.NOMBRE)} (${esc(c.GESTION)})</option>`).join('')
    : '<option value="">-- Sin colegios --</option>';

  if (colActual && db.colegios.some(c => c.ID_COLEGIO === colActual)) {
    selCol.value = colActual;
  }
  actualizarCursosYPeriodosAsistencia();
}

function actualizarCursosYPeriodosAsistencia() {
  const db = obtenerDBLocal();
  const idCol = document.getElementById('asisSelectColegio').value;
  const selCur = document.getElementById('asisSelectCurso');
  const selPer = document.getElementById('asisSelectPeriodo');
  const curActual = selCur.value;
  const perActual = selPer.value;

  const cursos = db.cursos.filter(c => c.ID_COLEGIO === idCol);
  selCur.innerHTML = cursos.length
    ? cursos.map(c => `<option value="${esc(c.ID_CURSO)}">${esc(c.CURSO)} — ${esc(c.AREA)}</option>`).join('')
    : '<option value="">-- Sin cursos --</option>';

  if (curActual && cursos.some(c => c.ID_CURSO === curActual)) {
    selCur.value = curActual;
  }

  const periodos = db.periodos.filter(p => p.ID_COLEGIO === idCol);
  selPer.innerHTML = periodos.length
    ? periodos.map(p => `<option value="${esc(p.ID_PERIODO)}">${esc(p.NOMBRE)} (${esc(p.FECHA_INICIO)} al ${esc(p.FECHA_FIN)})</option>`).join('')
    : '<option value="">-- Sin periodos configurados --</option>';

  if (perActual && periodos.some(p => p.ID_PERIODO === perActual)) {
    selPer.value = perActual;
  } else if (periodos.length) {
    const hoy = hoyAsistenciaBolivia();
    const vigente = periodos.find(p => hoy >= p.FECHA_INICIO && hoy <= p.FECHA_FIN);
    selPer.value = vigente ? vigente.ID_PERIODO : periodos[0].ID_PERIODO;
  }

  renderizarVistaAsistencia();
}

export function renderizarVistaAsistencia() {
  const db = obtenerDBLocal();
  const idCur = document.getElementById('asisSelectCurso').value;
  const idPer = document.getElementById('asisSelectPeriodo').value;
  const fechaPase = document.getElementById('asisFechaPase').value;
  const hoy = hoyAsistenciaBolivia();
  const futura = fechaAsistenciaValida(fechaPase) && fechaPase > hoy;
  const habilitada = !!idCur && permiteAsistencia(fechaPase, 'P');
  const aviso = document.getElementById('avisoFechaAsistencia');
  aviso.textContent = futura ? 'Fecha futura: sólo se pueden eliminar registros existentes.' : fechaPase===hoy ? 'Hoy · Hora de Bolivia' : !fechaAsistenciaValida(fechaPase) ? 'Seleccione una fecha válida.' : '';
  aviso.hidden = !aviso.textContent;
  const masivo = document.getElementById('btnTodosPresentes');
  masivo.disabled = !habilitada;
  masivo.classList.toggle('opacity-60', !habilitada);

  const tbodyPase = document.getElementById('tbodyPaseAsistencia');
  const theadHist = document.getElementById('theadHistorialAsistencia');
  const tbodyHist = document.getElementById('tbodyHistorialAsistencia');

  if (!idCur) {
    tbodyPase.innerHTML = '<tr><td colspan="3" class="p-4 text-center text-slate-400">Seleccione un curso.</td></tr>';
    tbodyHist.innerHTML = '';
    return;
  }

  const periodo = db.periodos.find(p => p.ID_PERIODO === idPer);
  const desde = periodo ? periodo.FECHA_INICIO : '0000-01-01';
  const hasta = periodo ? periodo.FECHA_FIN : '9999-12-31';

  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  // 1. Pase del día seleccionado
  tbodyPase.innerHTML = estudiantes.map((est, idx) => {
    const reg = db.asistencia.find(
      a => a.ID_EST === est.ID_EST && a.ID_CURSO === idCur && a.FECHA === fechaPase
    );
    const estado = reg ? reg.ESTADO : '';

    const btnEstado = (cod, label, colorActivo) => {
      const activo = estado === cod;
      const cls = activo
        ? `${colorActivo} text-white font-black shadow-xs`
        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 font-semibold';
      return `<button type="button" data-pase-est="${esc(est.ID_EST)}" data-pase-val="${cod}" ${habilitada ? '' : 'disabled'} class="px-2.5 py-1 rounded-lg text-xs transition ${cls} ${habilitada ? '' : 'opacity-60'}">${label}</button>`;
    };

    return `
      <tr class="hover:bg-slate-50 border-b border-slate-100">
        <td class="py-2 px-3 text-slate-400 font-mono">${idx + 1}</td>
        <td class="py-2 px-3 font-semibold text-slate-800">${esc(est.APELLIDOS_NOMBRES)}</td>
        <td class="py-2 px-3 text-right space-x-1 whitespace-nowrap">
          ${btnEstado('P', 'P', 'bg-emerald-600')}
          ${btnEstado('F', 'F', 'bg-rose-600')}
          ${btnEstado('R', 'R', 'bg-amber-500')}
          ${btnEstado('L', 'L', 'bg-sky-600')}
          ${futura && estado ? `<button type="button" data-pase-est="${esc(est.ID_EST)}" data-pase-val="" title="Eliminar asistencia futura" aria-label="Eliminar asistencia futura" class="px-2 py-1 rounded-lg bg-rose-100 text-rose-700 text-xs font-bold">×</button>` : ''}
        </td>
      </tr>
    `;
  }).join('');

  // 2. Consolidado combinado (Todas las llamadas del trimestre + P F R L %)
  const indiceAsistencia=prepararIndiceAsistencia(db.asistencia,idCur,{FECHA_INICIO:desde,FECHA_FIN:hasta});
  const fechasUnicas=indiceAsistencia.fechasClase;
  document.getElementById('lblDiasRegistradosRango').textContent =
    `${fechasUnicas.length} llamadas de lista en ${periodo ? periodo.NOMBRE : 'el periodo'}`;

  theadHist.innerHTML = `
    <tr>
      <th class="py-2 px-2 sticky left-0 bg-slate-100 z-10">#</th>
      <th class="py-2 px-2 sticky left-6 bg-slate-100 z-10 min-w-[170px]">Estudiante</th>
      ${fechasUnicas.map(fec => `<th class="py-2 px-1.5 text-center font-mono text-[10px] whitespace-nowrap border-l border-slate-200">${formatearFechaCorta(fec)}</th>`).join('')}
      <th class="py-2 px-2 text-center text-emerald-700 border-l-2 border-slate-300">P</th>
      <th class="py-2 px-2 text-center text-rose-600">F</th>
      <th class="py-2 px-2 text-center text-amber-600">R</th>
      <th class="py-2 px-2 text-center text-sky-700">L</th>
      <th class="py-2 px-2 text-right">%</th>
    </tr>
  `;

  tbodyHist.innerHTML = estudiantes.map((est, idx) => {
    // Mismo cálculo que usa el boletín de las familias (js/calculos.js).
    const calc = calcularAsistenciaIndexada(indiceAsistencia,est.ID_EST);
    const { p, f, r, l } = calc;
    const estadoPorFecha = new Map(calc.fechas.map(x => [x.fecha, x.estado]));
    const celdasDias = fechasUnicas.map(fec => {
      const st = estadoPorFecha.get(fec) || '—';
      let colorTxt = 'text-slate-300';
      if (st === 'P') colorTxt = 'text-emerald-700 font-bold';
      else if (st === 'F') colorTxt = 'text-rose-600 font-black';
      else if (st === 'R') colorTxt = 'text-amber-600 font-bold';
      else if (st === 'L') colorTxt = 'text-sky-700 font-bold';
      return `<td class="py-1.5 px-1.5 text-center text-[11px] border-l border-slate-100 ${colorTxt}">${st}</td>`;
    }).join('');

    const pct = calc.pct;

    return `
      <tr class="hover:bg-slate-50 border-b border-slate-100">
        <td class="py-1.5 px-2 text-slate-400 font-mono sticky left-0 bg-white">${idx + 1}</td>
        <td class="py-1.5 px-2 font-semibold text-slate-800 sticky left-6 bg-white whitespace-nowrap">${esc(est.APELLIDOS_NOMBRES)}</td>
        ${celdasDias}
        <td class="py-1.5 px-2 text-center font-bold text-emerald-700 border-l-2 border-slate-300 bg-slate-50/60">${p}</td>
        <td class="py-1.5 px-2 text-center font-bold text-rose-600 bg-slate-50/60">${f}</td>
        <td class="py-1.5 px-2 text-center font-bold text-amber-600 bg-slate-50/60">${r}</td>
        <td class="py-1.5 px-2 text-center font-bold text-sky-700 bg-slate-50/60">${l}</td>
        <td class="py-1.5 px-2 text-right font-black text-slate-900 bg-slate-100/70">${pct}%</td>
      </tr>
    `;
  }).join('');
}

function asignarEventosAsistencia() {
  document.getElementById('asisSelectColegio').addEventListener('change', actualizarCursosYPeriodosAsistencia);
  document.getElementById('asisSelectCurso').addEventListener('change', renderizarVistaAsistencia);
  document.getElementById('asisSelectPeriodo').addEventListener('change', renderizarVistaAsistencia);
  document.getElementById('asisFechaPase').addEventListener('change', renderizarVistaAsistencia);

  // Marcar todos Presentes
  document.getElementById('btnTodosPresentes').addEventListener('click', async () => {
    const db = obtenerDBLocal();
    const idCur = document.getElementById('asisSelectCurso').value;
    const fecha = document.getElementById('asisFechaPase').value;
    if (!idCur || !permiteAsistencia(fecha, 'P')) { renderizarVistaAsistencia(); return; }

    const estudiantes = db.estudiantes.filter(e => e.ID_CURSO === idCur && e.ESTADO !== 'RETIRADO');
    const lote = [];

    estudiantes.forEach(est => {
      const idx = db.asistencia.findIndex(
        a => a.ID_EST === est.ID_EST && a.ID_CURSO === idCur && a.FECHA === fecha
      );
      if (idx >= 0) db.asistencia[idx].ESTADO = 'P';
      else db.asistencia.push({ ID_EST: est.ID_EST, ID_CURSO: idCur, FECHA: fecha, ESTADO: 'P' });
      lote.push({ ID_EST: est.ID_EST, ID_CURSO: idCur, FECHA: fecha, ESTADO: 'P' });
    });

    guardarDBLocal(db);
    renderizarVistaAsistencia();
    await enviarConRespaldoOffline('guardarAsistenciaLote', { registros: lote });
  });

  // Clic individual en P / F / R / L
  document.getElementById('tbodyPaseAsistencia').addEventListener('click', async (e) => {
    if (!e.target.dataset.paseEst) return;
    const idEst = e.target.dataset.paseEst;
    const val = e.target.dataset.paseVal;
    const idCur = document.getElementById('asisSelectCurso').value;
    const fecha = document.getElementById('asisFechaPase').value;
    if (!idCur || !permiteAsistencia(fecha, val)) { renderizarVistaAsistencia(); return; }

    const db = obtenerDBLocal();
    const idx = db.asistencia.findIndex(
      a => a.ID_EST === idEst && a.ID_CURSO === idCur && a.FECHA === fecha
    );
    if (val === '') {
      if (idx < 0) return;
      db.asistencia.splice(idx, 1);
    } else if (idx >= 0) db.asistencia[idx].ESTADO = val;
    else db.asistencia.push({ ID_EST: idEst, ID_CURSO: idCur, FECHA: fecha, ESTADO: val });

    guardarDBLocal(db);
    renderizarVistaAsistencia();
    await enviarConRespaldoOffline('guardarAsistenciaLote', {
      registros: [{ ID_EST: idEst, ID_CURSO: idCur, FECHA: fecha, ESTADO: val }]
    });
  });

  // Exportadores Módulo 2 (Filtrados por Periodo / Trimestre)
  document.getElementById('btnExportAsisExcel').addEventListener('click', () => {
    const db = obtenerDBLocal();
    exportarAsistenciaExcel(
      db,
      document.getElementById('asisSelectColegio').value,
      document.getElementById('asisSelectCurso').value,
      document.getElementById('asisSelectPeriodo').value
    );
  });

  document.getElementById('btnExportAsisPdf').addEventListener('click', () => {
    const db = obtenerDBLocal();
    exportarAsistenciaPDF(
      db,
      document.getElementById('asisSelectColegio').value,
      document.getElementById('asisSelectCurso').value,
      document.getElementById('asisSelectPeriodo').value,
      { formato: formatoPDFVisual() }
    );
  });
}
