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
  busqueda: '',
  celdaActiva: { r: 0, c: 0 }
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

function calcularPA(n1, n2, n3) {
  const vals = [n1, n2, n3]
    .filter(v => v !== '' && v !== null && v !== undefined && !isNaN(Number(v)))
    .map(Number);
  if (!vals.length) return '';
  const suma = vals.reduce((a, b) => a + b, 0);
  return Math.round(suma / vals.length);
}

function calcularDatosCentralizador(db, idCol, idCur) {
  const areasTodas = obtenerAreasOrdenadas(db, idCur);
  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && String(e.ESTADO || 'EFECTIVO').toUpperCase() !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  const mapaNotas = new Map();
  (db.asesorNotas || []).forEach(n => {
    mapaNotas.set(`${n.ID_EST}__${n.ID_AREA_ASESOR}`, {
      t1: n.T1 !== '' && n.T1 !== null && n.T1 !== undefined ? Number(n.T1) : '',
      t2: n.T2 !== '' && n.T2 !== null && n.T2 !== undefined ? Number(n.T2) : '',
      t3: n.T3 !== '' && n.T3 !== null && n.T3 !== undefined ? Number(n.T3) : ''
    });
  });

  const filas = estudiantes.map(est => {
    const porArea = {};
    const notasPorPeriodo = { t1: [], t2: [], t3: [], pa: [] };

    areasTodas.forEach(area => {
      const reg = mapaNotas.get(`${est.ID_EST}__${area.ID_AREA_ASESOR}`) || { t1: '', t2: '', t3: '' };
      const pa = calcularPA(reg.t1, reg.t2, reg.t3);
      porArea[area.ID_AREA_ASESOR] = { ...reg, pa };

      ['t1', 't2', 't3'].forEach(k => {
        if (reg[k] !== '' && !isNaN(Number(reg[k]))) notasPorPeriodo[k].push(Number(reg[k]));
      });
      if (pa !== '' && !isNaN(Number(pa))) notasPorPeriodo.pa.push(Number(pa));
    });

    const resumenPeriodosEst = {};
    ['t1', 't2', 't3', 'pa'].forEach(k => {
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

    const pasValidas = notasPorPeriodo.pa;
    const promGeneral = pasValidas.length
      ? Number((pasValidas.reduce((a, b) => a + b, 0) / pasValidas.length).toFixed(2))
      : '';

    return { estudiante: est, porArea, resumenPeriodosEst, promGeneral };
  });

  const promediosPorArea = {};
  areasTodas.forEach(area => {
    const calcCol = (campo) => {
      const nums = filas
        .map(f => f.porArea[area.ID_AREA_ASESOR]?.[campo])
        .filter(v => v !== '' && v !== null && v !== undefined && !isNaN(Number(v)))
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
      .filter(v => v !== '' && !isNaN(Number(v)))
      .map(Number);
    promediosResumenCurso[k] = nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : '—';
  });

  const promsEstudiantes = filas
    .map(f => f.promGeneral)
    .filter(v => v !== '' && !isNaN(Number(v)))
    .map(Number);
  const promedioGeneralCurso = promsEstudiantes.length
    ? Math.round(promsEstudiantes.reduce((a, b) => a + b, 0) / promsEstudiantes.length)
    : '—';

  const mejoresPromedios = [...filas]
    .filter(f => f.promGeneral !== '' && Number(f.promGeneral) > 0)
    .sort((a, b) => Number(b.promGeneral) - Number(a.promGeneral))
    .slice(0, 10);

  return {
    areasTodas,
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
  renderizarGestorAreasAsesor(db, idCur);
  renderizarGrillaAsesor(db, idCol, idCur);
}

function sincronizarCheckboxesTrimestre() {
  ['t1', 't2', 't3', 'pa'].forEach(k => {
    const chk = document.querySelector(`input[name="chkAsesorCol"][value="${k}"]`);
    if (chk) chk.checked = Boolean(estadoAsesor.colsActivas[k]);
  });
}

function renderizarGestorAreasAsesor(db, idCur) {
  const cont = document.getElementById('listaAreasAsesor');
  if (!cont) return;
  if (!idCur) {
    cont.innerHTML = '<p class="text-xs text-slate-400 italic">Seleccione o cree un curso primero.</p>';
    return;
  }

  const areas = obtenerAreasOrdenadas(db, idCur);
  if (!areas.length) {
    cont.innerHTML = '<p class="text-xs text-slate-400 italic">Sin áreas registradas. Agregue una arriba o use "📚 Áreas Base Sec.".</p>';
    return;
  }

  cont.innerHTML = areas.map((a, idx) => `
    <div class="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1 text-xs">
      <span class="font-mono text-[10px] text-slate-400">${idx + 1}.</span>
      <span class="bg-indigo-900 text-white font-black px-1.5 py-0.5 rounded text-[10px]">${esc(a.SIGLA)}</span>
      <span class="font-bold text-slate-800 max-w-[140px] truncate" title="${esc(a.NOMBRE)}">${esc(a.NOMBRE)}</span>
      <div class="inline-flex items-center border-l border-slate-200 pl-1 ml-0.5 gap-0.5">
        <button type="button" data-asesor-subir="${esc(a.ID_AREA_ASESOR)}" ${idx === 0 ? 'disabled' : ''}
          title="Mover a la izquierda" class="px-1 text-slate-600 hover:bg-slate-200 rounded disabled:opacity-30 font-black">◀</button>
        <button type="button" data-asesor-bajar="${esc(a.ID_AREA_ASESOR)}" ${idx === areas.length - 1 ? 'disabled' : ''}
          title="Mover a la derecha" class="px-1 text-slate-600 hover:bg-slate-200 rounded disabled:opacity-30 font-black">▶</button>
        <button type="button" data-asesor-jalar="${esc(a.ID_AREA_ASESOR)}"
          title="Importar notas desde mi sábana docente" class="px-1 text-amber-700 hover:bg-amber-100 rounded font-bold text-[11px]">⚡</button>
        <button type="button" data-asesor-edit-area="${esc(a.ID_AREA_ASESOR)}"
          title="Editar materia" class="px-1 text-indigo-600 hover:bg-indigo-100 rounded font-bold text-[11px]">✏️</button>
        <button type="button" data-asesor-del-area="${esc(a.ID_AREA_ASESOR)}"
          title="Eliminar materia" class="px-1 text-rose-600 hover:bg-rose-100 rounded font-black text-xs">×</button>
      </div>
    </div>
  `).join('');
}

function etiquetaResumenPeriodo(k) {
  return k === 'pa' ? 'AN' : k.toUpperCase();
}

function renderizarPanelMejoresPromediosHTML(db, idCol, idCur, datos) {
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idCol);
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const gestion = colegio ? mayus(colegio.GESTION || '') : '';
  const nombreCurso = curso ? mayus(curso.CURSO || '') : '';

  const filasTop = datos.mejoresPromedios.length
    ? datos.mejoresPromedios.map((m, i) => `
        <tr class="border-b border-slate-200">
          <td class="py-1 px-2 text-center font-black text-slate-700 border-r border-slate-200">${i + 1}</td>
          <td class="py-1 px-2.5 font-semibold text-slate-800 border-r border-slate-200">${esc(mayus(m.estudiante.APELLIDOS_NOMBRES))}</td>
          <td class="py-1 px-2 text-center font-black text-indigo-950">${Number(m.promGeneral).toFixed(2).replace('.', ',')}</td>
        </tr>
      `).join('')
    : `<tr><td colspan="3" class="py-3 px-3 text-center text-slate-400 italic">Ingrese notas trimestrales para calcular los mejores promedios.</td></tr>`;

  return `
    <div class="mt-3 p-3 bg-slate-50 border-t-2 border-slate-300 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
      <div class="md:col-span-4 bg-white border border-slate-300 rounded-xl p-3 space-y-1.5">
        <div class="text-xs font-black text-slate-900">GESTIÓN ${esc(gestion)}</div>
        <div class="text-xs font-black text-indigo-950">CURSO: ${esc(nombreCurso)}</div>
        <div class="pt-1 border-t border-slate-200 flex items-center justify-between text-xs">
          <span class="font-extrabold text-slate-700">PROMEDIO GENERAL DEL CURSO:</span>
          <span class="font-black text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg">${esc(datos.promedioGeneralCurso)}</span>
        </div>
      </div>

      <div class="md:col-span-8 bg-white border border-slate-300 rounded-xl overflow-hidden">
        <div class="bg-slate-800 text-white px-3 py-1.5 text-xs font-black tracking-wide">
          MEJORES PROMEDIOS
        </div>
        <table class="w-full text-xs border-collapse">
          <thead class="bg-slate-100 text-slate-800 border-b border-slate-300">
            <tr>
              <th class="py-1 px-2 text-center border-r border-slate-300 w-10">N°</th>
              <th class="py-1 px-2.5 text-left border-r border-slate-300">APELLIDOS Y NOMBRES</th>
              <th class="py-1 px-2 text-center w-20">P. A.</th>
            </tr>
          </thead>
          <tbody>${filasTop}</tbody>
        </table>
      </div>
    </div>
  `;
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

  areas.forEach(area => {
    th1 += `<th colspan="${colsArea.length}" title="${esc(area.NOMBRE)}" class="bg-indigo-950 text-white py-1 px-1.5 text-center border-r border-indigo-700 font-black text-xs">${esc(area.SIGLA)}</th>`;
    colsArea.forEach(c => {
      const esPA = c === 'pa';
      th2 += `<th class="${esPA ? 'bg-slate-700 text-amber-300 font-black' : 'bg-slate-200 text-slate-800 font-bold'} py-1 px-1 text-center border-r border-slate-300 text-[10px] min-w-[44px]">${c.toUpperCase()}</th>`;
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
          const clsPA = valPA === '' ? 'text-slate-400' : (Number(valPA) < 51 ? 'text-rose-600 font-black' : 'text-slate-900 font-black');
          celdas += `
            <td class="p-0 text-center bg-slate-100 border-r border-slate-300 min-w-[44px]">
              <button type="button" tabindex="0"
                data-asesor-celda="1" data-row="${rIdx}" data-col="${cIdx++}"
                class="celda-grid-asesor w-full h-7 px-1 text-center text-xs outline-none focus:bg-indigo-100 focus:ring-2 focus:ring-inset focus:ring-indigo-600 cursor-cell ${clsPA}">${valPA}</button>
            </td>
          `;
        } else {
          const val = reg[c];
          const clsInput = val !== '' && Number(val) < 51 ? 'text-rose-600' : 'text-slate-800';
          celdas += `
            <td class="p-0 text-center border-r border-slate-200 min-w-[44px]">
              <input type="text" inputmode="numeric" maxlength="3" autocomplete="off"
                data-asesor-celda="1"
                data-asesor-est="${esc(est.ID_EST)}"
                data-asesor-area="${esc(area.ID_AREA_ASESOR)}"
                data-asesor-trim="${c}"
                data-row="${rIdx}" data-col="${cIdx++}"
                value="${val}"
                class="celda-grid-asesor celda-nota-asesor w-full h-7 px-1 text-center bg-transparent text-[11px] font-bold tracking-tight outline-none focus:bg-indigo-50 focus:ring-2 focus:ring-inset focus:ring-indigo-600 ${clsInput}">
            </td>
          `;
        }
      });
    });

    colsArea.forEach(k => {
      const resP = f.resumenPeriodosEst[k] || { prom: '', rep: '' };
      const clsProm = resP.prom === '' ? 'text-slate-400 bg-emerald-50/30' : (Number(resP.prom) < 51 ? 'text-rose-700 font-black bg-rose-50' : 'text-emerald-950 font-black bg-emerald-50/70');
      const clsRep = resP.rep !== '' ? 'text-rose-700 font-black bg-rose-100/70' : 'text-slate-400 bg-white';
      celdas += `
        <td class="p-0 text-center border-r border-slate-200 min-w-[36px]">
          <button type="button" tabindex="0"
            data-asesor-celda="1" data-row="${rIdx}" data-col="${cIdx++}"
            class="celda-grid-asesor w-full h-7 px-0.5 text-center text-[11px] outline-none focus:bg-indigo-100 focus:ring-2 focus:ring-inset focus:ring-indigo-600 cursor-cell ${clsProm}">${resP.prom}</button>
        </td>
        <td class="p-0 text-center border-r border-slate-300 min-w-[30px]">
          <button type="button" tabindex="0"
            data-asesor-celda="1" data-row="${rIdx}" data-col="${cIdx++}"
            class="celda-grid-asesor w-full h-7 px-0.5 text-center text-[11px] outline-none focus:bg-indigo-100 focus:ring-2 focus:ring-inset focus:ring-indigo-600 cursor-cell ${clsRep}">${resP.rep}</button>
        </td>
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
      filaPromedios += `<td class="py-1.5 px-1 text-center border-r border-slate-300 ${c === 'pa' ? 'bg-slate-300' : ''}">${pArea[c] ?? '—'}</td>`;
    });
  });
  colsArea.forEach(k => {
    filaPromedios += `
      <td class="py-1.5 px-1 text-center bg-emerald-800 text-white border-r border-emerald-700">${datos.promediosResumenCurso[k] ?? '—'}</td>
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
    ${renderizarPanelMejoresPromediosHTML(db, idCol, idCur, datos)}
  `;
}

function moverFocoCeldaAsesor(contTabla, r, c) {
  const dest = contTabla.querySelector(`[data-asesor-celda="1"][data-row="${r}"][data-col="${c}"]`);
  if (!dest) return false;
  estadoAsesor.celdaActiva = { r, c };
  dest.focus({ preventScroll: false });
  if (dest.tagName === 'INPUT' && typeof dest.select === 'function') {
    dest.select();
  }
  return true;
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

  document.getElementById('vistaAsesor')?.addEventListener('click', async (e) => {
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
  });

  const contTabla = document.getElementById('contenedorTablaAsesor');
  contTabla?.addEventListener('focusin', (e) => {
    const celda = e.target.closest('[data-asesor-celda="1"]');
    if (!celda) return;
    estadoAsesor.celdaActiva = {
      r: Number(celda.dataset.row),
      c: Number(celda.dataset.col)
    };
    if (celda.tagName === 'INPUT' && typeof celda.select === 'function') {
      celda.select();
    }
  });

  // Limpiar caracteres no numéricos y acotar a 0..100 mientras se escribe
  contTabla?.addEventListener('input', (e) => {
    if (!e.target.classList.contains('celda-nota-asesor')) return;
    const limpio = sanearNotaCien(e.target.value);
    if (String(limpio) !== e.target.value) {
      e.target.value = String(limpio);
    }
  });

  contTabla?.addEventListener('keydown', (e) => {
    const celda = e.target.closest('[data-asesor-celda="1"]');
    if (!celda) return;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.key)) return;

    e.preventDefault();
    const r = Number(celda.dataset.row);
    const c = Number(celda.dataset.col);

    if (e.key === 'ArrowUp') moverFocoCeldaAsesor(contTabla, r - 1, c);
    else if (e.key === 'ArrowDown' || e.key === 'Enter') moverFocoCeldaAsesor(contTabla, r + 1, c);
    else if (e.key === 'ArrowLeft') moverFocoCeldaAsesor(contTabla, r, c - 1);
    else if (e.key === 'ArrowRight') moverFocoCeldaAsesor(contTabla, r, c + 1);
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
    db.asesorNotas = db.asesorNotas || [];
    const modificados = new Map();

    filas.forEach((linea, dr) => {
      linea.split('\t').forEach((valRaw, dc) => {
        const inp = contTabla.querySelector(`input.celda-nota-asesor[data-row="${rIni + dr}"][data-col="${cIni + dc}"]`);
        if (!inp) return;
        const limpio = valRaw.trim().replace(',', '.');
        const val = (limpio !== '' && !isNaN(Number(limpio))) ? Math.max(0, Math.min(100, Math.round(Number(limpio)))) : '';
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
      renderizarTodoAsesor();
      moverFocoCeldaAsesor(contTabla, rIni, cIni);
      await enviarConRespaldoOffline('guardarAsesorNotasLote', { notas: Array.from(modificados.values()) });
    }
  });

  contTabla?.addEventListener('change', async (e) => {
    if (!e.target.classList.contains('celda-nota-asesor')) return;
    const val = sanearNotaCien(e.target.value);
    e.target.value = val === '' ? '' : String(val);

    const rAct = Number(e.target.dataset.row);
    const cAct = Number(e.target.dataset.col);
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
    renderizarTodoAsesor();
    moverFocoCeldaAsesor(contTabla, rAct, cAct);
    await enviarConRespaldoOffline('guardarAsesorNotasLote', { notas: [reg] });
  });
}
