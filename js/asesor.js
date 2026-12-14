import { generarId } from './config.js';
import { obtenerDBLocal, guardarDBLocal } from './storage.js';
import { enviarConRespaldoOffline } from './api.js';
import { calcularResumenAnualCurso } from './calculos.js';
import { exportarCentralizadorAsesorPDF } from './exportadores.js';
import { esc } from './utils.js';

const AREAS_BASE_SECUNDARIA = [
  { nombre: 'LENGUA CASTELLANA Y ORIGINARIA', sigla: 'LCO' },
  { nombre: 'LENGUA EXTRANJERA', sigla: 'LEX' },
  { nombre: 'CIENCIAS SOCIALES', sigla: 'SOC' },
  { nombre: 'EDUCACIÓN FÍSICA Y DEPORTES', sigla: 'EFD' },
  { nombre: 'EDUCACIÓN MUSICAL', sigla: 'EMU' },
  { nombre: 'ARTES PLÁSTICAS Y VISUALES', sigla: 'APV' },
  { nombre: 'MATEMÁTICA', sigla: 'MAT' },
  { nombre: 'BIOLOGÍA - GEOGRAFÍA', sigla: 'BIO' },
  { nombre: 'FÍSICA', sigla: 'FIS' },
  { nombre: 'QUÍMICA', sigla: 'QMC' },
  { nombre: 'COSMOVISIONES, FILOSOFÍA Y SICOLOGÍA', sigla: 'CFS' },
  { nombre: 'VALORES, ESPIRITUALIDADES Y RELIGIONES', sigla: 'VER' }
];

let estadoAsesor = {
  colsActivas: { t1: true, t2: true, t3: true, pa: true },
  busqueda: ''
};

function mayus(v) {
  return String(v ?? '').trim().toUpperCase();
}

function sanearNotaCien(raw) {
  const soloDigitos = String(raw ?? '').replace(/\D+/g, '');
  if (soloDigitos === '') return '';
  const num = Number(soloDigitos);
  if (isNaN(num)) return '';
  return Math.max(0, Math.min(100, Math.round(num)));
}

function esMenor51(val) {
  if (val === '' || val === null || val === undefined || val === '—') return false;
  const n = Number(String(val).replace(',', '.'));
  return !isNaN(n) && n < 51;
}

function tieneNumero(val) {
  if (val === '' || val === null || val === undefined) return false;
  return !isNaN(Number(String(val).replace(',', '.')));
}

function formatearHastaDosDecimales(num) {
  const redondeadoDos = Math.round(Number(num) * 100) / 100;
  return String(redondeadoDos).replace('.', ',');
}

export function inicializarModuloAsesor() {
  asignarEventosAsesor();
  refrescarFiltrosAsesor();
}

export function refrescarFiltrosAsesor() {
  const db = obtenerDBLocal();
  const selCol = document.getElementById('asesorSelectColegio');
  if (!selCol) return;

  const colActual = selCol.value;
  selCol.innerHTML = db.colegios.length
    ? db.colegios.map(c => `<option value="${esc(c.ID_COLEGIO)}">${esc(c.NOMBRE)} (${esc(c.GESTION)})</option>`).join('')
    : '<option value="">-- Sin colegios --</option>';

  if (colActual && db.colegios.some(c => c.ID_COLEGIO === colActual)) {
    selCol.value = colActual;
  }

  actualizarCursosAsesor();
}

function actualizarCursosAsesor() {
  const db = obtenerDBLocal();
  const idCol = document.getElementById('asesorSelectColegio').value;
  const selCur = document.getElementById('asesorSelectCurso');
  const curActual = selCur.value;

  const cursos = db.cursos.filter(c => c.ID_COLEGIO === idCol);
  selCur.innerHTML = cursos.length
    ? cursos.map(c => `<option value="${esc(c.ID_CURSO)}">${esc(c.CURSO)} — ${esc(c.AREA)}</option>`).join('')
    : '<option value="">-- Cree un curso para asesoría --</option>';

  if (curActual && cursos.some(c => c.ID_CURSO === curActual)) {
    selCur.value = curActual;
  }

  renderizarTodoAsesor();
}

function obtenerAreasOrdenadas(db, idCurso) {
  return (db.asesorAreas || [])
    .filter(a => a.ID_CURSO === idCurso)
    .sort((a, b) => Number(a.ORDEN || 0) - Number(b.ORDEN || 0));
}

function obtenerColsAreaSeleccionadas() {
  const orden = ['t1', 't2', 't3', 'pa'];
  const sel = orden.filter(k => estadoAsesor.colsActivas[k]);
  return sel.length ? sel : ['t1', 't2', 't3', 'pa'];
}

function obtenerDivisorTrimestresCurso(db, idCur, areasCurso) {
  const idsArea = new Set(areasCurso.map(a => String(a.ID_AREA_ASESOR)));
  const idsEst = new Set(
    db.estudiantes
      .filter(e => e.ID_CURSO === idCur && String(e.ESTADO || 'EFECTIVO').toUpperCase() !== 'RETIRADO')
      .map(e => String(e.ID_EST))
  );

  let hayT3 = false;
  let hayT2 = false;
  let hayT1 = false;

  (db.asesorNotas || []).forEach(n => {
    if (!idsArea.has(String(n.ID_AREA_ASESOR)) || !idsEst.has(String(n.ID_EST))) return;
    if (tieneNumero(n.T3)) hayT3 = true;
    if (tieneNumero(n.T2)) hayT2 = true;
    if (tieneNumero(n.T1)) hayT1 = true;
  });

  if (hayT3) return 3;
  if (hayT2) return 2;
  if (hayT1) return 1;
  return 1;
}

function calcularPA(n1, n2, n3, divisor) {
  const hayAlguna = tieneNumero(n1) || tieneNumero(n2) || tieneNumero(n3);
  if (!hayAlguna) return '';
  const v1 = tieneNumero(n1) ? Number(n1) : 0;
  const v2 = tieneNumero(n2) ? Number(n2) : 0;
  const v3 = tieneNumero(n3) ? Number(n3) : 0;

  const suma = divisor >= 3 ? (v1 + v2 + v3) : (divisor === 2 ? (v1 + v2) : v1);
  return Math.round(suma / divisor);
}

function calcularDatosCentralizador(db, idCol, idCur) {
  const areasTodas = obtenerAreasOrdenadas(db, idCur);
  const divisorTrimestres = obtenerDivisorTrimestresCurso(db, idCur, areasTodas);

  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && String(e.ESTADO || 'EFECTIVO').toUpperCase() !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  const mapaNotas = new Map();
  (db.asesorNotas || []).forEach(n => {
    mapaNotas.set(`${n.ID_EST}__${n.ID_AREA_ASESOR}`, {
      t1: tieneNumero(n.T1) ? Number(n.T1) : '',
      t2: tieneNumero(n.T2) ? Number(n.T2) : '',
      t3: tieneNumero(n.T3) ? Number(n.T3) : ''
    });
  });

  const filas = estudiantes.map(est => {
    const porArea = {};
    const notasPorPeriodo = { t1: [], t2: [], t3: [], pa: [] };
    const paExactosPorArea = [];

    areasTodas.forEach(area => {
      const reg = mapaNotas.get(`${est.ID_EST}__${area.ID_AREA_ASESOR}`) || { t1: '', t2: '', t3: '' };
      const pa = calcularPA(reg.t1, reg.t2, reg.t3, divisorTrimestres);
      porArea[area.ID_AREA_ASESOR] = { ...reg, pa };

      ['t1', 't2', 't3'].forEach(k => {
        if (tieneNumero(reg[k])) notasPorPeriodo[k].push(Number(reg[k]));
      });
      if (tieneNumero(pa)) notasPorPeriodo.pa.push(Number(pa));

      const hayAlgoArea = tieneNumero(reg.t1) || tieneNumero(reg.t2) || tieneNumero(reg.t3);
      if (hayAlgoArea) {
        const v1 = tieneNumero(reg.t1) ? Number(reg.t1) : 0;
        const v2 = tieneNumero(reg.t2) ? Number(reg.t2) : 0;
        const v3 = tieneNumero(reg.t3) ? Number(reg.t3) : 0;
        const sumaArea = divisorTrimestres >= 3 ? (v1 + v2 + v3) : (divisorTrimestres === 2 ? (v1 + v2) : v1);
        paExactosPorArea.push(sumaArea / divisorTrimestres);
      }
    });

    const resumenPeriodosEst = {};
    ['t1', 't2', 't3'].forEach(k => {
      const arr = notasPorPeriodo[k];
      if (!arr.length) {
        resumenPeriodosEst[k] = { prom: '', rep: '' };
      } else {
        const promRedondeado = Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
        const cantRep = arr.filter(v => v < 51).length;
        resumenPeriodosEst[k] = {
          prom: promRedondeado,
          rep: cantRep > 0 ? cantRep : ''
        };
      }
    });

    const p1 = tieneNumero(resumenPeriodosEst.t1.prom) ? Number(resumenPeriodosEst.t1.prom) : 0;
    const p2 = tieneNumero(resumenPeriodosEst.t2.prom) ? Number(resumenPeriodosEst.t2.prom) : 0;
    const p3 = tieneNumero(resumenPeriodosEst.t3.prom) ? Number(resumenPeriodosEst.t3.prom) : 0;
    const hayAlgoEnTrimestres = notasPorPeriodo.t1.length > 0 || notasPorPeriodo.t2.length > 0 || notasPorPeriodo.t3.length > 0;

    if (!hayAlgoEnTrimestres) {
      resumenPeriodosEst.pa = { prom: '', rep: '' };
    } else {
      const sumaTrimActivos = divisorTrimestres >= 3
        ? (p1 + p2 + p3)
        : (divisorTrimestres === 2 ? (p1 + p2) : p1);
      const promAnualEst = Math.round(sumaTrimActivos / divisorTrimestres);
      const cantRepAnual = notasPorPeriodo.pa.filter(v => v < 51).length;
      resumenPeriodosEst.pa = {
        prom: promAnualEst,
        rep: cantRepAnual > 0 ? cantRepAnual : ''
      };
    }

    // Promedio exclusivo para el cuadro de Mejores Promedios (hasta 2 decimales)
    const promedioHonorNum = paExactosPorArea.length
      ? (paExactosPorArea.reduce((a, b) => a + b, 0) / paExactosPorArea.length)
      : '';

    return {
      estudiante: est,
      porArea,
      resumenPeriodosEst,
      promedioHonorNum
    };
  });

  const promediosPorArea = {};
  areasTodas.forEach(area => {
    const calcCol = (campo) => {
      const nums = filas
        .map(f => f.porArea[area.ID_AREA_ASESOR]?.[campo])
        .filter(tieneNumero)
        .map(Number);
      return nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : '—';
    };
    promediosPorArea[area.ID_AREA_ASESOR] = {
      t1: calcCol('t1'),
      t2: calcCol('t2'),
      t3: calcCol('t3'),
      pa: calcCol('pa')
    };
  });

  const promediosResumenCurso = {};
  ['t1', 't2', 't3', 'pa'].forEach(k => {
    const nums = filas
      .map(f => f.resumenPeriodosEst[k]?.prom)
      .filter(tieneNumero)
      .map(Number);
    promediosResumenCurso[k] = nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : '—';
  });

  const promsEstudiantes = filas
    .map(f => f.resumenPeriodosEst.pa?.prom)
    .filter(tieneNumero)
    .map(Number);
  const promedioGeneralCurso = promsEstudiantes.length
    ? Math.round(promsEstudiantes.reduce((a, b) => a + b, 0) / promsEstudiantes.length)
    : '—';

  const mejoresPromedios = [...filas]
    .filter(f => tieneNumero(f.promedioHonorNum) && Number(f.promedioHonorNum) > 0)
    .sort((a, b) => Number(b.promedioHonorNum) - Number(a.promedioHonorNum))
    .slice(0, 10);

  return {
    areasTodas,
    divisorTrimestres,
    filas,
    promediosPorArea,
    promediosResumenCurso,
    promedioGeneralCurso,
    mejoresPromedios
  };
}

export function renderizarTodoAsesor() {
  const db = obtenerDBLocal();
  const idCol = document.getElementById('asesorSelectColegio')?.value;
  const idCur = document.getElementById('asesorSelectCurso')?.value;

  sincronizarCheckboxesTrimestre();
  renderizarGrillaAsesor(db, idCol, idCur);
  renderizarPieInferiorAsesor(db, idCol, idCur);
}

function sincronizarCheckboxesTrimestre() {
  ['t1', 't2', 't3', 'pa'].forEach(k => {
    const chk = document.querySelector(`input[name="chkAsesorCol"][value="${k}"]`);
    if (chk) chk.checked = Boolean(estadoAsesor.colsActivas[k]);
  });
}

function etiquetaResumenPeriodo(k) {
  return k === 'pa' ? 'AN' : k.toUpperCase();
}

function clasesNotaInput(val) {
  if (val === '' || val === null || val === undefined) return 'text-slate-800';
  return esMenor51(val) ? 'text-rose-600' : 'text-slate-800';
}

function clasesPA(val) {
  if (val === '' || val === null || val === undefined) return 'text-slate-400';
  return esMenor51(val) ? 'text-rose-600 font-black' : 'text-slate-900 font-black';
}

function clasesPromResumen(val) {
  if (val === '' || val === null || val === undefined) return 'text-slate-400 bg-emerald-50/30';
  return esMenor51(val)
    ? 'text-rose-700 font-black bg-rose-50'
    : 'text-emerald-950 font-black bg-emerald-50/70';
}

function renderizarGrillaAsesor(db, idCol, idCur) {
  const cont = document.getElementById('contenedorTablaAsesor');
  if (!cont) return;

  if (!idCol || !idCur) {
    cont.innerHTML = '<p class="p-8 text-center text-xs text-slate-400">Seleccione o cree un curso de asesoría.</p>';
    return;
  }

  const datos = calcularDatosCentralizador(db, idCol, idCur);
  const areas = datos.areasTodas;
  const colsArea = obtenerColsAreaSeleccionadas();

  let th1 = `
    <th rowspan="2" class="sticky left-0 z-20 bg-slate-900 text-white py-1.5 px-2 text-center border-r border-slate-700 w-8">N°</th>
    <th rowspan="2" class="sticky left-8 z-20 bg-slate-900 text-white py-1.5 px-3 text-left border-r border-slate-700 min-w-[205px]">APELLIDOS Y NOMBRES</th>
    <th rowspan="2" class="bg-slate-800 text-slate-200 py-1.5 px-2 text-center border-r border-slate-700 text-[10px]">RUDE</th>
    <th rowspan="2" class="bg-slate-800 text-slate-200 py-1.5 px-1.5 text-center border-r border-slate-700 text-[10px]">G</th>
  `;
  let th2 = '';

  areas.forEach((area, idx) => {
    th1 += `
      <th colspan="${colsArea.length}" title="${esc(area.NOMBRE)}" class="bg-indigo-950 text-white py-1 px-1 text-center border-r border-indigo-700">
        <div class="text-xs font-black leading-tight">${esc(area.SIGLA)}</div>
        <div class="inline-flex items-center justify-center gap-0.5 mt-0.5 bg-indigo-900/90 rounded px-1 py-0.5">
          <button type="button" data-asesor-subir="${esc(area.ID_AREA_ASESOR)}" ${idx === 0 ? 'disabled' : ''}
            title="Mover izquierda" class="px-0.5 text-[10px] text-indigo-100 hover:bg-indigo-700 rounded disabled:opacity-30 font-black">◀</button>
          <button type="button" data-asesor-bajar="${esc(area.ID_AREA_ASESOR)}" ${idx === areas.length - 1 ? 'disabled' : ''}
            title="Mover derecha" class="px-0.5 text-[10px] text-indigo-100 hover:bg-indigo-700 rounded disabled:opacity-30 font-black">▶</button>
          <button type="button" data-asesor-jalar="${esc(area.ID_AREA_ASESOR)}"
            title="Jalar notas desde mi sábana" class="px-0.5 text-[10px] text-amber-300 hover:bg-indigo-700 rounded font-bold">⚡</button>
          <button type="button" data-asesor-edit-area="${esc(area.ID_AREA_ASESOR)}"
            title="Editar materia" class="px-0.5 text-[10px] text-sky-200 hover:bg-indigo-700 rounded font-bold">✏️</button>
          <button type="button" data-asesor-del-area="${esc(area.ID_AREA_ASESOR)}"
            title="Eliminar materia" class="px-0.5 text-[10px] text-rose-300 hover:bg-rose-900 rounded font-black">×</button>
        </div>
      </th>
    `;
    colsArea.forEach(c => {
      const esPA = c === 'pa';
      th2 += `<th class="${esPA ? 'bg-slate-700 text-amber-300 font-black' : 'bg-slate-200 text-slate-800 font-bold'} py-1 px-0.5 text-center border-r border-slate-300 text-[10px] min-w-[50px]">${c.toUpperCase()}</th>`;
    });
  });

  colsArea.forEach(k => {
    const etq = etiquetaResumenPeriodo(k);
    th1 += `
      <th rowspan="2" class="bg-slate-800 text-white py-2 px-0.5 text-center border-r border-slate-600 min-w-[30px] align-bottom">
        <div class="flex flex-col items-center justify-end h-12">
          <span class="[writing-mode:vertical-rl] rotate-180 text-[9px] font-black tracking-wider leading-none">PROM ${etq}</span>
        </div>
      </th>
      <th rowspan="2" class="bg-slate-700 text-amber-200 py-2 px-0.5 text-center border-r border-slate-600 min-w-[28px] align-bottom">
        <div class="flex flex-col items-center justify-end h-12">
          <span class="[writing-mode:vertical-rl] rotate-180 text-[9px] font-black tracking-wider leading-none">REP ${etq}</span>
        </div>
      </th>
    `;
  });

  const filtroTxt = estadoAsesor.busqueda.toLowerCase();
  const filasFiltradas = datos.filas.filter(f =>
    String(f.estudiante.APELLIDOS_NOMBRES).toLowerCase().includes(filtroTxt)
  );

  const tbody = filasFiltradas.map((f, rIdx) => {
    const est = f.estudiante;
    let cIdx = 0;
    let celdas = `
      <td class="sticky left-0 z-10 bg-white py-0.5 px-2 text-center text-slate-400 font-mono border-r border-slate-200">${rIdx + 1}</td>
      <td class="sticky left-8 z-10 bg-white py-0.5 px-3 font-semibold text-slate-800 border-r border-slate-200 whitespace-nowrap">${esc(mayus(est.APELLIDOS_NOMBRES))}</td>
      <td class="py-0.5 px-2 text-center font-mono text-[10px] text-slate-500 border-r border-slate-200">${esc(est.RUDE || '')}</td>
      <td class="py-0.5 px-1.5 text-center font-bold text-slate-600 border-r border-slate-200">${esc(est.GENERO || '-')}</td>
    `;

    areas.forEach(area => {
      const reg = f.porArea[area.ID_AREA_ASESOR] || { t1: '', t2: '', t3: '', pa: '' };
      colsArea.forEach(c => {
        if (c === 'pa') {
          const valPA = reg.pa;
          celdas += `<td data-pa-celda="${esc(est.ID_EST)}__${esc(area.ID_AREA_ASESOR)}" class="py-0.5 px-1 text-center bg-slate-100 border-r border-slate-300 min-w-[50px] text-[11px] ${clasesPA(valPA)}">${valPA}</td>`;
        } else {
          const val = reg[c];
          celdas += `
            <td class="p-0 text-center border-r border-slate-200 min-w-[50px]">
              <input type="text" inputmode="numeric" maxlength="3" autocomplete="off"
                data-asesor-est="${esc(est.ID_EST)}"
                data-asesor-area="${esc(area.ID_AREA_ASESOR)}"
                data-asesor-trim="${c}"
                data-row="${rIdx}" data-col="${cIdx++}"
                value="${val}"
                class="celda-nota-asesor w-full h-7 px-0 text-center bg-transparent text-[11px] font-bold outline-none focus:bg-indigo-50 focus:ring-2 focus:ring-inset focus:ring-indigo-600 ${clasesNotaInput(val)}">
            </td>
          `;
        }
      });
    });

    colsArea.forEach(k => {
      const resP = f.resumenPeriodosEst[k] || { prom: '', rep: '' };
      const clsRep = resP.rep !== '' ? 'text-rose-700 font-black bg-rose-100/70' : 'text-slate-400 bg-white';
      celdas += `
        <td data-prom-celda="${esc(est.ID_EST)}__${k}" class="py-0.5 px-1 text-center border-r border-slate-200 min-w-[36px] text-[11px] ${clasesPromResumen(resP.prom)}">${resP.prom}</td>
        <td data-rep-celda="${esc(est.ID_EST)}__${k}" class="py-0.5 px-1 text-center border-r border-slate-300 min-w-[30px] text-[11px] ${clsRep}">${resP.rep}</td>
      `;
    });

    return `<tr class="border-b border-slate-200 hover:bg-slate-50">${celdas}</tr>`;
  }).join('');

  let filaPromedios = `
    <tr class="bg-slate-200 font-black text-slate-900 border-t-2 border-slate-400">
      <td colspan="4" class="sticky left-0 z-10 bg-slate-200 py-1.5 px-3 text-right border-r border-slate-300">PROMEDIOS POR ÁREA</td>
  `;
  areas.forEach(area => {
    const pArea = datos.promediosPorArea[area.ID_AREA_ASESOR] || {};
    colsArea.forEach(c => {
      const vProm = pArea[c] ?? '—';
      const rojo = esMenor51(vProm);
      filaPromedios += `<td class="py-1.5 px-1 text-center border-r border-slate-300 ${c === 'pa' ? 'bg-slate-300' : ''} ${rojo ? 'text-rose-600 font-black' : 'text-slate-900 font-black'}">${vProm}</td>`;
    });
  });
  colsArea.forEach(k => {
    const vRes = datos.promediosResumenCurso[k] ?? '—';
    const rojoRes = esMenor51(vRes);
    filaPromedios += `
      <td class="py-1.5 px-1 text-center bg-slate-300 border-r border-slate-400 font-black ${rojoRes ? 'text-rose-600' : 'text-slate-900'}">${vRes}</td>
      <td class="py-1.5 px-1 text-center bg-slate-300 border-r border-slate-400"></td>
    `;
  });
  filaPromedios += '</tr>';

  cont.innerHTML = `
    <table class="w-full text-xs border-collapse">
      <thead class="sticky top-0 z-20 shadow-xs">
        <tr>${th1}</tr>
        <tr>${th2}</tr>
      </thead>
      <tbody>
        ${tbody || '<tr><td colspan="12" class="p-6 text-center text-slate-400">Sin estudiantes en este curso.</td></tr>'}
        ${filasFiltradas.length ? filaPromedios : ''}
      </tbody>
    </table>
  `;
}

function renderizarPieInferiorAsesor(db, idCol, idCur) {
  const cont = document.getElementById('pieInferiorAsesor');
  if (!cont) return;

  if (!idCol || !idCur) {
    cont.innerHTML = '';
    return;
  }

  const datos = calcularDatosCentralizador(db, idCol, idCur);
  const areas = obtenerAreasOrdenadas(db, idCur);
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idCol);
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const gestion = colegio ? mayus(colegio.GESTION || '') : '';
  const nombreCurso = curso ? mayus(curso.CURSO || '') : '';
  const rojoPromGral = esMenor51(datos.promedioGeneralCurso);

  const filasMaterias = areas.length
    ? areas.map((a, idx) => `
        <tr class="border-b border-slate-200 hover:bg-slate-50">
          <td class="py-1.5 px-2 text-center font-mono text-[11px] text-slate-500 border-r border-slate-200">${idx + 1}</td>
          <td class="py-1.5 px-2 text-center font-black text-indigo-950 border-r border-slate-200 whitespace-nowrap">${esc(a.SIGLA)}</td>
          <td class="py-1.5 px-3 font-semibold text-slate-800 border-r border-slate-200">${esc(a.NOMBRE)}</td>
          <td class="py-1.5 px-2 text-center whitespace-nowrap">
            <button type="button" data-asesor-subir="${esc(a.ID_AREA_ASESOR)}" ${idx === 0 ? 'disabled' : ''} title="Subir" class="px-1.5 py-0.5 text-[11px] font-black text-slate-700 hover:bg-slate-200 rounded disabled:opacity-30">▲</button>
            <button type="button" data-asesor-bajar="${esc(a.ID_AREA_ASESOR)}" ${idx === areas.length - 1 ? 'disabled' : ''} title="Bajar" class="px-1.5 py-0.5 text-[11px] font-black text-slate-700 hover:bg-slate-200 rounded disabled:opacity-30">▼</button>
            <button type="button" data-asesor-jalar="${esc(a.ID_AREA_ASESOR)}" title="Jalar notas" class="px-1.5 py-0.5 text-[11px] font-bold text-amber-700 hover:bg-amber-100 rounded">⚡</button>
            <button type="button" data-asesor-edit-area="${esc(a.ID_AREA_ASESOR)}" title="Editar" class="px-1.5 py-0.5 text-[11px] font-bold text-indigo-600 hover:bg-indigo-100 rounded">✏️</button>
            <button type="button" data-asesor-del-area="${esc(a.ID_AREA_ASESOR)}" title="Eliminar" class="px-1.5 py-0.5 text-xs font-black text-rose-600 hover:bg-rose-100 rounded">×</button>
          </td>
        </tr>
      `).join('')
    : `<tr><td colspan="4" class="py-4 px-3 text-center text-slate-400 italic">Sin áreas registradas en este curso.</td></tr>`;

  const filasTop = datos.mejoresPromedios.length
    ? datos.mejoresPromedios.map((m, i) => `
        <tr class="border-b border-slate-200 hover:bg-slate-50">
          <td class="py-1.5 px-2 text-center font-black text-slate-700 border-r border-slate-200">${i + 1}</td>
          <td class="py-1.5 px-3 font-semibold text-slate-800 border-r border-slate-200">${esc(mayus(m.estudiante.APELLIDOS_NOMBRES))}</td>
          <td class="py-1.5 px-2 text-center font-black whitespace-nowrap ${esMenor51(m.promedioHonorNum) ? 'text-rose-600' : 'text-indigo-950'}">${formatearHastaDosDecimales(m.promedioHonorNum)}</td>
        </tr>
      `).join('')
    : `<tr><td colspan="3" class="py-4 px-3 text-center text-slate-400 italic">Ingrese notas trimestrales para calcular los mejores promedios.</td></tr>`;

  cont.innerHTML = `
    <div class="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
      <div class="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div class="bg-slate-800 text-white px-3.5 py-2 text-xs font-black tracking-wide flex items-center justify-between">
          <span>ÁREAS / MATERIAS DEL CURSO (${areas.length})</span>
          <span class="text-[10px] font-bold text-amber-300">CÁLCULO ENTRE ${datos.divisorTrimestres}</span>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-xs border-collapse">
            <thead class="bg-slate-100 text-slate-800 border-b border-slate-300">
              <tr>
                <th class="py-1.5 px-2 text-center border-r border-slate-300 w-10">#</th>
                <th class="py-1.5 px-2 text-center border-r border-slate-300 w-16">SIGLA</th>
                <th class="py-1.5 px-3 text-left border-r border-slate-300">ÁREA / MATERIA</th>
                <th class="py-1.5 px-2 text-center w-28">ACCIONES</th>
              </tr>
            </thead>
            <tbody>${filasMaterias}</tbody>
          </table>
        </div>
      </div>

      <div class="xl:col-span-6 space-y-3">
        <div class="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
          <div class="text-xs font-black text-slate-900">GESTIÓN ${esc(gestion)} • CURSO: ${esc(nombreCurso)}</div>
          <div class="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
            <span>PROMEDIO GENERAL:</span>
            <span class="font-black text-sm px-2.5 py-0.5 rounded-lg border ${rojoPromGral ? 'text-rose-700 bg-rose-50 border-rose-200' : 'text-emerald-800 bg-emerald-50 border-emerald-200'}">${esc(datos.promedioGeneralCurso)}</span>
          </div>
        </div>

        <div class="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div class="bg-indigo-950 text-white px-3.5 py-2 text-xs font-black tracking-wide">
            MEJORES PROMEDIOS
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-xs border-collapse">
              <thead class="bg-slate-100 text-slate-800 border-b border-slate-300">
                <tr>
                  <th class="py-1.5 px-2 text-center border-r border-slate-300 w-10">N°</th>
                  <th class="py-1.5 px-3 text-left border-r border-slate-300">APELLIDOS Y NOMBRES</th>
                  <th class="py-1.5 px-2 text-center w-24">P. A.</th>
                </tr>
              </thead>
              <tbody>${filasTop}</tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;
}

function moverAceldaEditable(contTabla, rInicio, cInicio, dir) {
  const maxRows = contTabla.querySelectorAll('tbody tr').length - 1;
  const inputs = Array.from(contTabla.querySelectorAll('input.celda-nota-asesor'));
  const maxCol = inputs.reduce((m, el) => Math.max(m, Number(el.dataset.col)), 0);

  if (dir === 'down' || dir === 'enter' || dir === 'up') {
    const paso = dir === 'up' ? -1 : 1;
    let r = rInicio + paso;
    while (r >= 0 && r <= maxRows) {
      const target = contTabla.querySelector(`input.celda-nota-asesor[data-row="${r}"][data-col="${cInicio}"]`);
      if (target) {
        target.focus();
        return;
      }
      r += paso;
    }
    return;
  }

  const pasoCol = dir === 'left' ? -1 : 1;
  let c = cInicio + pasoCol;
  while (c >= 0 && c <= maxCol) {
    const target = contTabla.querySelector(`input.celda-nota-asesor[data-row="${rInicio}"][data-col="${c}"]`);
    if (target) {
      target.focus();
      return;
    }
    c += pasoCol;
  }
}

function refrescarCalculosEnVivo(db, idCol, idCur, idEst, idArea) {
  const datos = calcularDatosCentralizador(db, idCol, idCur);
  const filaEst = datos.filas.find(f => String(f.estudiante.ID_EST) === String(idEst));
  const contTabla = document.getElementById('contenedorTablaAsesor');

  if (filaEst && contTabla) {
    const paCelda = contTabla.querySelector(`[data-pa-celda="${idEst}__${idArea}"]`);
    if (paCelda) {
      const valPA = filaEst.porArea[idArea]?.pa ?? '';
      paCelda.textContent = valPA;
      paCelda.className = `py-0.5 px-1 text-center bg-slate-100 border-r border-slate-300 min-w-[50px] text-[11px] ${clasesPA(valPA)}`;
    }

    ['t1', 't2', 't3', 'pa'].forEach(k => {
      const resP = filaEst.resumenPeriodosEst[k];
      if (!resP) return;
      const promEl = contTabla.querySelector(`[data-prom-celda="${idEst}__${k}"]`);
      if (promEl) {
        promEl.textContent = resP.prom;
        promEl.className = `py-0.5 px-1 text-center border-r border-slate-200 min-w-[36px] text-[11px] ${clasesPromResumen(resP.prom)}`;
      }
      const repEl = contTabla.querySelector(`[data-rep-celda="${idEst}__${k}"]`);
      if (repEl) {
        repEl.textContent = resP.rep;
        repEl.className = `py-0.5 px-1 text-center border-r border-slate-300 min-w-[30px] text-[11px] ${
          resP.rep !== '' ? 'text-rose-700 font-black bg-rose-100/70' : 'text-slate-400 bg-white'
        }`;
      }
    });

    const areas = datos.areasTodas;
    const colsArea = obtenerColsAreaSeleccionadas();
    const filaPromTr = contTabla.querySelector('tbody tr:last-child');
    if (filaPromTr) {
      const celdasProm = filaPromTr.querySelectorAll('td');
      let idxTd = 1;
      areas.forEach(area => {
        const pA = datos.promediosPorArea[area.ID_AREA_ASESOR] || {};
        colsArea.forEach(c => {
          const td = celdasProm[idxTd++];
          if (td) {
            const v = pA[c] ?? '—';
            td.textContent = v;
            td.className = `py-1.5 px-1 text-center border-r border-slate-300 ${c === 'pa' ? 'bg-slate-300' : ''} ${esMenor51(v) ? 'text-rose-600 font-black' : 'text-slate-900 font-black'}`;
          }
        });
      });
      colsArea.forEach(k => {
        const tdProm = celdasProm[idxTd++];
        if (tdProm) {
          const v = datos.promediosResumenCurso[k] ?? '—';
          tdProm.textContent = v;
          tdProm.className = `py-1.5 px-1 text-center bg-slate-300 border-r border-slate-400 font-black ${esMenor51(v) ? 'text-rose-600' : 'text-slate-900'}`;
        }
        idxTd++;
      });
    }
  }

  renderizarPieInferiorAsesor(db, idCol, idCur);
}

function asignarEventosAsesor() {
  document.getElementById('asesorSelectColegio')?.addEventListener('change', actualizarCursosAsesor);
  document.getElementById('asesorSelectCurso')?.addEventListener('change', () => renderizarTodoAsesor());

  document.getElementById('txtBuscarEstAsesor')?.addEventListener('input', (e) => {
    estadoAsesor.busqueda = e.target.value;
    renderizarTodoAsesor();
  });

  document.querySelectorAll('input[name="chkAsesorCol"]').forEach(chk => {
    chk.addEventListener('change', () => {
      const clave = chk.value;
      const marcados = Array.from(document.querySelectorAll('input[name="chkAsesorCol"]:checked')).map(x => x.value);
      if (!marcados.length) {
        chk.checked = true;
        return;
      }
      estadoAsesor.colsActivas[clave] = chk.checked;
      renderizarTodoAsesor();
    });
  });

  document.getElementById('btnAsesorColsTodos')?.addEventListener('click', () => {
    estadoAsesor.colsActivas = { t1: true, t2: true, t3: true, pa: true };
    renderizarTodoAsesor();
  });

  document.getElementById('formAreaAsesor')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const idCur = document.getElementById('asesorSelectCurso').value;
    if (!idCur) return alert('Seleccione o cree un curso primero.');

    const db = obtenerDBLocal();
    const idEdit = document.getElementById('hdnIdAreaAsesor').value;
    const nombre = mayus(document.getElementById('txtNombreAreaAsesor').value);
    const sigla = mayus(document.getElementById('txtSiglaAreaAsesor').value);
    if (!nombre || !sigla) return;

    const existentes = obtenerAreasOrdenadas(db, idCur);
    const areaExistente = idEdit ? existentes.find(a => a.ID_AREA_ASESOR === idEdit) : null;

    const registro = {
      ID_AREA_ASESOR: idEdit || generarId('AAREA'),
      ID_CURSO: idCur,
      NOMBRE: nombre,
      SIGLA: sigla,
      ORDEN: areaExistente ? Number(areaExistente.ORDEN) : (existentes.length + 1)
    };

    db.asesorAreas = db.asesorAreas || [];
    const idx = db.asesorAreas.findIndex(a => a.ID_AREA_ASESOR === registro.ID_AREA_ASESOR);
    if (idx >= 0) db.asesorAreas[idx] = registro;
    else db.asesorAreas.push(registro);

    guardarDBLocal(db);
    e.target.reset();
    document.getElementById('hdnIdAreaAsesor').value = '';
    renderizarTodoAsesor();
    await enviarConRespaldoOffline('guardarAsesorArea', { payload: registro });
  });

  document.getElementById('btnCargarAreasBaseAsesor')?.addEventListener('click', async () => {
    const idCur = document.getElementById('asesorSelectCurso').value;
    if (!idCur) return alert('Seleccione o cree un curso primero.');
    const db = obtenerDBLocal();
    db.asesorAreas = db.asesorAreas || [];

    const existentes = obtenerAreasOrdenadas(db, idCur);
    const siglasYa = new Set(existentes.map(a => mayus(a.SIGLA)));
    let orden = existentes.length;
    const nuevas = [];

    AREAS_BASE_SECUNDARIA.forEach(item => {
      if (!siglasYa.has(item.sigla)) {
        orden++;
        const reg = {
          ID_AREA_ASESOR: generarId('AAREA'),
          ID_CURSO: idCur,
          NOMBRE: item.nombre,
          SIGLA: item.sigla,
          ORDEN: orden
        };
        db.asesorAreas.push(reg);
        nuevas.push(reg);
      }
    });

    if (!nuevas.length) return alert('Todas las áreas base ya están agregadas en este curso.');
    guardarDBLocal(db);
    renderizarTodoAsesor();
    for (const reg of nuevas) {
      await enviarConRespaldoOffline('guardarAsesorArea', { payload: reg });
    }
  });

  document.getElementById('btnNuevoCursoAsesor')?.addEventListener('click', async () => {
    const idCol = document.getElementById('asesorSelectColegio').value;
    if (!idCol) return alert('Seleccione una Unidad Educativa primero.');
    const nombre = prompt('Nombre del curso (ej. 6TO A):');
    if (!nombre || !nombre.trim()) return;

    const db = obtenerDBLocal();
    const nuevoCurso = {
      ID_CURSO: generarId('CUR'),
      ID_COLEGIO: idCol,
      CURSO: mayus(nombre),
      AREA: 'ASESORÍA',
      DIAS_CLASE: 'LUN,MIE,VIE'
    };
    db.cursos.push(nuevoCurso);
    guardarDBLocal(db);
    actualizarCursosAsesor();
    document.getElementById('asesorSelectCurso').value = nuevoCurso.ID_CURSO;
    renderizarTodoAsesor();
    await enviarConRespaldoOffline('guardarCurso', { payload: nuevoCurso });
  });

  document.getElementById('btnAgregarEstAsesor')?.addEventListener('click', async () => {
    const idCur = document.getElementById('asesorSelectCurso').value;
    if (!idCur) return alert('Seleccione o cree un curso primero.');
    const nombre = prompt('Apellidos y Nombres del estudiante:');
    if (!nombre || !nombre.trim()) return;
    const genero = mayus(prompt('Género (M o F):', 'M') || 'M') === 'F' ? 'F' : 'M';
    const rude = mayus(prompt('Código RUDE (opcional):', '') || '');

    const db = obtenerDBLocal();
    const nuevoEst = {
      ID_EST: generarId('EST'),
      ID_CURSO: idCur,
      RUDE: rude,
      APELLIDOS_NOMBRES: mayus(nombre),
      GENERO: genero,
      CI: '',
      FECHA_NAC: '',
      ESTADO: 'EFECTIVO'
    };
    db.estudiantes.push(nuevoEst);
    guardarDBLocal(db);
    renderizarTodoAsesor();
    await enviarConRespaldoOffline('guardarEstudiante', { payload: nuevoEst });
  });

  document.getElementById('filePdfSieAsesor')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    const idCol = document.getElementById('asesorSelectColegio').value;
    const idCur = document.getElementById('asesorSelectCurso').value;
    if (!file || !idCol || !idCur) {
      e.target.value = '';
      return alert('Seleccione Unidad Educativa y Curso primero.');
    }

    try {
      const buffer = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
      const itemsTodos = [];
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        content.items.forEach(it => {
          const str = it.str.trim();
          if (str) itemsTodos.push({ pagina: p, x: it.transform[4], y: it.transform[5], str });
        });
      }

      const db = obtenerDBLocal();
      const anclasRude = itemsTodos
        .filter(it => /^\d{11,20}[A-Z]?$/i.test(it.str))
        .sort((a, b) => (a.pagina - b.pagina) || (b.y - a.y));

      const rudesExistentes = new Set(
        db.estudiantes.filter(st => st.ID_CURSO === idCur && st.RUDE).map(st => mayus(st.RUDE))
      );

      const nuevos = [];
      anclasRude.forEach((ancla, idx) => {
        const siguiente = anclasRude[idx + 1];
        const yLimiteInf = (siguiente && siguiente.pagina === ancla.pagina) ? (ancla.y + siguiente.y) / 2 : ancla.y - 28;
        const celdasFila = itemsTodos
          .filter(it => it.pagina === ancla.pagina && it.y <= ancla.y + 12 && it.y >= yLimiteInf)
          .sort((a, b) => a.x - b.x);
        const textoFila = celdasFila.map(it => it.str).join(' ');
        if (!/\bEFECTIVO\b/i.test(textoFila)) return;

        const rude = mayus(ancla.str);
        if (rudesExistentes.has(rude)) return;

        const itemCi = celdasFila.find(it => it.x > ancla.x + 20 && it.x < ancla.x + 135 && /^\d{5,10}(-[A-Z0-9]{1,2})?$/i.test(it.str));
        const itemGen = celdasFila.find(it => it.x > ancla.x + 120 && (it.str === 'M' || it.str === 'F'));
        const xIni = itemCi ? itemCi.x + 15 : ancla.x + 70;
        const xFin = itemGen ? itemGen.x - 5 : xIni + 155;
        const nombreCompleto = celdasFila
          .filter(it => it.x >= xIni && it.x <= xFin && !/^\d+$/.test(it.str))
          .sort((a, b) => (b.y - a.y) || (a.x - b.x))
          .map(it => it.str).join(' ').replace(/\s+/g, ' ').trim();

        if (nombreCompleto.length >= 4) {
          rudesExistentes.add(rude);
          nuevos.push({
            ID_EST: generarId('EST'),
            ID_CURSO: idCur,
            RUDE: rude,
            APELLIDOS_NOMBRES: mayus(nombreCompleto),
            GENERO: itemGen ? itemGen.str : '',
            CI: itemCi ? itemCi.str : '',
            FECHA_NAC: '',
            ESTADO: 'EFECTIVO'
          });
        }
      });

      if (nuevos.length) {
        db.estudiantes.push(...nuevos);
        guardarDBLocal(db);
        renderizarTodoAsesor();
        await enviarConRespaldoOffline('guardarEstudiantesLote', { estudiantes: nuevos });
      }
      e.target.value = '';
      alert(`✅ Se importaron ${nuevos.length} estudiantes efectivos al curso.`);
    } catch (err) {
      e.target.value = '';
      alert('Error al leer PDF SIE: ' + err.message);
    }
  });

  document.getElementById('btnExportAsesorPdf')?.addEventListener('click', () => {
    const db = obtenerDBLocal();
    const idCol = document.getElementById('asesorSelectColegio').value;
    const idCur = document.getElementById('asesorSelectCurso').value;
    const datos = calcularDatosCentralizador(db, idCol, idCur);
    if (!datos.areasTodas.length) {
      return alert('Agregue al menos un área/materia antes de exportar.');
    }

    exportarCentralizadorAsesorPDF(db, idCol, idCur, {
      colsArea: obtenerColsAreaSeleccionadas(),
      datos
    });
  });

  const manejarAccionArea = async (e) => {
    const db = obtenerDBLocal();
    const idCol = document.getElementById('asesorSelectColegio').value;
    const idCur = document.getElementById('asesorSelectCurso').value;

    const btnSubir = e.target.closest('[data-asesor-subir]');
    const btnBajar = e.target.closest('[data-asesor-bajar]');
    if (btnSubir || btnBajar) {
      const idArea = (btnSubir || btnBajar).dataset.asesorSubir || (btnSubir || btnBajar).dataset.asesorBajar;
      const lista = obtenerAreasOrdenadas(db, idCur);
      const idx = lista.findIndex(a => a.ID_AREA_ASESOR === idArea);
      const destino = btnSubir ? idx - 1 : idx + 1;
      if (idx < 0 || destino < 0 || destino >= lista.length) return;

      [lista[idx], lista[destino]] = [lista[destino], lista[idx]];
      lista.forEach((item, i) => { item.ORDEN = i + 1; });
      guardarDBLocal(db);
      renderizarTodoAsesor();
      for (const item of [lista[idx], lista[destino]]) {
        await enviarConRespaldoOffline('guardarAsesorArea', { payload: item });
      }
      return;
    }

    const btnEdit = e.target.closest('[data-asesor-edit-area]');
    if (btnEdit) {
      const area = (db.asesorAreas || []).find(a => a.ID_AREA_ASESOR === btnEdit.dataset.asesorEditArea);
      if (!area) return;
      document.getElementById('hdnIdAreaAsesor').value = area.ID_AREA_ASESOR;
      document.getElementById('txtNombreAreaAsesor').value = area.NOMBRE;
      document.getElementById('txtSiglaAreaAsesor').value = area.SIGLA;
      document.getElementById('txtNombreAreaAsesor').focus();
      return;
    }

    const btnDel = e.target.closest('[data-asesor-del-area]');
    if (btnDel) {
      const idArea = btnDel.dataset.asesorDelArea;
      const area = (db.asesorAreas || []).find(a => a.ID_AREA_ASESOR === idArea);
      if (!confirm(`¿Eliminar el área "${area ? area.NOMBRE : ''}" y sus notas centralizadas?`)) return;
      db.asesorAreas = (db.asesorAreas || []).filter(a => a.ID_AREA_ASESOR !== idArea);
      db.asesorNotas = (db.asesorNotas || []).filter(n => n.ID_AREA_ASESOR !== idArea);
      guardarDBLocal(db);
      renderizarTodoAsesor();
      await enviarConRespaldoOffline('eliminarAsesorArea', { id: idArea });
      return;
    }

    const btnJalar = e.target.closest('[data-asesor-jalar]');
    if (btnJalar) {
      const idArea = btnJalar.dataset.asesorJalar;
      const area = (db.asesorAreas || []).find(a => a.ID_AREA_ASESOR === idArea);
      if (!confirm(`¿Importar las notas trimestrales de tu sábana docente hacia "${area?.SIGLA || 'esta área'}"?`)) return;

      const resumenDocente = calcularResumenAnualCurso(db, idCol, idCur);
      const pers = resumenDocente.periodos || [];
      db.asesorNotas = db.asesorNotas || [];
      const lote = [];

      resumenDocente.resumen.forEach(r => {
        const idEst = r.estudiante.ID_EST;
        const t1 = pers[0] ? (r.notasPeriodos[pers[0].ID_PERIODO] ?? '') : '';
        const t2 = pers[1] ? (r.notasPeriodos[pers[1].ID_PERIODO] ?? '') : '';
        const t3 = pers[2] ? (r.notasPeriodos[pers[2].ID_PERIODO] ?? '') : '';

        const reg = { ID_EST: idEst, ID_AREA_ASESOR: idArea, T1: t1 || '', T2: t2 || '', T3: t3 || '' };
        const idx = db.asesorNotas.findIndex(n => n.ID_EST === idEst && n.ID_AREA_ASESOR === idArea);
        if (idx >= 0) db.asesorNotas[idx] = reg;
        else db.asesorNotas.push(reg);
        lote.push(reg);
      });

      guardarDBLocal(db);
      renderizarTodoAsesor();
      if (lote.length) {
        await enviarConRespaldoOffline('guardarAsesorNotasLote', { notas: lote });
      }
    }
  };

  document.getElementById('contenedorTablaAsesor')?.addEventListener('click', manejarAccionArea);
  document.getElementById('pieInferiorAsesor')?.addEventListener('click', manejarAccionArea);

  const contTabla = document.getElementById('contenedorTablaAsesor');

  contTabla?.addEventListener('input', (e) => {
    if (!e.target.classList.contains('celda-nota-asesor')) return;
    const limpio = sanearNotaCien(e.target.value);
    const textoLimpio = limpio === '' ? '' : String(limpio);
    if (textoLimpio !== e.target.value) {
      e.target.value = textoLimpio;
    }
    e.target.classList.remove('text-rose-600', 'text-slate-800');
    e.target.classList.add(esMenor51(textoLimpio) ? 'text-rose-600' : 'text-slate-800');
  });

  contTabla?.addEventListener('keydown', (e) => {
    if (!e.target.classList.contains('celda-nota-asesor')) return;
    const r = Number(e.target.dataset.row);
    const c = Number(e.target.dataset.col);

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      moverAceldaEditable(contTabla, r, c, 'up');
    } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault();
      moverAceldaEditable(contTabla, r, c, e.key === 'Enter' ? 'enter' : 'down');
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      moverAceldaEditable(contTabla, r, c, 'left');
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      moverAceldaEditable(contTabla, r, c, 'right');
    }
  });

  contTabla?.addEventListener('paste', async (e) => {
    if (!e.target.classList.contains('celda-nota-asesor')) return;
    const texto = (e.clipboardData || window.clipboardData).getData('text');
    if (!texto || (!texto.includes('\n') && !texto.includes('\t'))) return;
    e.preventDefault();

    const rIni = Number(e.target.dataset.row);
    const cIni = Number(e.target.dataset.col);
    const filas = texto.replace(/\r/g, '').split('\n').filter((l, i, arr) => !(i === arr.length - 1 && l.trim() === ''));

    const db = obtenerDBLocal();
    const idCol = document.getElementById('asesorSelectColegio').value;
    const idCur = document.getElementById('asesorSelectCurso').value;
    db.asesorNotas = db.asesorNotas || [];
    const modificados = new Map();

    filas.forEach((linea, dr) => {
      linea.split('\t').forEach((valRaw, dc) => {
        const inp = contTabla.querySelector(`input.celda-nota-asesor[data-row="${rIni + dr}"][data-col="${cIni + dc}"]`);
        if (!inp) return;
        const val = sanearNotaCien(valRaw.trim().replace(',', '.'));
        const idEst = inp.dataset.asesorEst;
        const idArea = inp.dataset.asesorArea;
        const trim = inp.dataset.asesorTrim.toUpperCase();

        let reg = db.asesorNotas.find(n => n.ID_EST === idEst && n.ID_AREA_ASESOR === idArea);
        if (!reg) {
          reg = { ID_EST: idEst, ID_AREA_ASESOR: idArea, T1: '', T2: '', T3: '' };
          db.asesorNotas.push(reg);
        }
        reg[trim] = val;
        modificados.set(`${idEst}__${idArea}`, reg);
      });
    });

    if (modificados.size) {
      guardarDBLocal(db);
      renderizarGrillaAsesor(db, idCol, idCur);
      renderizarPieInferiorAsesor(db, idCol, idCur);
      const primerInp = contTabla.querySelector(`input.celda-nota-asesor[data-row="${rIni}"][data-col="${cIni}"]`);
      if (primerInp) primerInp.focus();
      await enviarConRespaldoOffline('guardarAsesorNotasLote', { notas: Array.from(modificados.values()) });
    }
  });

  contTabla?.addEventListener('change', async (e) => {
    if (!e.target.classList.contains('celda-nota-asesor')) return;
    const val = sanearNotaCien(e.target.value);
    e.target.value = val === '' ? '' : String(val);
    e.target.classList.remove('text-rose-600', 'text-slate-800');
    e.target.classList.add(esMenor51(e.target.value) ? 'text-rose-600' : 'text-slate-800');

    const idCol = document.getElementById('asesorSelectColegio').value;
    const idCur = document.getElementById('asesorSelectCurso').value;
    const idEst = e.target.dataset.asesorEst;
    const idArea = e.target.dataset.asesorArea;
    const trim = e.target.dataset.asesorTrim.toUpperCase();

    const db = obtenerDBLocal();
    db.asesorNotas = db.asesorNotas || [];
    let reg = db.asesorNotas.find(n => n.ID_EST === idEst && n.ID_AREA_ASESOR === idArea);
    if (!reg) {
      reg = { ID_EST: idEst, ID_AREA_ASESOR: idArea, T1: '', T2: '', T3: '' };
      db.asesorNotas.push(reg);
    }
    reg[trim] = val;
    guardarDBLocal(db);
    refrescarCalculosEnVivo(db, idCol, idCur, idEst, idArea);
    await enviarConRespaldoOffline('guardarAsesorNotasLote', { notas: [reg] });
  });
}
