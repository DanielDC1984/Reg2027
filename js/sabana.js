import { generarId, DIAS_SEMANA } from './config.js';
import { obtenerDBLocal, guardarDBLocal } from './storage.js';
import { enviarConRespaldoOffline } from './api.js';
import { calcularRendimientoPeriodo, calcularResumenAnualCurso } from './calculos.js';
import { exportarSabanaExcel, exportarSabanaPDF } from './exportadores.js';

let estadoSabana = {
  mostrarAsistencia: true,
  mostrarResumen: false,
  offsetSemanas: 0,
  busqueda: ''
};

const CICLO_ASISTENCIA = ['', 'P', 'F', 'R', 'L'];
const COLORES_ASISTENCIA = {
  '': 'bg-white text-slate-400 border-slate-200',
  'P': 'bg-emerald-100 text-emerald-800 border-emerald-300',
  'F': 'bg-rose-100 text-rose-800 border-rose-300',
  'R': 'bg-amber-100 text-amber-800 border-amber-300',
  'L': 'bg-sky-100 text-sky-800 border-sky-300'
};

export function inicializarModuloSabana() {
  inyectarEstilosHojaCalculo();
  asignarEventosSabana();
  refrescarFiltrosSabana();
}

function inyectarEstilosHojaCalculo() {
  if (document.getElementById('estilos-sabana-excel')) return;
  const style = document.createElement('style');
  style.id = 'estilos-sabana-excel';
  style.textContent = `
    .celda-nota-excel::-webkit-outer-spin-button,
    .celda-nota-excel::-webkit-inner-spin-button {
      -webkit-appearance: none;
      margin: 0;
    }
    .celda-nota-excel {
      -moz-appearance: textfield;
    }
    .celda-nota-excel:focus {
      background-color: #eef2ff;
      box-shadow: inset 0 0 0 2px #4f46e5;
    }
    .texto-criterio-vertical {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      max-height: 112px;
      max-width: 78px; /* Permite 5 a 6 líneas verticales sin cortar frases largas */
      line-height: 1.15;
      overflow-y: auto;
      white-space: normal;
      word-break: break-word;
      display: inline-block;
      text-align: left;
    }
  `;
  document.head.appendChild(style);
}

export function refrescarFiltrosSabana() {
  const db = obtenerDBLocal();
  const selCol = document.getElementById('sabanaSelectColegio');
  const colActual = selCol.value;

  selCol.innerHTML = db.colegios.length
    ? db.colegios.map(c => `<option value="${c.ID_COLEGIO}">${c.NOMBRE} (${c.GESTION})</option>`).join('')
    : '<option value="">-- Sin colegios --</option>';

  if (colActual && db.colegios.some(c => c.ID_COLEGIO === colActual)) {
    selCol.value = colActual;
  }

  actualizarSelectoresDependientesSabana();
}

function actualizarSelectoresDependientesSabana() {
  const db = obtenerDBLocal();
  const idCol = document.getElementById('sabanaSelectColegio').value;
  const selCur = document.getElementById('sabanaSelectCurso');
  const selPer = document.getElementById('sabanaSelectPeriodo');

  const curActual = selCur.value;
  const perActual = selPer.value;

  const cursos = db.cursos.filter(c => c.ID_COLEGIO === idCol);
  const periodos = db.periodos.filter(p => p.ID_COLEGIO === idCol);

  selCur.innerHTML = cursos.length
    ? cursos.map(c => `<option value="${c.ID_CURSO}">${c.CURSO} — ${c.AREA}</option>`).join('')
    : '<option value="">-- Sin cursos --</option>';

  selPer.innerHTML = periodos.length
    ? periodos.map(p => `<option value="${p.ID_PERIODO}">${p.NOMBRE}</option>`).join('')
    : '<option value="">-- Sin periodos --</option>';

  if (curActual && cursos.some(c => c.ID_CURSO === curActual)) selCur.value = curActual;
  if (perActual && periodos.some(p => p.ID_PERIODO === perActual)) selPer.value = perActual;

  renderizarGrillaSabana();
}

function obtenerFechasSemanaCurso(diasCursoStr, offsetSemanas = 0) {
  const mapaIndice = { LUN: 1, MAR: 2, MIE: 3, JUE: 4, VIE: 5, SAB: 6 };
  const diasPermitidos = String(diasCursoStr || 'LUN,MIE,VIE')
    .split(',')
    .map(d => d.trim())
    .filter(d => mapaIndice[d]);

  const hoy = new Date();
  const diaActual = hoy.getDay() === 0 ? 7 : hoy.getDay();
  const lunesBase = new Date(hoy);
  lunesBase.setDate(hoy.getDate() - (diaActual - 1) + (offsetSemanas * 7));

  return diasPermitidos.map(cod => {
    const fecha = new Date(lunesBase);
    fecha.setDate(lunesBase.getDate() + (mapaIndice[cod] - 1));
    const iso = fecha.toISOString().split('T')[0];
    const infoDia = DIAS_SEMANA.find(x => x.id === cod);
    return {
      codigo: cod,
      label: `${infoDia ? infoDia.label : cod} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`,
      fecha: iso
    };
  });
}

function construirCeldaSubcolumnaActividad(act, esExtra = false, activaBadge = '') {
  const bgClass = esExtra
    ? 'bg-amber-50 text-amber-900 border-amber-200'
    : `bg-slate-100 text-slate-700 border-slate-300 ${activaBadge}`;

  return `
    <th class="${bgClass} p-1 text-center text-[10px] border-r min-w-[54px] align-bottom" title="${act.TITULO}">
      <div class="flex flex-col items-center justify-between h-[136px]">
        <div class="flex items-center justify-center gap-1 w-full pb-1 border-b border-slate-300/60">
          <button data-edit-act="${act.ID_ACT}" title="Editar criterio"
            class="text-indigo-600 hover:text-indigo-800 hover:bg-indigo-100/80 rounded px-1 leading-none text-[10px] font-bold">✏️</button>
          <button data-del-act="${act.ID_ACT}" title="Eliminar criterio"
            class="text-rose-500 hover:text-rose-700 hover:bg-rose-100/80 rounded px-1 leading-none text-[11px] font-black">×</button>
        </div>
        <div class="flex-1 flex items-center justify-center w-full overflow-hidden py-0.5 px-0.5">
          <span class="texto-criterio-vertical font-bold">${act.TITULO}</span>
        </div>
      </div>
    </th>
  `;
}

export function renderizarGrillaSabana(focoDestino = null) {
  const db = obtenerDBLocal();
  const idCol = document.getElementById('sabanaSelectColegio').value;
  const idCur = document.getElementById('sabanaSelectCurso').value;
  const idPer = document.getElementById('sabanaSelectPeriodo').value;
  const contenedor = document.getElementById('contenedorTablaSabana');

  if (!idCol || !idCur || !idPer) {
    contenedor.innerHTML = '<p class="p-8 text-center text-xs text-slate-400">Seleccione Unidad Educativa, Curso y Periodo.</p>';
    return;
  }

  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const calculo = calcularRendimientoPeriodo(db, idCol, idCur, idPer);
  const resumenAnual = calcularResumenAnualCurso(db, idCol, idCur);
  const fechasSemana = obtenerFechasSemanaCurso(curso?.DIAS_CLASE, estadoSabana.offsetSemanas);

  const lblSem = document.getElementById('lblSemanaSabana');
  if (fechasSemana.length) {
    lblSem.textContent = estadoSabana.offsetSemanas === 0
      ? `Semana actual (${fechasSemana[0].fecha.slice(5)} al ${fechasSemana[fechasSemana.length - 1].fecha.slice(5)})`
      : `Semana ${estadoSabana.offsetSemanas > 0 ? '+' : ''}${estadoSabana.offsetSemanas} (${fechasSemana[0].fecha.slice(5)} al ${fechasSemana[fechasSemana.length - 1].fecha.slice(5)})`;
  }

  const mapaAsis = new Map();
  db.asistencia
    .filter(a => a.ID_CURSO === idCur)
    .forEach(a => mapaAsis.set(`${a.ID_EST}__${a.FECHA}`, a.ESTADO));

  const mapaAnual = new Map();
  resumenAnual.resumen.forEach(r => mapaAnual.set(r.estudiante.ID_EST, r));

  const actsExtraCurso = calculo.actividadesPeriodo.filter(a => a.ID_DIM === 'EXTRA_CURSO');

  let thGrupos = `
    <th rowspan="2" class="sticky left-0 z-20 bg-slate-900 text-white py-2 px-2 text-center w-8 border-r border-slate-700">#</th>
    <th rowspan="2" class="sticky left-8 z-20 bg-slate-900 text-white py-2 px-3 text-left min-w-[200px] border-r border-slate-700">Estudiante</th>
  `;

  let thSubcolumnas = '';

  // 1. Bloque Asistencia Semanal (Colapsable)
  if (estadoSabana.mostrarAsistencia && fechasSemana.length) {
    thGrupos += `<th colspan="${fechasSemana.length}" class="bg-sky-900 text-sky-100 py-1.5 px-2 text-center border-r border-sky-700">Asistencia Semanal</th>`;
    fechasSemana.forEach(f => {
      thSubcolumnas += `<th class="bg-sky-800 text-white py-1.5 px-1 text-center text-[10px] border-r border-sky-700 min-w-[46px] align-bottom pb-2">${f.label}</th>`;
    });
  }

  // 2. Bloque Dimensiones + Actividades
  calculo.dimensiones.forEach(dim => {
    const acts = calculo.actividadesPeriodo.filter(a => a.ID_DIM === dim.ID_DIM);
    const colspan = acts.length + 1;
    const bgHeader = dim.ES_EXTRACURRICULAR === 'SI' ? 'bg-amber-700 text-white' : 'bg-indigo-900 text-white';

    thGrupos += `
      <th colspan="${colspan}" class="${bgHeader} py-1.5 px-2 text-center border-r border-indigo-700">
        <div class="flex items-center justify-center gap-1.5">
          <span>${dim.NOMBRE} (${dim.PUNTAJE_MAX})</span>
          <button data-nueva-act="${dim.ID_DIM}" title="Agregar actividad en ${dim.NOMBRE}"
            class="bg-white/20 hover:bg-white/30 text-white px-1.5 py-0.5 rounded text-[10px] font-black">+Act</button>
        </div>
      </th>
    `;

    acts.forEach(act => {
      const activaBadge = calculo.actividadesActivas.has(act.ID_ACT) ? '' : 'opacity-60';
      thSubcolumnas += construirCeldaSubcolumnaActividad(act, false, activaBadge);
    });

    thSubcolumnas += `<th class="bg-indigo-100 text-indigo-950 py-1 px-2 text-center text-[10px] font-black border-r border-slate-300 align-bottom pb-2">Sub</th>`;
  });

  // 2.1 Bloque Extracurricular Directo por Curso
  const colSpanExtra = actsExtraCurso.length + 1;
  thGrupos += `
    <th colspan="${colSpanExtra}" class="bg-amber-600 text-white py-1.5 px-2 text-center border-r border-amber-500">
      <div class="flex items-center justify-center gap-1">
        <span>Extracurricular</span>
        <button data-nueva-act="EXTRA_CURSO" title="Agregar nota extracurricular"
          class="bg-white/25 hover:bg-white/40 text-white px-1.5 py-0.5 rounded text-[10px] font-black">+Extra</button>
      </div>
    </th>
  `;
  actsExtraCurso.forEach(act => {
    thSubcolumnas += construirCeldaSubcolumnaActividad(act, true);
  });
  thSubcolumnas += `<th class="bg-amber-100 text-amber-950 py-1 px-2 text-center text-[10px] font-black border-r border-slate-300 align-bottom pb-2">+Pts</th>`;

  // 3. Nota Final del Periodo
  thGrupos += `<th rowspan="2" class="bg-emerald-900 text-white py-2 px-3 text-center font-black border-r border-emerald-700">NOTA<br>PERIODO</th>`;

  // 4. Bloque Resumen Acumulado (Colapsable)
  if (estadoSabana.mostrarResumen) {
    const colsResumen = resumenAnual.periodos.length + 1;
    thGrupos += `<th colspan="${colsResumen}" class="bg-slate-800 text-amber-300 py-1.5 px-2 text-center">Resumen Acumulado</th>`;
    resumenAnual.periodos.forEach(p => {
      thSubcolumnas += `<th class="bg-slate-700 text-white py-1 px-2 text-center text-[10px] border-r border-slate-600 align-bottom pb-2">${p.NOMBRE}</th>`;
    });
    thSubcolumnas += `<th class="bg-slate-900 text-amber-300 py-1 px-2 text-center text-[10px] font-black align-bottom pb-2">ANUAL</th>`;
  }

  const filtroTxt = estadoSabana.busqueda.toLowerCase();
  const filasFiltradas = calculo.resultadosEstudiantes.filter(r =>
    r.estudiante.APELLIDOS_NOMBRES.toLowerCase().includes(filtroTxt)
  );

  const tbodyHtml = filasFiltradas.map((res, rowIdx) => {
    const est = res.estudiante;
    let colIdx = 0;
    let celdas = `
      <td class="sticky left-0 z-10 bg-white py-1 px-2 text-center text-slate-400 font-mono border-r border-slate-200 select-none">${rowIdx + 1}</td>
      <td class="sticky left-8 z-10 bg-white py-1 px-3 font-semibold text-slate-800 border-r border-slate-200 whitespace-nowrap select-none">${est.APELLIDOS_NOMBRES}</td>
    `;

    // Celdas Asistencia Semanal
    if (estadoSabana.mostrarAsistencia && fechasSemana.length) {
      fechasSemana.forEach(f => {
        const estAsis = mapaAsis.get(`${est.ID_EST}__${f.fecha}`) || '';
        const clsColor = COLORES_ASISTENCIA[estAsis] || COLORES_ASISTENCIA[''];
        celdas += `
          <td class="py-0.5 px-1 text-center border-r border-slate-200 bg-sky-50/30">
            <button data-asis-est="${est.ID_EST}" data-asis-fecha="${f.fecha}"
              class="w-8 h-6 rounded border text-[11px] font-black transition ${clsColor}">
              ${estAsis || '·'}
            </button>
          </td>
        `;
      });
    }

    // Celdas Dimensiones + Actividades
    calculo.dimensiones.forEach(dim => {
      const acts = calculo.actividadesPeriodo.filter(a => a.ID_DIM === dim.ID_DIM);
      acts.forEach(act => {
        const val = calculo.mapaNotas.get(`${est.ID_EST}__${act.ID_ACT}`);
        const maxPermitido = dim.MODO_EVALUACION === 'PONDERADO_100' ? 100 : dim.PUNTAJE_MAX;
        const cActual = colIdx++;
        celdas += `
          <td class="p-0 text-center border-r border-slate-200 min-w-[54px]">
            <input type="number" min="0" max="${maxPermitido}" step="1"
              data-nota-est="${est.ID_EST}" data-nota-act="${act.ID_ACT}"
              data-row="${rowIdx}" data-col="${cActual}" data-max="${maxPermitido}"
              value="${val !== undefined ? val : ''}"
              class="celda-nota-excel w-full h-7 text-center bg-transparent text-xs font-bold outline-none">
          </td>
        `;
      });
      const subDim = res.detalleDimensiones[dim.ID_DIM] ?? 0;
      celdas += `<td class="py-1 px-2 text-center font-black text-indigo-950 bg-indigo-50/60 border-r border-slate-200 select-none">${subDim}</td>`;
    });

    // Celdas Extracurricular Directo
    actsExtraCurso.forEach(act => {
      const val = calculo.mapaNotas.get(`${est.ID_EST}__${act.ID_ACT}`);
      const cActual = colIdx++;
      celdas += `
        <td class="p-0 text-center border-r border-amber-200 bg-amber-50/20 min-w-[54px]">
          <input type="number" min="0" max="100" step="1"
            data-nota-est="${est.ID_EST}" data-nota-act="${act.ID_ACT}"
            data-row="${rowIdx}" data-col="${cActual}" data-max="100"
            value="${val !== undefined ? val : ''}"
            class="celda-nota-excel w-full h-7 text-center bg-transparent text-xs font-bold outline-none">
        </td>
      `;
    });
    celdas += `<td class="py-1 px-2 text-center font-black text-amber-800 bg-amber-50/60 border-r border-slate-200 select-none">${res.sumaExtracurricular}</td>`;

    // Nota Periodo
    const aprobado = res.notaFinalPeriodo >= 51;
    const colorFinal = aprobado ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900';
    celdas += `<td class="py-1 px-2 text-center font-black text-sm ${colorFinal} border-r border-slate-200 select-none">${res.notaFinalPeriodo}</td>`;

    // Celdas Resumen Acumulado (Colapsable)
    if (estadoSabana.mostrarResumen) {
      const infoAnual = mapaAnual.get(est.ID_EST);
      resumenAnual.periodos.forEach(p => {
        const nPer = infoAnual?.notasPeriodos[p.ID_PERIODO] ?? 0;
        celdas += `<td class="py-1 px-2 text-center font-bold text-slate-700 bg-slate-50 border-r border-slate-200 select-none">${nPer}</td>`;
      });
      const nAnual = infoAnual?.promedioAnual ?? 0;
      const colorAnual = nAnual >= 51 ? 'text-emerald-700' : 'text-rose-600';
      celdas += `<td class="py-1 px-2 text-center font-black text-sm bg-slate-100 ${colorAnual} select-none">${nAnual}</td>`;
    }

    return `<tr class="hover:bg-slate-50/90 border-b border-slate-200">${celdas}</tr>`;
  }).join('');

  contenedor.innerHTML = `
    <table class="w-full text-xs border-collapse">
      <thead class="sticky top-0 z-20 shadow-xs">
        <tr>${thGrupos}</tr>
        <tr>${thSubcolumnas}</tr>
      </thead>
      <tbody>${tbodyHtml || '<tr><td colspan="12" class="p-6 text-center text-slate-400">Sin estudiantes para mostrar.</td></tr>'}</tbody>
    </table>
  `;

  if (focoDestino) {
    const siguienteInput = contenedor.querySelector(
      `input.celda-nota-excel[data-row="${focoDestino.row}"][data-col="${focoDestino.col}"]`
    );
    if (siguienteInput) {
      siguienteInput.focus();
      siguienteInput.select();
    }
  }
}

function asignarEventosSabana() {
  document.getElementById('sabanaSelectColegio').addEventListener('change', actualizarSelectoresDependientesSabana);
  document.getElementById('sabanaSelectCurso').addEventListener('change', () => renderizarGrillaSabana());
  document.getElementById('sabanaSelectPeriodo').addEventListener('change', () => renderizarGrillaSabana());

  document.getElementById('txtBuscarEstSabana').addEventListener('input', (e) => {
    estadoSabana.busqueda = e.target.value;
    renderizarGrillaSabana();
  });

  document.getElementById('btnToggleAsistenciaSabana').addEventListener('click', () => {
    estadoSabana.mostrarAsistencia = !estadoSabana.mostrarAsistencia;
    renderizarGrillaSabana();
  });

  document.getElementById('btnToggleResumenSabana').addEventListener('click', () => {
    estadoSabana.mostrarResumen = !estadoSabana.mostrarResumen;
    renderizarGrillaSabana();
  });

  document.getElementById('btnSemanaAnterior').addEventListener('click', () => {
    estadoSabana.offsetSemanas--;
    renderizarGrillaSabana();
  });

  document.getElementById('btnSemanaSiguiente').addEventListener('click', () => {
    estadoSabana.offsetSemanas++;
    renderizarGrillaSabana();
  });

  document.getElementById('btnSemanaHoy').addEventListener('click', () => {
    estadoSabana.offsetSemanas = 0;
    renderizarGrillaSabana();
  });

  document.getElementById('btnExportSabanaExcel').addEventListener('click', () => {
    const idCol = document.getElementById('sabanaSelectColegio').value;
    const idCur = document.getElementById('sabanaSelectCurso').value;
    const idPer = document.getElementById('sabanaSelectPeriodo').value;
    exportarSabanaExcel(obtenerDBLocal(), idCol, idCur, idPer);
  });

  document.getElementById('btnExportSabanaPdf').addEventListener('click', () => {
    const idCol = document.getElementById('sabanaSelectColegio').value;
    const idCur = document.getElementById('sabanaSelectCurso').value;
    const idPer = document.getElementById('sabanaSelectPeriodo').value;
    exportarSabanaPDF(obtenerDBLocal(), idCol, idCur, idPer);
  });

  const contenedor = document.getElementById('contenedorTablaSabana');

  contenedor.addEventListener('focusin', (e) => {
    if (e.target.classList.contains('celda-nota-excel')) {
      e.target.select();
    }
  });

  // Navegación tipo hoja de cálculo (Flechas ↑ ↓ ← → y Enter)
  contenedor.addEventListener('keydown', (e) => {
    if (!e.target.classList.contains('celda-nota-excel')) return;

    const teclasNav = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'];
    if (!teclasNav.includes(e.key)) return;

    e.preventDefault();
    const row = Number(e.target.dataset.row);
    const col = Number(e.target.dataset.col);

    let nextRow = row;
    let nextCol = col;

    if (e.key === 'ArrowUp') nextRow = row - 1;
    else if (e.key === 'ArrowDown' || e.key === 'Enter') nextRow = row + 1;
    else if (e.key === 'ArrowLeft') nextCol = col - 1;
    else if (e.key === 'ArrowRight') nextCol = col + 1;

    const destino = contenedor.querySelector(
      `input.celda-nota-excel[data-row="${nextRow}"][data-col="${nextCol}"]`
    );

    if (destino) {
      e.target.dispatchEvent(new Event('change', { bubbles: true }));
      const destinoActualizado = contenedor.querySelector(
        `input.celda-nota-excel[data-row="${nextRow}"][data-col="${nextCol}"]`
      );
      if (destinoActualizado) {
        destinoActualizado.focus();
        destinoActualizado.select();
      }
    }
  });

  // Pegado masivo desde Excel / Google Sheets (Ctrl + V)
  contenedor.addEventListener('paste', async (e) => {
    if (!e.target.classList.contains('celda-nota-excel')) return;

    const textoPegado = (e.clipboardData || window.clipboardData).getData('text');
    if (!textoPegado) return;
    if (!textoPegado.includes('\n') && !textoPegado.includes('\t')) return;

    e.preventDefault();
    const filaInicio = Number(e.target.dataset.row);
    const colInicio = Number(e.target.dataset.col);

    const filasPegadas = textoPegado
      .replace(/\r/g, '')
      .split('\n')
      .filter((linea, idx, arr) => !(idx === arr.length - 1 && linea.trim() === ''));

    const db = obtenerDBLocal();
    const loteNotas = [];

    filasPegadas.forEach((linea, offsetFila) => {
      const columnasPegadas = linea.split('\t');
      columnasPegadas.forEach((valorRaw, offsetCol) => {
        const inputCelda = contenedor.querySelector(
          `input.celda-nota-excel[data-row="${filaInicio + offsetFila}"][data-col="${colInicio + offsetCol}"]`
        );
        if (!inputCelda) return;

        const idEst = inputCelda.dataset.notaEst;
        const idAct = inputCelda.dataset.notaAct;
        const maxPermitido = Number(inputCelda.dataset.max || 100);

        const limpio = valorRaw.trim().replace(',', '.');
        let notaVal = '';
        if (limpio !== '' && !isNaN(Number(limpio))) {
          notaVal = Math.max(0, Math.min(maxPermitido, Math.round(Number(limpio))));
        }

        const idx = db.calificaciones.findIndex(c => c.ID_EST === idEst && c.ID_ACT === idAct);
        if (idx >= 0) {
          if (notaVal === '') db.calificaciones.splice(idx, 1);
          else db.calificaciones[idx].NOTA = notaVal;
        } else if (notaVal !== '') {
          db.calificaciones.push({ ID_EST: idEst, ID_ACT: idAct, NOTA: notaVal });
        }

        loteNotas.push({ ID_EST: idEst, ID_ACT: idAct, NOTA: notaVal });
      });
    });

    if (loteNotas.length > 0) {
      guardarDBLocal(db);
      renderizarGrillaSabana({ row: filaInicio, col: colInicio });
      await enviarConRespaldoOffline('guardarCalificacionesLote', { notas: loteNotas });
    }
  });

  // Clics en botones de cabecera (+Act, Editar, Eliminar) y asistencia rápida
  contenedor.addEventListener('click', async (e) => {
    const db = obtenerDBLocal();
    const idCur = document.getElementById('sabanaSelectCurso').value;
    const idPer = document.getElementById('sabanaSelectPeriodo').value;

    const btnNueva = e.target.closest('[data-nueva-act]');
    if (btnNueva) {
      const idDim = btnNueva.dataset.nuevaAct;
      const titulo = prompt(idDim === 'EXTRA_CURSO'
        ? 'Nombre de la actividad extracurricular (ej. Banda de Música):'
        : 'Criterio o actividad evaluativa:');
      if (!titulo || !titulo.trim()) return;

      const nueva = {
        ID_ACT: generarId('ACT'),
        ID_CURSO: idCur,
        ID_PERIODO: idPer,
        ID_DIM: idDim,
        TITULO: titulo.trim(),
        FECHA: new Date().toISOString().split('T')[0]
      };
      db.actividades.push(nueva);
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('guardarActividad', { payload: nueva });
      return;
    }

    const btnEdit = e.target.closest('[data-edit-act]');
    if (btnEdit) {
      const idAct = btnEdit.dataset.editAct;
      const act = db.actividades.find(a => a.ID_ACT === idAct);
      if (!act) return;

      const nuevoTitulo = prompt('Editar criterio de evaluación:', act.TITULO);
      if (!nuevoTitulo || !nuevoTitulo.trim() || nuevoTitulo.trim() === act.TITULO) return;

      act.TITULO = nuevoTitulo.trim();
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('guardarActividad', { payload: act });
      return;
    }

    const btnDel = e.target.closest('[data-del-act]');
    if (btnDel) {
      if (!confirm('¿Eliminar esta actividad y sus calificaciones?')) return;
      const idAct = btnDel.dataset.delAct;
      db.actividades = db.actividades.filter(a => a.ID_ACT !== idAct);
      db.calificaciones = db.calificaciones.filter(c => c.ID_ACT !== idAct);
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('eliminarActividad', { id: idAct });
      return;
    }

    const btnAsis = e.target.closest('[data-asis-est]');
    if (btnAsis) {
      const idEst = btnAsis.dataset.asisEst;
      const fecha = btnAsis.dataset.asisFecha;
      const idxExist = db.asistencia.findIndex(
        a => a.ID_EST === idEst && a.ID_CURSO === idCur && a.FECHA === fecha
      );
      const actual = idxExist >= 0 ? db.asistencia[idxExist].ESTADO : '';
      const siguiente = CICLO_ASISTENCIA[(CICLO_ASISTENCIA.indexOf(actual) + 1) % CICLO_ASISTENCIA.length];

      if (idxExist >= 0) {
        db.asistencia[idxExist].ESTADO = siguiente;
      } else {
        db.asistencia.push({ ID_EST: idEst, ID_CURSO: idCur, FECHA: fecha, ESTADO: siguiente });
      }
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('guardarAsistenciaLote', {
        registros: [{ ID_EST: idEst, ID_CURSO: idCur, FECHA: fecha, ESTADO: siguiente }]
      });
    }
  });

  // Guardado individual al modificar una celda
  contenedor.addEventListener('change', async (e) => {
    if (e.target.dataset.notaEst) {
      const idEst = e.target.dataset.notaEst;
      const idAct = e.target.dataset.notaAct;
      const maxPermitido = Number(e.target.dataset.max || 100);
      const rawVal = e.target.value.trim();
      const notaVal = rawVal === '' ? '' : Math.max(0, Math.min(maxPermitido, Math.round(Number(rawVal))));

      const focoActual = {
        row: Number(e.target.dataset.row),
        col: Number(e.target.dataset.col)
      };

      const db = obtenerDBLocal();
      const idx = db.calificaciones.findIndex(c => c.ID_EST === idEst && c.ID_ACT === idAct);
      if (idx >= 0) {
        if (notaVal === '') db.calificaciones.splice(idx, 1);
        else db.calificaciones[idx].NOTA = notaVal;
      } else if (notaVal !== '') {
        db.calificaciones.push({ ID_EST: idEst, ID_ACT: idAct, NOTA: notaVal });
      }

      guardarDBLocal(db);
      renderizarGrillaSabana(focoActual);
      await enviarConRespaldoOffline('guardarCalificacionesLote', {
        notas: [{ ID_EST: idEst, ID_ACT: idAct, NOTA: notaVal }]
      });
    }
  });
}
