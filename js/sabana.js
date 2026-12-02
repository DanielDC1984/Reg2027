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
  asignarEventosSabana();
  refrescarFiltrosSabana();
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

export function renderizarGrillaSabana() {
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

  // Actualizar etiqueta de semana
  const lblSem = document.getElementById('lblSemanaSabana');
  if (fechasSemana.length) {
    lblSem.textContent = estadoSabana.offsetSemanas === 0
      ? `Semana actual (${fechasSemana[0].fecha.slice(5)} al ${fechasSemana[fechasSemana.length - 1].fecha.slice(5)})`
      : `Semana ${estadoSabana.offsetSemanas > 0 ? '+' : ''}${estadoSabana.offsetSemanas} (${fechasSemana[0].fecha.slice(5)} al ${fechasSemana[fechasSemana.length - 1].fecha.slice(5)})`;
  }

  // Mapa asistencia rápida: "ID_EST__FECHA" -> ESTADO
  const mapaAsis = new Map();
  db.asistencia
    .filter(a => a.ID_CURSO === idCur)
    .forEach(a => mapaAsis.set(`${a.ID_EST}__${a.FECHA}`, a.ESTADO));

  // Mapa resumen anual: ID_EST -> objeto resumen
  const mapaAnual = new Map();
  resumenAnual.resumen.forEach(r => mapaAnual.set(r.estudiante.ID_EST, r));

  // Actividades extracurriculares directas del curso/periodo
  const actsExtraCurso = calculo.actividadesPeriodo.filter(a => a.ID_DIM === 'EXTRA_CURSO');

  // Construcción de encabezados agrupados
  let thGrupos = `
    <th rowspan="2" class="sticky left-0 z-20 bg-slate-900 text-white py-2 px-2 text-center w-8 border-r border-slate-700">#</th>
    <th rowspan="2" class="sticky left-8 z-20 bg-slate-900 text-white py-2 px-3 text-left min-w-[200px] border-r border-slate-700">Estudiante</th>
  `;

  let thSubcolumnas = '';

  // 1. Bloque Asistencia Semanal (Colapsable)
  if (estadoSabana.mostrarAsistencia && fechasSemana.length) {
    thGrupos += `<th colspan="${fechasSemana.length}" class="bg-sky-900 text-sky-100 py-1.5 px-2 text-center border-r border-sky-700">Asistencia Semanal</th>`;
    fechasSemana.forEach(f => {
      thSubcolumnas += `<th class="bg-sky-800 text-white py-1.5 px-1.5 text-center text-[10px] border-r border-sky-700 min-w-[54px]">${f.label}</th>`;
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
      thSubcolumnas += `
        <th class="bg-slate-100 text-slate-700 py-1 px-1.5 text-center text-[10px] border-r border-slate-300 min-w-[68px] ${activaBadge}">
          <div class="flex items-center justify-between gap-0.5">
            <span class="truncate max-w-[50px]" title="${act.TITULO}">${act.TITULO}</span>
            <button data-del-act="${act.ID_ACT}" title="Eliminar actividad" class="text-rose-500 hover:text-rose-700 font-bold">×</button>
          </div>
        </th>
      `;
    });

    thSubcolumnas += `<th class="bg-indigo-100 text-indigo-950 py-1 px-2 text-center text-[10px] font-black border-r border-slate-300">Sub</th>`;
  });

  // 2.1 Bloque Extracurricular Directo por Curso (siempre disponible para agregar en cualquier momento)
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
    thSubcolumnas += `
      <th class="bg-amber-50 text-amber-900 py-1 px-1.5 text-center text-[10px] border-r border-amber-200 min-w-[68px]">
        <div class="flex items-center justify-between gap-0.5">
          <span class="truncate max-w-[50px]" title="${act.TITULO}">${act.TITULO}</span>
          <button data-del-act="${act.ID_ACT}" class="text-rose-600 font-bold">×</button>
        </div>
      </th>
    `;
  });
  thSubcolumnas += `<th class="bg-amber-100 text-amber-950 py-1 px-2 text-center text-[10px] font-black border-r border-slate-300">+Pts</th>`;

  // 3. Nota Final del Periodo
  thGrupos += `<th rowspan="2" class="bg-emerald-900 text-white py-2 px-3 text-center font-black border-r border-emerald-700">NOTA<br>PERIODO</th>`;

  // 4. Bloque Resumen Acumulado (Colapsable)
  if (estadoSabana.mostrarResumen) {
    const colsResumen = resumenAnual.periodos.length + 1;
    thGrupos += `<th colspan="${colsResumen}" class="bg-slate-800 text-amber-300 py-1.5 px-2 text-center">Resumen Acumulado</th>`;
    resumenAnual.periodos.forEach(p => {
      thSubcolumnas += `<th class="bg-slate-700 text-white py-1 px-2 text-center text-[10px] border-r border-slate-600">${p.NOMBRE}</th>`;
    });
    thSubcolumnas += `<th class="bg-slate-900 text-amber-300 py-1 px-2 text-center text-[10px] font-black">ANUAL</th>`;
  }

  // Filtrado por buscador
  const filtroTxt = estadoSabana.busqueda.toLowerCase();
  const filasFiltradas = calculo.resultadosEstudiantes.filter(r =>
    r.estudiante.APELLIDOS_NOMBRES.toLowerCase().includes(filtroTxt)
  );

  const tbodyHtml = filasFiltradas.map((res, idx) => {
    const est = res.estudiante;
    let celdas = `
      <td class="sticky left-0 z-10 bg-white py-1.5 px-2 text-center text-slate-400 font-mono border-r border-slate-200">${idx + 1}</td>
      <td class="sticky left-8 z-10 bg-white py-1.5 px-3 font-semibold text-slate-800 border-r border-slate-200 whitespace-nowrap">${est.APELLIDOS_NOMBRES}</td>
    `;

    // Celdas Asistencia Semanal
    if (estadoSabana.mostrarAsistencia && fechasSemana.length) {
      fechasSemana.forEach(f => {
        const estAsis = mapaAsis.get(`${est.ID_EST}__${f.fecha}`) || '';
        const clsColor = COLORES_ASISTENCIA[estAsis] || COLORES_ASISTENCIA[''];
        celdas += `
          <td class="py-1 px-1 text-center border-r border-slate-200 bg-sky-50/30">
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
        celdas += `
          <td class="py-1 px-1 text-center border-r border-slate-200">
            <input type="number" min="0" max="${maxPermitido}" step="1"
              data-nota-est="${est.ID_EST}" data-nota-act="${act.ID_ACT}"
              value="${val !== undefined ? val : ''}"
              class="w-12 text-center border border-slate-200 focus:border-indigo-600 rounded py-0.5 text-xs font-bold outline-none">
          </td>
        `;
      });
      const subDim = res.detalleDimensiones[dim.ID_DIM] ?? 0;
      celdas += `<td class="py-1 px-2 text-center font-black text-indigo-950 bg-indigo-50/60 border-r border-slate-200">${subDim}</td>`;
    });

    // Celdas Extracurricular Directo
    actsExtraCurso.forEach(act => {
      const val = calculo.mapaNotas.get(`${est.ID_EST}__${act.ID_ACT}`);
      celdas += `
        <td class="py-1 px-1 text-center border-r border-amber-200 bg-amber-50/20">
          <input type="number" min="0" max="100" step="1"
            data-nota-est="${est.ID_EST}" data-nota-act="${act.ID_ACT}"
            value="${val !== undefined ? val : ''}"
            class="w-12 text-center border border-amber-200 focus:border-amber-600 rounded py-0.5 text-xs font-bold outline-none">
        </td>
      `;
    });
    celdas += `<td class="py-1 px-2 text-center font-black text-amber-800 bg-amber-50/60 border-r border-slate-200">${res.sumaExtracurricular}</td>`;

    // Nota Periodo
    const aprobado = res.notaFinalPeriodo >= 51;
    const colorFinal = aprobado ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900';
    celdas += `<td class="py-1.5 px-2 text-center font-black text-sm ${colorFinal} border-r border-slate-200">${res.notaFinalPeriodo}</td>`;

    // Celdas Resumen Acumulado (Colapsable)
    if (estadoSabana.mostrarResumen) {
      const infoAnual = mapaAnual.get(est.ID_EST);
      resumenAnual.periodos.forEach(p => {
        const nPer = infoAnual?.notasPeriodos[p.ID_PERIODO] ?? 0;
        celdas += `<td class="py-1.5 px-2 text-center font-bold text-slate-700 bg-slate-50 border-r border-slate-200">${nPer}</td>`;
      });
      const nAnual = infoAnual?.promedioAnual ?? 0;
      const colorAnual = nAnual >= 51 ? 'text-emerald-700' : 'text-rose-600';
      celdas += `<td class="py-1.5 px-2 text-center font-black text-sm bg-slate-100 ${colorAnual}">${nAnual}</td>`;
    }

    return `<tr class="hover:bg-slate-50/90 border-b border-slate-100">${celdas}</tr>`;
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
}

function asignarEventosSabana() {
  document.getElementById('sabanaSelectColegio').addEventListener('change', actualizarSelectoresDependientesSabana);
  document.getElementById('sabanaSelectCurso').addEventListener('change', renderizarGrillaSabana);
  document.getElementById('sabanaSelectPeriodo').addEventListener('change', renderizarGrillaSabana);

  document.getElementById('txtBuscarEstSabana').addEventListener('input', (e) => {
    estadoSabana.busqueda = e.target.value;
    renderizarGrillaSabana();
  });

  // Botones Colapsables y Navegación de Semanas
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

  // Exportadores Módulo 1 (Solo Calificaciones del Periodo)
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

  // Delegación dentro de la grilla (Crear actividad, borrar actividad, clic asistencia, editar nota)
  const contenedor = document.getElementById('contenedorTablaSabana');

  contenedor.addEventListener('click', async (e) => {
    const db = obtenerDBLocal();
    const idCur = document.getElementById('sabanaSelectCurso').value;
    const idPer = document.getElementById('sabanaSelectPeriodo').value;

    // Nueva actividad o nota extracurricular
    if (e.target.dataset.nuevaAct) {
      const idDim = e.target.dataset.nuevaAct;
      const titulo = prompt(idDim === 'EXTRA_CURSO'
        ? 'Nombre de la actividad extracurricular (ej. Olimpiada Matemática):'
        : 'Título de la actividad evaluativa (ej. Práctica 1, Examen):');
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
    }

    // Eliminar actividad
    if (e.target.dataset.delAct) {
      if (!confirm('¿Eliminar esta actividad y sus calificaciones?')) return;
      const idAct = e.target.dataset.delAct;
      db.actividades = db.actividades.filter(a => a.ID_ACT !== idAct);
      db.calificaciones = db.calificaciones.filter(c => c.ID_ACT !== idAct);
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('eliminarActividad', { id: idAct });
    }

    // Clic rápido en asistencia semanal (ciclo P -> F -> R -> L -> vacío)
    if (e.target.dataset.asisEst) {
      const idEst = e.target.dataset.asisEst;
      const fecha = e.target.dataset.asisFecha;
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

  // Cambio de calificación en celda
  contenedor.addEventListener('change', async (e) => {
    if (e.target.dataset.notaEst) {
      const idEst = e.target.dataset.notaEst;
      const idAct = e.target.dataset.notaAct;
      const rawVal = e.target.value.trim();
      const notaVal = rawVal === '' ? '' : Math.round(Number(rawVal));

      const db = obtenerDBLocal();
      const idx = db.calificaciones.findIndex(c => c.ID_EST === idEst && c.ID_ACT === idAct);
      if (idx >= 0) {
        if (notaVal === '') db.calificaciones.splice(idx, 1);
        else db.calificaciones[idx].NOTA = notaVal;
      } else if (notaVal !== '') {
        db.calificaciones.push({ ID_EST: idEst, ID_ACT: idAct, NOTA: notaVal });
      }

      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('guardarCalificacionesLote', {
        notas: [{ ID_EST: idEst, ID_ACT: idAct, NOTA: notaVal }]
      });
    }
  });
}
