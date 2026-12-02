import { obtenerDBLocal, guardarDBLocal } from './storage.js';
import { enviarConRespaldoOffline } from './api.js';
import { exportarAsistenciaExcel, exportarAsistenciaPDF } from './exportadores.js';

export function inicializarModuloAsistencia() {
  const hoy = new Date().toISOString().split('T')[0];
  document.getElementById('asisFechaPase').value = hoy;

  const primerDiaMes = hoy.slice(0, 8) + '01';
  document.getElementById('asisFechaDesde').value = primerDiaMes;
  document.getElementById('asisFechaHasta').value = hoy;

  asignarEventosAsistencia();
  refrescarFiltrosAsistencia();
}

export function refrescarFiltrosAsistencia() {
  const db = obtenerDBLocal();
  const selCol = document.getElementById('asisSelectColegio');
  const colActual = selCol.value;

  selCol.innerHTML = db.colegios.length
    ? db.colegios.map(c => `<option value="${c.ID_COLEGIO}">${c.NOMBRE} (${c.GESTION})</option>`).join('')
    : '<option value="">-- Sin colegios --</option>';

  if (colActual && db.colegios.some(c => c.ID_COLEGIO === colActual)) {
    selCol.value = colActual;
  }
  actualizarCursosAsistencia();
}

function actualizarCursosAsistencia() {
  const db = obtenerDBLocal();
  const idCol = document.getElementById('asisSelectColegio').value;
  const selCur = document.getElementById('asisSelectCurso');
  const curActual = selCur.value;

  const cursos = db.cursos.filter(c => c.ID_COLEGIO === idCol);
  selCur.innerHTML = cursos.length
    ? cursos.map(c => `<option value="${c.ID_CURSO}">${c.CURSO} — ${c.AREA}</option>`).join('')
    : '<option value="">-- Sin cursos --</option>';

  if (curActual && cursos.some(c => c.ID_CURSO === curActual)) {
    selCur.value = curActual;
  }
  renderizarVistaAsistencia();
}

export function renderizarVistaAsistencia() {
  const db = obtenerDBLocal();
  const idCur = document.getElementById('asisSelectCurso').value;
  const fechaPase = document.getElementById('asisFechaPase').value;
  const desde = document.getElementById('asisFechaDesde').value;
  const hasta = document.getElementById('asisFechaHasta').value;

  const tbodyPase = document.getElementById('tbodyPaseAsistencia');
  const tbodyHist = document.getElementById('tbodyHistorialAsistencia');

  if (!idCur) {
    tbodyPase.innerHTML = '<tr><td colspan="3" class="p-4 text-center text-slate-400">Seleccione un curso.</td></tr>';
    tbodyHist.innerHTML = '';
    return;
  }

  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  // 1. Renderizar pase del día seleccionado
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
      return `<button type="button" data-pase-est="${est.ID_EST}" data-pase-val="${cod}" class="px-2.5 py-1 rounded-lg text-xs transition ${cls}">${label}</button>`;
    };

    return `
      <tr class="hover:bg-slate-50 border-b border-slate-100">
        <td class="py-2 px-3 text-slate-400 font-mono">${idx + 1}</td>
        <td class="py-2 px-3 font-semibold text-slate-800">${est.APELLIDOS_NOMBRES}</td>
        <td class="py-2 px-3 text-right space-x-1">
          ${btnEstado('P', 'P', 'bg-emerald-600')}
          ${btnEstado('F', 'F', 'bg-rose-600')}
          ${btnEstado('R', 'R', 'bg-amber-500')}
          ${btnEstado('L', 'L', 'bg-sky-600')}
        </td>
      </tr>
    `;
  }).join('');

  // 2. Renderizar consolidado histórico filtrado por rango Desde - Hasta
  const registrosRango = db.asistencia.filter(
    a => a.ID_CURSO === idCur && a.FECHA >= desde && a.FECHA <= hasta && a.ESTADO
  );
  const fechasUnicas = [...new Set(registrosRango.map(r => r.FECHA))].sort();
  document.getElementById('lblDiasRegistradosRango').textContent = `${fechasUnicas.length} días registrados en el rango`;

  tbodyHist.innerHTML = estudiantes.map((est, idx) => {
    let p = 0, f = 0, r = 0, l = 0;
    fechasUnicas.forEach(fec => {
      const reg = registrosRango.find(x => x.ID_EST === est.ID_EST && x.FECHA === fec);
      if (reg?.ESTADO === 'P') p++;
      else if (reg?.ESTADO === 'F') f++;
      else if (reg?.ESTADO === 'R') r++;
      else if (reg?.ESTADO === 'L') l++;
    });
    const totalDias = fechasUnicas.length;
    const pct = totalDias > 0 ? Math.round(((p + r + l) / totalDias) * 100) : 100;

    return `
      <tr class="hover:bg-slate-50 border-b border-slate-100">
        <td class="py-1.5 px-2 text-slate-400 font-mono">${idx + 1}</td>
        <td class="py-1.5 px-2 font-semibold text-slate-800">${est.APELLIDOS_NOMBRES}</td>
        <td class="py-1.5 px-2 text-center font-bold text-emerald-700">${p}</td>
        <td class="py-1.5 px-2 text-center font-bold text-rose-600">${f}</td>
        <td class="py-1.5 px-2 text-center font-bold text-amber-600">${r}</td>
        <td class="py-1.5 px-2 text-center font-bold text-sky-700">${l}</td>
        <td class="py-1.5 px-2 text-right font-black text-slate-900">${pct}%</td>
      </tr>
    `;
  }).join('');
}

function asignarEventosAsistencia() {
  document.getElementById('asisSelectColegio').addEventListener('change', actualizarCursosAsistencia);
  document.getElementById('asisSelectCurso').addEventListener('change', renderizarVistaAsistencia);
  document.getElementById('asisFechaPase').addEventListener('change', renderizarVistaAsistencia);
  document.getElementById('asisFechaDesde').addEventListener('change', renderizarVistaAsistencia);
  document.getElementById('asisFechaHasta').addEventListener('change', renderizarVistaAsistencia);

  // Marcar todos Presentes
  document.getElementById('btnTodosPresentes').addEventListener('click', async () => {
    const db = obtenerDBLocal();
    const idCur = document.getElementById('asisSelectCurso').value;
    const fecha = document.getElementById('asisFechaPase').value;
    if (!idCur || !fecha) return;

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

    const db = obtenerDBLocal();
    const idx = db.asistencia.findIndex(
      a => a.ID_EST === idEst && a.ID_CURSO === idCur && a.FECHA === fecha
    );
    if (idx >= 0) db.asistencia[idx].ESTADO = val;
    else db.asistencia.push({ ID_EST: idEst, ID_CURSO: idCur, FECHA: fecha, ESTADO: val });

    guardarDBLocal(db);
    renderizarVistaAsistencia();
    await enviarConRespaldoOffline('guardarAsistenciaLote', {
      registros: [{ ID_EST: idEst, ID_CURSO: idCur, FECHA: fecha, ESTADO: val }]
    });
  });

  // Exportadores Módulo 2 (Solo días registrados dentro del rango de fechas)
  document.getElementById('btnExportAsisExcel').addEventListener('click', () => {
    const db = obtenerDBLocal();
    exportarAsistenciaExcel(
      db,
      document.getElementById('asisSelectColegio').value,
      document.getElementById('asisSelectCurso').value,
      document.getElementById('asisFechaDesde').value,
      document.getElementById('asisFechaHasta').value
    );
  });

  document.getElementById('btnExportAsisPdf').addEventListener('click', () => {
    const db = obtenerDBLocal();
    exportarAsistenciaPDF(
      db,
      document.getElementById('asisSelectColegio').value,
      document.getElementById('asisSelectCurso').value,
      document.getElementById('asisFechaDesde').value,
      document.getElementById('asisFechaHasta').value
    );
  });
}
