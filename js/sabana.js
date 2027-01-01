import { formatoPDFVisual } from './presentacion.js';
import { asegurarCeldaEnGrilla, enfocarCeldaEnGrilla } from './navegacion-grilla.js';
import { validarEntradaNota } from './validacion-notas.js';
import { generarId, esModoPonderado } from './config.js';
import { obtenerDBLocal, guardarDBLocal } from './storage.js';
import { enviarConRespaldoOffline } from './api.js';
import { calcularRendimientoPeriodo, calcularResumenAnualCurso } from './calculos.js';
import { exportarSabanaExcel, exportarSabanaPDF, exportarBoletinAnualPDF } from './exportadores.js';
import { hoyLocal, esc } from './utils.js';
import { hoyAsistenciaBolivia, permiteAsistencia, siguienteAsistencia, obtenerFechasSemanaCurso } from './asistencia-fechas.js';

let estadoSabana = {
  mostrarAsistencia: true,
  mostrarExtra: true,
  mostrarResumen: false,
  mostrarAuxiliar: false,
  offsetSemanas: 0,
  busqueda: '',
  actividadesActivas: new Set()
};

const COLORES_ASISTENCIA = {
  '': 'bg-white text-slate-400 border-slate-200',
  'P': 'bg-emerald-100 text-emerald-800 border-emerald-300',
  'F': 'bg-rose-100 text-rose-800 border-rose-300',
  'R': 'bg-amber-100 text-amber-800 border-amber-300',
  'L': 'bg-sky-100 text-sky-800 border-sky-300'
};

function mayus(val) {
  return String(val ?? '').trim().toUpperCase();
}

function abreviarDimensionSabana(nombre) {
  const n = mayus(nombre);
  if (n.startsWith('AUTOEV')) return 'AE';
  return n;
}

function claseNotaMenor51Porciento(valor, maxPts) {
  if (valor === undefined || valor === null || valor === '') return 'bg-transparent text-slate-800';
  const num = Number(valor);
  const max = Number(maxPts || 100);
  if (isNaN(num) || max <= 0) return 'bg-transparent text-slate-800';
  return (num / max) < 0.51
    ? 'bg-transparent text-rose-600'
    : 'bg-transparent text-slate-800';
}

function claseSubtotalDimension(valor, maxPts) {
  const num = Number(valor ?? 0);
  const max = Number(maxPts || 100);
  return (max > 0 && (num / max) < 0.51)
    ? 'bg-indigo-50/60 text-rose-600'
    : 'bg-indigo-50/60 text-indigo-950';
}

function claseNotaPeriodo(nota) {
  const n = Number(nota ?? 0);
  if (n === 50) return 'bg-amber-300 text-amber-950 ring-2 ring-inset ring-amber-500';
  if (n >= 51) return 'bg-emerald-100 text-emerald-900';
  return 'bg-rose-100 text-rose-900';
}

export function inicializarModuloSabana() {
  inyectarEstilosHojaCalculo();
  inyectarContenedorModalesSabana();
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
      max-height: 68px;
      max-width: 88px;
      font-size: 9px;
      line-height: 1.08;
      text-transform: uppercase;
      overflow: hidden;
      white-space: normal;
      word-break: break-word;
      display: inline-block;
      text-align: left;
    }
    .texto-vertical-fijo {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      max-height: 82px;
      font-size: 9.5px;
      line-height: 1.08;
      text-transform: uppercase;
      white-space: nowrap;
      display: inline-block;
      letter-spacing: 0.02em;
    }
  `;
  document.head.appendChild(style);
}

function inyectarContenedorModalesSabana() {
  if (document.getElementById('sabanaModalBackdrop')) return;
  const wrapper = document.createElement('div');
  wrapper.innerHTML = `
    <div id="sabanaModalBackdrop" class="hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div id="sabanaModalCard" class="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"></div>
    </div>
    <div id="sabanaToast" class="hidden fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-3 rounded-2xl shadow-xl border border-slate-700 flex items-center gap-2 transition-all"></div>
  `;
  document.body.appendChild(wrapper);
}

function mostrarToastSabana(mensaje, tipo = 'ok') {
  const toast = document.getElementById('sabanaToast');
  if (!toast) return;
  const icono = tipo === 'error' ? '⚠️' : '✅';
  toast.innerHTML = `<span>${esc(icono)}</span><span>${esc(mensaje)}</span>`;
  toast.classList.remove('hidden');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add('hidden'), 3200);
}

function cerrarModalSabana() {
  const backdrop = document.getElementById('sabanaModalBackdrop');
  if (backdrop) backdrop.classList.add('hidden');
}

function abrirModalTexto({ titulo, subtitulo = '', label, valorInicial = '', placeholder = '', textoBoton = 'Guardar', colorBoton = 'bg-indigo-600 hover:bg-indigo-700' }) {
  return new Promise((resolve) => {
    const backdrop = document.getElementById('sabanaModalBackdrop');
    const card = document.getElementById('sabanaModalCard');

    card.innerHTML = `
      <div class="bg-indigo-950 text-white px-5 py-4 flex items-center justify-between">
        <div>
          <h3 class="text-sm font-extrabold">${esc(titulo)}</h3>
          ${subtitulo ? `<p class="text-[11px] text-indigo-300 mt-0.5">${esc(subtitulo)}</p>` : ''}
        </div>
        <button type="button" id="btnCerrarModalX" class="text-indigo-300 hover:text-white text-base font-bold px-2">✕</button>
      </div>
      <form id="formModalTextoSabana" class="p-5 space-y-4">
        <div>
          <label class="block text-xs font-bold text-slate-700 mb-1.5">${esc(label)}</label>
          <input type="text" id="inputModalTextoSabana" required placeholder="${esc(placeholder)}"
            class="w-full border-2 border-slate-200 focus:border-indigo-600 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none uppercase">
        </div>
        <div class="flex items-center justify-end gap-2 pt-1">
          <button type="button" id="btnCancelarModalSabana"
            class="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100">Cancelar</button>
          <button type="submit"
            class="${colorBoton} text-white px-4 py-2 rounded-xl text-xs font-extrabold shadow-sm">${esc(textoBoton)}</button>
        </div>
      </form>
    `;

    const input = document.getElementById('inputModalTextoSabana');
    input.value = valorInicial;
    backdrop.classList.remove('hidden');
    setTimeout(() => { input.focus(); input.select(); }, 30);

    const finalizar = (val) => {
      cerrarModalSabana();
      resolve(val ? val.toUpperCase() : null);
    };

    document.getElementById('btnCerrarModalX').onclick = () => finalizar(null);
    document.getElementById('btnCancelarModalSabana').onclick = () => finalizar(null);
    backdrop.onclick = (ev) => { if (ev.target === backdrop) finalizar(null); };
    document.getElementById('formModalTextoSabana').onsubmit = (ev) => {
      ev.preventDefault();
      finalizar(input.value.trim());
    };
  });
}

function abrirModalConfirmar({ titulo, mensaje, textoConfirmar = 'Eliminar' }) {
  return new Promise((resolve) => {
    const backdrop = document.getElementById('sabanaModalBackdrop');
    const card = document.getElementById('sabanaModalCard');

    card.innerHTML = `
      <div class="p-5 space-y-4">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center text-lg shrink-0">🗑️</div>
          <div>
            <h3 class="text-sm font-extrabold text-slate-900">${esc(titulo)}</h3>
            <p class="text-xs text-slate-600 mt-1 leading-relaxed">${esc(mensaje)}</p>
          </div>
        </div>
        <div class="flex items-center justify-end gap-2 pt-2">
          <button type="button" id="btnConfCancelar"
            class="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100">Cancelar</button>
          <button type="button" id="btnConfAceptar"
            class="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-xl text-xs font-extrabold shadow-sm">${esc(textoConfirmar)}</button>
        </div>
      </div>
    `;

    backdrop.classList.remove('hidden');
    const finalizar = (ok) => { cerrarModalSabana(); resolve(ok); };

    document.getElementById('btnConfCancelar').onclick = () => finalizar(false);
    document.getElementById('btnConfAceptar').onclick = () => finalizar(true);
    backdrop.onclick = (ev) => { if (ev.target === backdrop) finalizar(false); };
  });
}

function abrirModalNuevaRubricaAux() {
  return new Promise((resolve) => {
    const backdrop = document.getElementById('sabanaModalBackdrop');
    const card = document.getElementById('sabanaModalCard');
    let tipoSeleccionado = 'SUMA';

    card.innerHTML = `
      <div class="bg-purple-950 text-white px-5 py-4 flex items-center justify-between">
        <div>
          <h3 class="text-sm font-extrabold">Nueva Rúbrica / Columna Auxiliar</h3>
          <p class="text-[11px] text-purple-200 mt-0.5">Evalúa por subcriterios y calcula el total automáticamente</p>
        </div>
        <button type="button" id="btnRubX" class="text-purple-200 hover:text-white text-base font-bold px-2">✕</button>
      </div>
      <form id="formModalRubrica" class="p-5 space-y-4">
        <div>
          <label class="block text-xs font-bold text-slate-700 mb-1">Nombre de la actividad / rúbrica</label>
          <input type="text" id="rubTitulo" required placeholder="Ej. TRÍPTICO SOBRE FUNCIONES"
            class="w-full border-2 border-slate-200 focus:border-purple-600 rounded-xl px-3.5 py-2 text-xs font-bold outline-none uppercase">
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-700 mb-1.5">¿Cómo calcular el resultado final?</label>
          <div class="grid grid-cols-2 gap-2.5">
            <button type="button" id="optCalcSuma"
              class="p-3 rounded-2xl border-2 border-purple-600 bg-purple-50 text-left transition">
              <div class="text-xs font-extrabold text-purple-950">➕ Sumar puntos</div>
              <div class="text-[10px] text-purple-700 mt-0.5">Ej. 10 + 15 + 10 = 35</div>
            </button>
            <button type="button" id="optCalcProm"
              class="p-3 rounded-2xl border-2 border-slate-200 bg-white hover:bg-slate-50 text-left transition">
              <div class="text-xs font-extrabold text-slate-800">📊 Promediar</div>
              <div class="text-[10px] text-slate-500 mt-0.5">Media redondeada (0-100)</div>
            </button>
          </div>
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-700 mb-1">Primer subcriterio</label>
          <input type="text" id="rubPrimerSub" required value="CREATIVIDAD" placeholder="Ej. CREATIVIDAD, ORTOGRAFÍA..."
            class="w-full border-2 border-slate-200 focus:border-purple-600 rounded-xl px-3.5 py-2 text-xs font-bold outline-none uppercase">
        </div>

        <div class="flex items-center justify-end gap-2 pt-1">
          <button type="button" id="btnRubCancelar"
            class="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100">Cancelar</button>
          <button type="submit"
            class="bg-purple-700 hover:bg-purple-800 text-white px-4 py-2 rounded-xl text-xs font-extrabold shadow-sm">Crear Rúbrica</button>
        </div>
      </form>
    `;

    const btnSuma = document.getElementById('optCalcSuma');
    const btnProm = document.getElementById('optCalcProm');
    const actualizarUIModo = () => {
      if (tipoSeleccionado === 'SUMA') {
        btnSuma.className = 'p-3 rounded-2xl border-2 border-purple-600 bg-purple-50 text-left transition';
        btnProm.className = 'p-3 rounded-2xl border-2 border-slate-200 bg-white hover:bg-slate-50 text-left transition';
      } else {
        btnProm.className = 'p-3 rounded-2xl border-2 border-purple-600 bg-purple-50 text-left transition';
        btnSuma.className = 'p-3 rounded-2xl border-2 border-slate-200 bg-white hover:bg-slate-50 text-left transition';
      }
    };

    btnSuma.onclick = () => { tipoSeleccionado = 'SUMA'; actualizarUIModo(); };
    btnProm.onclick = () => { tipoSeleccionado = 'PROMEDIO'; actualizarUIModo(); };

    backdrop.classList.remove('hidden');
    const inpTitulo = document.getElementById('rubTitulo');
    setTimeout(() => inpTitulo.focus(), 30);

    const finalizar = (res) => { cerrarModalSabana(); resolve(res); };
    document.getElementById('btnRubX').onclick = () => finalizar(null);
    document.getElementById('btnRubCancelar').onclick = () => finalizar(null);
    backdrop.onclick = (ev) => { if (ev.target === backdrop) finalizar(null); };

    document.getElementById('formModalRubrica').onsubmit = (ev) => {
      ev.preventDefault();
      const titulo = inpTitulo.value.trim().toUpperCase();
      const primerSub = document.getElementById('rubPrimerSub').value.trim().toUpperCase();
      if (!titulo || !primerSub) return;
      finalizar({ titulo, tipoCalculo: tipoSeleccionado, primerSub });
    };
  });
}

function abrirModalTransferirAux(grupo, actividadesCursoPer, dimensiones) {
  return new Promise((resolve) => {
    const backdrop = document.getElementById('sabanaModalBackdrop');
    const card = document.getElementById('sabanaModalCard');

    const botonesOpciones = actividadesCursoPer.map(act => {
      const dim = dimensiones.find(d => d.ID_DIM === act.ID_DIM);
      const nomDim = dim ? abreviarDimensionSabana(dim.NOMBRE) : 'EXTRA';
      const maxPts = dim ? (esModoPonderado(dim.MODO_EVALUACION) ? 100 : dim.PUNTAJE_MAX) : 100;
      return `
        <button type="button" data-pick-act="${esc(act.ID_ACT)}"
          class="w-full text-left p-3 rounded-2xl border border-slate-200 hover:border-purple-500 hover:bg-purple-50/70 transition flex items-center justify-between gap-2">
          <div>
            <span class="inline-block text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800">${esc(nomDim)}</span>
            <div class="text-xs font-extrabold text-slate-800 mt-1 uppercase">${esc(mayus(act.TITULO))}</div>
          </div>
          <span class="text-[11px] font-bold text-slate-400 shrink-0">Máx ${maxPts} pts →</span>
        </button>
      `;
    }).join('');

    card.innerHTML = `
      <div class="bg-purple-950 text-white px-5 py-4 flex items-center justify-between">
        <div>
          <h3 class="text-sm font-extrabold">Transferir Notas a la Sábana</h3>
          <p class="text-[11px] text-purple-200 mt-0.5">Origen: "${esc(mayus(grupo.TITULO))}" (${esc(grupo.TIPO_CALCULO)})</p>
        </div>
        <button type="button" id="btnTransX" class="text-purple-200 hover:text-white text-base font-bold px-2">✕</button>
      </div>
      <div class="p-5 space-y-3">
        <p class="text-xs text-slate-600">Selecciona la actividad oficial donde deseas volcar las notas redondeadas:</p>
        <div class="space-y-2 max-h-64 overflow-y-auto pr-1">
          ${botonesOpciones}
        </div>
        <div class="flex justify-end pt-2">
          <button type="button" id="btnTransCancelar"
            class="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100">Cancelar</button>
        </div>
      </div>
    `;

    backdrop.classList.remove('hidden');
    const finalizar = (actObj) => { cerrarModalSabana(); resolve(actObj); };

    document.getElementById('btnTransX').onclick = () => finalizar(null);
    document.getElementById('btnTransCancelar').onclick = () => finalizar(null);
    backdrop.onclick = (ev) => { if (ev.target === backdrop) finalizar(null); };

    card.querySelectorAll('[data-pick-act]').forEach(btn => {
      btn.onclick = () => {
        const elegida = actividadesCursoPer.find(a => a.ID_ACT === btn.dataset.pickAct);
        finalizar(elegida || null);
      };
    });
  });
}

export function refrescarFiltrosSabana() {
  const db = obtenerDBLocal();
  const selCol = document.getElementById('sabanaSelectColegio');
  const colActual = selCol.value;

  selCol.innerHTML = db.colegios.length
    ? db.colegios.map(c => `<option value="${esc(c.ID_COLEGIO)}">${esc(c.NOMBRE)} (${esc(c.GESTION)})</option>`).join('')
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
    ? cursos.map(c => `<option value="${esc(c.ID_CURSO)}">${esc(c.CURSO)} — ${esc(c.AREA)}</option>`).join('')
    : '<option value="">-- Sin cursos --</option>';

  selPer.innerHTML = periodos.length
    ? periodos.map(p => `<option value="${esc(p.ID_PERIODO)}">${esc(p.NOMBRE)}</option>`).join('')
    : '<option value="">-- Sin periodos --</option>';

  if (curActual && cursos.some(c => c.ID_CURSO === curActual)) selCur.value = curActual;
  if (perActual && periodos.some(p => p.ID_PERIODO === perActual)) selPer.value = perActual;

  renderizarGrillaSabana();
}

function construirCeldaSubcolumnaActividad(act, esExtra = false, activaBadge = '') {
  const tituloMayus = mayus(act.TITULO);
  const bgClass = esExtra
    ? 'bg-amber-50 text-amber-900 border-amber-200'
    : `bg-slate-100 text-slate-700 border-slate-300 ${activaBadge}`;

  return `
    <th data-actividad-id="${esc(act.ID_ACT)}" class="${bgClass} p-1 text-center text-[10px] border-r min-w-[54px] align-bottom" title="${esc(tituloMayus)}">
      <div class="flex flex-col items-center justify-between h-[88px]">
        <div class="flex items-center justify-center gap-1 w-full pb-0.5 border-b border-slate-300/60">
          <button data-edit-act="${esc(act.ID_ACT)}" title="Editar criterio"
            class="text-indigo-600 hover:text-indigo-800 hover:bg-indigo-100/80 rounded px-1 leading-none text-[10px] font-bold">✏️</button>
          <button data-del-act="${esc(act.ID_ACT)}" title="Eliminar criterio"
            class="text-rose-500 hover:text-rose-700 hover:bg-rose-100/80 rounded px-1 leading-none text-[11px] font-black">×</button>
        </div>
        <div class="flex-1 flex items-center justify-center w-full overflow-hidden py-0.5 px-0.5">
          <span class="texto-criterio-vertical font-bold">${esc(tituloMayus)}</span>
        </div>
      </div>
    </th>
  `;
}

function construirCeldaSubcriterioAux(grupo, sub) {
  const subMayus = mayus(sub.titulo);
  return `
    <th class="bg-purple-50 text-purple-950 p-1 text-center text-[10px] border-r border-purple-200 min-w-[54px] align-bottom" title="${esc(subMayus)}">
      <div class="flex flex-col items-center justify-between h-[88px]">
        <div class="flex items-center justify-center gap-1 w-full pb-0.5 border-b border-purple-200">
          <button data-edit-sub="${esc(grupo.ID_GRUPO)}__${esc(sub.id)}" title="Editar subcriterio"
            class="text-purple-700 hover:bg-purple-200/70 rounded px-1 leading-none text-[10px] font-bold">✏️</button>
          <button data-del-sub="${esc(grupo.ID_GRUPO)}__${esc(sub.id)}" title="Eliminar subcriterio"
            class="text-rose-500 hover:bg-rose-100 rounded px-1 leading-none text-[11px] font-black">×</button>
        </div>
        <div class="flex-1 flex items-center justify-center w-full overflow-hidden py-0.5 px-0.5">
          <span class="texto-criterio-vertical font-bold">${esc(subMayus)}</span>
        </div>
      </div>
    </th>
  `;
}

// Si aparece la primera nota o desaparece la última de una actividad,
// cambia el denominador de la dimensión de TODOS los estudiantes.
export function actualizarTotalesFilaEnDOM(idEst) {
  const contenedor = document.getElementById('contenedorTablaSabana');
  if(!contenedor) return;
  const db = obtenerDBLocal();
  const idCol = document.getElementById('sabanaSelectColegio').value;
  const idCur = document.getElementById('sabanaSelectCurso').value;
  const idPer = document.getElementById('sabanaSelectPeriodo').value;
  const calculo = calcularRendimientoPeriodo(db, idCol, idCur, idPer);
  const anterior=estadoSabana.actividadesActivas;
  const actuales=calculo.actividadesActivas;
  const cambioActivacion=anterior.size!==actuales.size||[...anterior].some(k=>!actuales.has(k));
  estadoSabana.actividadesActivas=new Set(actuales);
  if(cambioActivacion) contenedor.querySelectorAll('[data-actividad-id]').forEach(th=>{
    th.classList.toggle('opacity-60',!actuales.has(th.dataset.actividadId));
  });
  const filas=cambioActivacion
    ? Array.from(contenedor.querySelectorAll('tr[data-est-row]'))
    : Array.from(contenedor.querySelectorAll('tr[data-est-row]')).filter(tr=>tr.dataset.estRow===idEst);
  const porEst=new Map(calculo.resultadosEstudiantes.map(r=>[r.estudiante.ID_EST,r]));
  const resumenAnual=estadoSabana.mostrarResumen?calcularResumenAnualCurso(db,idCol,idCur):null;
  const mapaAnual=resumenAnual?new Map(resumenAnual.resumen.map(r=>[r.estudiante.ID_EST,r])):null;

  filas.forEach(tr=>{
    const idFila=tr.dataset.estRow;
    const res=porEst.get(idFila);
    if(!res) return;
    calculo.dimensiones.forEach(dim=>{
      const tdSub=tr.querySelector(`[data-sub-dim="${dim.ID_DIM}"]`);
      if(tdSub) {
        const valDim=res.detalleDimensiones[dim.ID_DIM]??0;
        tdSub.textContent=valDim;
        tdSub.className=`py-0.5 px-1.5 text-center font-black ${claseSubtotalDimension(valDim,dim.PUNTAJE_MAX)} border-r border-slate-200 select-none`;
      }
    });
    const tdExtra=tr.querySelector('[data-sub-extra="1"]');
    if(tdExtra) tdExtra.textContent=res.sumaExtracurricular;
    const tdFinal=tr.querySelector('[data-nota-final="1"]');
    if(tdFinal) {
      tdFinal.textContent=res.notaFinalPeriodo;
      tdFinal.className=`py-0.5 px-1.5 text-center font-black text-sm ${claseNotaPeriodo(res.notaFinalPeriodo)} border-r border-slate-200 select-none`;
    }
    if(resumenAnual) {
      const infoAnual=mapaAnual.get(idFila);
      if(infoAnual) {
        resumenAnual.periodos.forEach(p=>{
          const tdPer=tr.querySelector(`[data-res-per="${p.ID_PERIODO}"]`);
          if(tdPer) {
            const nP=infoAnual.notasPeriodos[p.ID_PERIODO]??0;
            tdPer.textContent=nP;
            tdPer.className=`py-0.5 px-2 text-center font-bold bg-slate-50 ${nP===50?'text-amber-700':(nP<51?'text-rose-600':'text-slate-700')} border-r border-slate-200 select-none`;
          }
        });
        const tdAnual=tr.querySelector('[data-res-anual="1"]');
        if(tdAnual) {
          const nAnual=infoAnual.promedioAnual??0;
          tdAnual.textContent=nAnual;
          tdAnual.className=`py-0.5 px-2 text-center font-black text-sm bg-slate-100 ${nAnual===50?'text-amber-700':(nAnual>=51?'text-emerald-700':'text-rose-600')} border-r border-slate-200 select-none`;
        }
      }
    }
    if(estadoSabana.mostrarAuxiliar&&idFila===idEst) {
      const auxGrupos=(db.auxGrupos||[]).filter(g=>g.ID_CURSO===idCur&&g.ID_PERIODO===idPer);
      auxGrupos.forEach(g=>{
        const tdAux=tr.querySelector(`[data-aux-res="${g.ID_GRUPO}"]`);
        if(!tdAux) return;
        let subs=[];try{subs=JSON.parse(g.SUBCRITERIOS_JSON||'[]');}catch{subs=[];}
        let suma=0,count=0;
        subs.forEach(sub=>{
          const reg=(db.auxNotas||[]).find(n=>n.ID_EST===idFila&&n.ID_SUB===sub.id);
          if(reg&&reg.NOTA!==''&&reg.NOTA!==null&&!isNaN(Number(reg.NOTA))) {suma+=Number(reg.NOTA);count++;}
        });
        tdAux.textContent=count===0?'':g.TIPO_CALCULO==='PROMEDIO'?Math.round(suma/count):Math.round(suma);
      });
    }
  });
}

export function renderizarGrillaSabana(focoDestino = null) {
  for (const [id, valor] of [['btnToggleAsistenciaSabana', estadoSabana.mostrarAsistencia], ['btnToggleExtraSabana', estadoSabana.mostrarExtra],
    ['btnToggleResumenSabana', estadoSabana.mostrarResumen], ['btnToggleAuxiliarSabana', estadoSabana.mostrarAuxiliar]]) {
    document.getElementById(id)?.setAttribute?.('aria-pressed', String(valor));
  }
  const db = obtenerDBLocal();
  const idCol = document.getElementById('sabanaSelectColegio').value;
  const idCur = document.getElementById('sabanaSelectCurso').value;
  const idPer = document.getElementById('sabanaSelectPeriodo').value;
  const contenedor = document.getElementById('contenedorTablaSabana');
  const contexto = document.getElementById('contextoAmpliadoSabana');
  if (contexto) {
    const c = db.cursos.find(c=>c.ID_CURSO===idCur);
    const p = db.periodos.find(p=>p.ID_PERIODO===idPer);
    const u = db.colegios.find(c=>c.ID_COLEGIO===idCol);
    contexto.textContent = [u?.NOMBRE,c?.CURSO,c?.AREA,p?.NOMBRE].filter(Boolean).join(' · ') || 'Seleccione curso y periodo';
  }

  if (!idCol || !idCur || !idPer) {
    contenedor.innerHTML = '<p class="p-8 text-center text-xs text-slate-400">Seleccione Unidad Educativa, Curso y Periodo.</p>';
    return;
  }

  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const calculo = calcularRendimientoPeriodo(db, idCol, idCur, idPer);
  estadoSabana.actividadesActivas=new Set(calculo.actividadesActivas);
  const resumenAnual = estadoSabana.mostrarResumen ? calcularResumenAnualCurso(db, idCol, idCur) : null;
  const instanteAsis = new Date();
  const hoyAsis = hoyAsistenciaBolivia(instanteAsis);
  const fechasSemana = obtenerFechasSemanaCurso(curso?.DIAS_CLASE, estadoSabana.offsetSemanas, instanteAsis);

  const lblSem = document.getElementById('lblSemanaSabana');
  if (fechasSemana.length) {
    lblSem.textContent = estadoSabana.offsetSemanas === 0
      ? `Semana actual (${fechasSemana[0].fecha.slice(5)} al ${fechasSemana[fechasSemana.length - 1].fecha.slice(5)})`
      : `Semana ${estadoSabana.offsetSemanas > 0 ? '+' : ''}${estadoSabana.offsetSemanas} (${fechasSemana[0].fecha.slice(5)} al ${fechasSemana[fechasSemana.length - 1].fecha.slice(5)})`;
  }

  const mapaAsis = new Map();
  if (estadoSabana.mostrarAsistencia) {
    db.asistencia
      .filter(a => a.ID_CURSO === idCur)
      .forEach(a => mapaAsis.set(`${a.ID_EST}__${a.FECHA}`, a.ESTADO));
  }

  const mapaAnual = new Map();
  if (resumenAnual) {
    resumenAnual.resumen.forEach(r => mapaAnual.set(r.estudiante.ID_EST, r));
  }

  const actsExtraCurso = calculo.actividadesPeriodo.filter(a => a.ID_DIM === 'EXTRA_CURSO');

  const auxGrupos = estadoSabana.mostrarAuxiliar
    ? (db.auxGrupos || [])
        .filter(g => g.ID_CURSO === idCur && g.ID_PERIODO === idPer)
        .map(g => {
          let subs = [];
          try { subs = JSON.parse(g.SUBCRITERIOS_JSON || '[]'); } catch { subs = []; }
          return { ...g, subcriterios: subs };
        })
    : [];

  const mapaAuxNotas = new Map();
  if (estadoSabana.mostrarAuxiliar) {
    (db.auxNotas || []).forEach(n => {
      if (n.NOTA !== '' && n.NOTA !== null && !isNaN(Number(n.NOTA))) {
        mapaAuxNotas.set(`${n.ID_EST}__${n.ID_SUB}`, Number(n.NOTA));
      }
    });
  }

  let thGrupos = `
    <th rowspan="2" class="grilla-numero sticky left-0 z-20 bg-slate-900 text-white py-1.5 px-2 text-center w-8 border-r border-slate-700 uppercase">#</th>
    <th rowspan="2" class="grilla-nombre sticky left-8 z-20 bg-slate-900 text-white py-1.5 px-3 text-left min-w-[200px] border-r border-slate-700 uppercase">ESTUDIANTE</th>
  `;

  let thSubcolumnas = '';

  // 1. Bloque Asistencia Semanal con botón ✓P por cada fecha
  if (estadoSabana.mostrarAsistencia && fechasSemana.length) {
    thGrupos += `<th colspan="${fechasSemana.length}" class="bg-sky-900 text-sky-100 py-1 px-2 text-center border-r border-sky-700 uppercase">ASISTENCIA SEMANAL</th>`;
    fechasSemana.forEach(f => {
      const futura = f.fecha > hoyAsis;
      const actual = f.fecha === hoyAsis;
      thSubcolumnas += `
        <th class="${actual ? 'bg-emerald-700' : futura ? 'bg-slate-700' : 'bg-sky-800'} text-white py-1 px-1 text-center text-[10px] border-r border-sky-700 min-w-[52px] align-bottom pb-1.5 uppercase">
          <div class="flex flex-col items-center justify-between h-[82px]">
            <button type="button" data-asis-todos-fecha="${f.fecha}" ${futura ? 'disabled' : ''} title="${futura ? 'Fecha futura: no se puede registrar asistencia' : 'Marcar todos Presentes en '+f.label}"
              class="${futura ? 'bg-slate-300 opacity-60' : 'bg-emerald-500 hover:bg-emerald-400'} text-slate-950 font-black px-1.5 py-0.5 rounded text-[9px] leading-none shadow-xs">
              ✓P
            </button>
            <span class="leading-tight">${f.label}${actual ? ' · HOY' : futura ? ' · FUTURO' : ''}</span>
          </div>
        </th>
      `;
    });
  }

  // 2. Bloque Dimensiones + Actividades
  calculo.dimensiones.forEach(dim => {
    const acts = calculo.actividadesPeriodo.filter(a => a.ID_DIM === dim.ID_DIM);
    const colspan = acts.length + 1;
    const dimNombreCorto = abreviarDimensionSabana(dim.NOMBRE);
    const bgHeader = dim.ES_EXTRACURRICULAR === 'SI' ? 'bg-amber-700 text-white' : 'bg-indigo-900 text-white';

    thGrupos += `
      <th colspan="${colspan}" class="${bgHeader} py-1 px-2 text-center border-r border-indigo-700 uppercase">
        <div class="flex items-center justify-center gap-1.5">
          <span title="${esc(mayus(dim.NOMBRE))}">${esc(dimNombreCorto)} (${esc(dim.PUNTAJE_MAX)})</span>
          <button data-nueva-act="${esc(dim.ID_DIM)}" title="Agregar actividad en ${esc(mayus(dim.NOMBRE))}"
            class="bg-white/20 hover:bg-white/30 text-white px-1.5 py-0.5 rounded text-[11px] font-black leading-none">+</button>
        </div>
      </th>
    `;

    acts.forEach(act => {
      const activaBadge = calculo.actividadesActivas.has(act.ID_ACT) ? '' : 'opacity-60';
      thSubcolumnas += construirCeldaSubcolumnaActividad(act, false, activaBadge);
    });

    thSubcolumnas += `
      <th class="bg-indigo-100 text-indigo-950 py-1 px-1 text-center font-black border-r border-slate-300 min-w-[30px] align-middle">
        <div class="flex items-center justify-center h-[88px]">
          <span class="texto-vertical-fijo font-black">TOTAL ${esc(dimNombreCorto)}</span>
        </div>
      </th>
    `;
  });

  // 2.1 Bloque Extracurricular Directo por Curso (Colapsable)
  if (estadoSabana.mostrarExtra) {
    const colSpanExtra = actsExtraCurso.length + 1;
    thGrupos += `
      <th colspan="${colSpanExtra}" class="bg-amber-600 text-white py-1 px-2 text-center border-r border-amber-500 uppercase">
        <div class="flex items-center justify-center gap-1">
          <span>EXTRA</span>
          <button data-nueva-act="EXTRA_CURSO" title="Agregar nota extracurricular"
            class="bg-white/25 hover:bg-white/40 text-white px-1.5 py-0.5 rounded text-[11px] font-black leading-none">+</button>
        </div>
      </th>
    `;
    actsExtraCurso.forEach(act => {
      thSubcolumnas += construirCeldaSubcolumnaActividad(act, true);
    });
    thSubcolumnas += `
      <th class="bg-amber-100 text-amber-950 py-1 px-1 text-center font-black border-r border-slate-300 min-w-[30px] align-middle">
        <div class="flex items-center justify-center h-[88px]">
          <span class="texto-vertical-fijo font-black">+PTS</span>
        </div>
      </th>
    `;
  }

  // 3. Nota Final del Periodo
  thGrupos += `
    <th rowspan="2" class="bg-emerald-900 text-white py-1 px-1.5 text-center font-black border-r border-emerald-700 min-w-[34px] align-middle">
      <div class="flex items-center justify-center h-[112px]">
        <span class="texto-vertical-fijo font-black text-white">NOTA PERIODO</span>
      </div>
    </th>
  `;

  // 4. Bloque Resumen Acumulado (Colapsable)
  if (estadoSabana.mostrarResumen && resumenAnual) {
    const colsResumen = resumenAnual.periodos.length + 1;
    thGrupos += `<th colspan="${colsResumen}" class="bg-slate-800 text-amber-300 py-1 px-2 text-center border-r border-slate-700 uppercase">RESUMEN ACUMULADO</th>`;
    resumenAnual.periodos.forEach((p, idxP) => {
      thSubcolumnas += `<th title="${esc(mayus(p.NOMBRE))}" class="bg-slate-700 text-white py-1 px-2 text-center text-[11px] font-extrabold border-r border-slate-600 align-bottom pb-2 uppercase">${idxP + 1}T</th>`;
    });
    thSubcolumnas += `<th title="PROMEDIO ANUAL" class="bg-slate-900 text-amber-300 py-1 px-2.5 text-center text-[11px] font-black border-r border-slate-700 align-bottom pb-2 uppercase">A</th>`;
  }

  // 5. Bloque Auxiliar / Rúbricas (Colapsable)
  if (estadoSabana.mostrarAuxiliar) {
    if (!auxGrupos.length) {
      thGrupos += `
        <th rowspan="2" class="bg-purple-900 text-white py-1.5 px-3 text-center uppercase">
          <div class="flex flex-col items-center gap-1">
            <span>AUXILIAR / RÚBRICAS</span>
            <button data-nuevo-aux-grupo="1" class="bg-white/20 hover:bg-white/35 text-white px-2.5 py-1 rounded-lg text-[10px] font-black uppercase">+ RÚBRICA</button>
          </div>
        </th>
      `;
    } else {
      auxGrupos.forEach((g, idxG) => {
        const spanG = g.subcriterios.length + 1;
        const etiquetaCalc = g.TIPO_CALCULO === 'PROMEDIO' ? 'PROM' : 'SUMA';
        const tituloGrupoMayus = mayus(g.TITULO);
        thGrupos += `
          <th colspan="${spanG}" class="bg-purple-900 text-white py-1 px-2 text-center border-r border-purple-700 uppercase">
            <div class="flex items-center justify-center gap-1 flex-wrap">
              <span class="truncate max-w-[130px]" title="${esc(tituloGrupoMayus)}">${esc(tituloGrupoMayus)}</span>
              <button data-toggle-calc-aux="${esc(g.ID_GRUPO)}" title="Cambiar fórmula entre Suma y Promedio redondeado"
                class="bg-purple-700 hover:bg-purple-600 text-amber-200 px-1.5 py-0.5 rounded text-[9px] font-black uppercase">${etiquetaCalc}</button>
              <button data-nuevo-sub="${esc(g.ID_GRUPO)}" title="Agregar subcriterio"
                class="bg-white/20 hover:bg-white/35 text-white px-1.5 py-0.5 rounded text-[10px] font-black uppercase">+SUB</button>
              <button data-del-aux-grupo="${esc(g.ID_GRUPO)}" title="Eliminar rúbrica"
                class="text-rose-300 hover:text-white px-1 text-[11px] font-black">×</button>
              ${idxG === auxGrupos.length - 1 ? `<button data-nuevo-aux-grupo="1" title="Nueva rúbrica auxiliar" class="bg-emerald-500/80 hover:bg-emerald-500 text-white px-1.5 py-0.5 rounded text-[10px] font-black uppercase">+RÚB</button>` : ''}
            </div>
          </th>
        `;

        g.subcriterios.forEach(sub => {
          thSubcolumnas += construirCeldaSubcriterioAux(g, sub);
        });

        thSubcolumnas += `
          <th class="bg-purple-200 text-purple-950 p-1 text-center text-[10px] font-black border-r border-purple-300 min-w-[60px] align-bottom uppercase">
            <div class="flex flex-col items-center justify-between h-[88px]">
              <button data-transferir-aux="${esc(g.ID_GRUPO)}" title="Copiar esta columna hacia un criterio oficial de la sábana"
                class="bg-purple-800 hover:bg-purple-950 text-white px-1.5 py-0.5 rounded text-[9px] font-black leading-tight uppercase">
                ⬅ PASAR
              </button>
              <span class="pb-1">${g.TIPO_CALCULO === 'PROMEDIO' ? 'PROM' : 'SUMA'}</span>
            </div>
          </th>
        `;
      });
    }
  }

  const filtroTxt = estadoSabana.busqueda.toLowerCase();
  const filasFiltradas = calculo.resultadosEstudiantes.filter(r =>
    r.estudiante.APELLIDOS_NOMBRES.toLowerCase().includes(filtroTxt)
  );

  const tbodyHtml = filasFiltradas.map((res, rowIdx) => {
    const est = res.estudiante;
    let colIdx = 0;
    let celdas = `
      <td class="grilla-numero sticky left-0 z-10 bg-white py-0.5 px-2 text-center text-slate-400 font-mono border-r border-slate-200 select-none">${rowIdx + 1}</td>
      <td class="grilla-nombre sticky left-8 z-10 bg-white py-0.5 px-3 font-semibold text-slate-800 border-r border-slate-200 whitespace-nowrap select-none"><span>${esc(mayus(est.APELLIDOS_NOMBRES))}</span></td>
    `;

    // Celdas Asistencia Semanal
    if (estadoSabana.mostrarAsistencia && fechasSemana.length) {
      fechasSemana.forEach(f => {
        const estAsis = mapaAsis.get(`${est.ID_EST}__${f.fecha}`) || '';
        const clsColor = COLORES_ASISTENCIA[estAsis] || COLORES_ASISTENCIA[''];
        const futura = f.fecha > hoyAsis;
        const borrarFutura = futura && !!estAsis;
        celdas += `
          <td class="py-0.5 px-1 text-center border-r border-slate-200 ${futura ? 'bg-slate-100' : f.fecha===hoyAsis ? 'bg-emerald-50' : 'bg-sky-50/30'}">
            <button type="button" data-asis-est="${esc(est.ID_EST)}" data-asis-fecha="${f.fecha}" ${borrarFutura ? 'data-asis-borrar-futura="1"' : ''}
              ${futura && !borrarFutura ? 'disabled' : ''}
              title="${borrarFutura ? 'Eliminar asistencia futura registrada por error' : futura ? 'Fecha futura: registro bloqueado' : 'Cambiar asistencia'}"
              class="w-8 h-6 rounded border text-[11px] font-black transition ${clsColor} ${futura && !borrarFutura ? 'opacity-60' : ''}">
              ${borrarFutura ? esc(estAsis)+'×' : esc(estAsis || '·')}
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
        const maxPermitido = esModoPonderado(dim.MODO_EVALUACION) ? 100 : dim.PUNTAJE_MAX;
        const cActual = colIdx++;
        const clsNota = claseNotaMenor51Porciento(val, maxPermitido);
        celdas += `
          <td class="p-0 text-center border-r border-slate-200 min-w-[54px]">
            <input type="number" inputmode="numeric" aria-label="${esc(est.APELLIDOS_NOMBRES)} — ${esc(act.TITULO)}" min="0" max="${maxPermitido}" step="1"
              data-nota-est="${esc(est.ID_EST)}" data-nota-act="${esc(act.ID_ACT)}"
              data-row="${rowIdx}" data-col="${cActual}" data-max="${maxPermitido}"
              value="${val !== undefined ? val : ''}"
              class="celda-nota-excel w-full h-6.5 text-center ${clsNota} text-xs font-bold outline-none">
          </td>
        `;
      });
      const subDim = res.detalleDimensiones[dim.ID_DIM] ?? 0;
      const clsSub = claseSubtotalDimension(subDim, dim.PUNTAJE_MAX);
      celdas += `<td data-sub-dim="${esc(dim.ID_DIM)}" class="py-0.5 px-1.5 text-center font-black ${clsSub} border-r border-slate-200 select-none">${subDim}</td>`;
    });

    // Celdas Extracurricular Directo
    if (estadoSabana.mostrarExtra) {
      actsExtraCurso.forEach(act => {
        const val = calculo.mapaNotas.get(`${est.ID_EST}__${act.ID_ACT}`);
        const cActual = colIdx++;
        celdas += `
          <td class="p-0 text-center border-r border-amber-200 bg-amber-50/20 min-w-[54px]">
            <input type="number" inputmode="numeric" aria-label="${esc(est.APELLIDOS_NOMBRES)} — ${esc(act.TITULO)}" min="0" max="100" step="1"
              data-nota-est="${esc(est.ID_EST)}" data-nota-act="${esc(act.ID_ACT)}"
              data-row="${rowIdx}" data-col="${cActual}" data-max="100"
              value="${val !== undefined ? val : ''}"
              class="celda-nota-excel w-full h-6.5 text-center bg-transparent text-xs font-bold outline-none">
          </td>
        `;
      });
      celdas += `<td data-sub-extra="1" class="py-0.5 px-1.5 text-center font-black text-amber-800 bg-amber-50/60 border-r border-slate-200 select-none">${res.sumaExtracurricular}</td>`;
    }

    // Nota Periodo
    const colorFinal = claseNotaPeriodo(res.notaFinalPeriodo);
    celdas += `<td data-nota-final="1" class="py-0.5 px-1.5 text-center font-black text-sm ${colorFinal} border-r border-slate-200 select-none">${res.notaFinalPeriodo}</td>`;

    // Celdas Resumen Acumulado
    if (estadoSabana.mostrarResumen && resumenAnual) {
      const infoAnual = mapaAnual.get(est.ID_EST);
      resumenAnual.periodos.forEach(p => {
        const nPer = infoAnual?.notasPeriodos[p.ID_PERIODO] ?? 0;
        const clsPer = nPer === 50 ? 'bg-slate-50 text-amber-700' : (nPer < 51 ? 'bg-slate-50 text-rose-600' : 'bg-slate-50 text-slate-700');
        celdas += `<td data-res-per="${esc(p.ID_PERIODO)}" class="py-0.5 px-2 text-center font-bold ${clsPer} border-r border-slate-200 select-none">${nPer}</td>`;
      });
      const nAnual = infoAnual?.promedioAnual ?? 0;
      const colorAnual = nAnual === 50 ? 'bg-slate-100 text-amber-700' : (nAnual >= 51 ? 'bg-slate-100 text-emerald-700' : 'bg-slate-100 text-rose-600');
      celdas += `<td data-res-anual="1" class="py-0.5 px-2 text-center font-black text-sm ${colorAnual} border-r border-slate-200 select-none">${nAnual}</td>`;
    }

    // Celdas Auxiliar / Rúbricas
    if (estadoSabana.mostrarAuxiliar) {
      if (!auxGrupos.length) {
        celdas += `<td class="py-0.5 px-2 text-center text-slate-300 bg-purple-50/20 select-none">-</td>`;
      } else {
        auxGrupos.forEach(g => {
          let suma = 0;
          let count = 0;
          g.subcriterios.forEach(sub => {
            const val = mapaAuxNotas.get(`${est.ID_EST}__${sub.id}`);
            if (val !== undefined) {
              suma += val;
              count++;
            }
            const cActual = colIdx++;
            celdas += `
              <td class="p-0 text-center border-r border-purple-200 bg-purple-50/15 min-w-[54px]">
                <input type="number" inputmode="decimal" aria-label="${esc(est.APELLIDOS_NOMBRES)} — ${esc(sub.titulo || sub.id)}" min="0" max="100" step="any"
                  data-aux-est="${esc(est.ID_EST)}" data-aux-sub="${esc(sub.id)}"
                  data-row="${rowIdx}" data-col="${cActual}" data-max="100"
                  value="${val !== undefined ? val : ''}"
                  class="celda-nota-excel w-full h-6.5 text-center bg-transparent text-xs font-bold outline-none">
              </td>
            `;
          });
          const resultadoAux = count === 0
            ? ''
            : (g.TIPO_CALCULO === 'PROMEDIO' ? Math.round(suma / count) : Math.round(suma));
          celdas += `<td data-aux-res="${esc(g.ID_GRUPO)}" class="py-0.5 px-2 text-center font-black text-purple-950 bg-purple-100/80 border-r border-purple-300 select-none">${resultadoAux}</td>`;
        });
      }
    }

    return `<tr data-est-row="${esc(est.ID_EST)}" class="hover:bg-slate-50/90 border-b border-slate-200">${celdas}</tr>`;
  }).join('');

  contenedor.innerHTML = `
    <table class="grilla-pedagogica w-full text-xs border-collapse">
      <thead class="sticky top-0 z-20 shadow-xs">
        <tr>${thGrupos}</tr>
        <tr>${thSubcolumnas}</tr>
      </thead>
      <tbody>${tbodyHtml || '<tr><td colspan="14" class="p-6 text-center text-slate-400">Sin estudiantes para mostrar.</td></tr>'}</tbody>
    </table>
  `;

  if (focoDestino) {
    const siguienteInput = contenedor.querySelector(
      `input.celda-nota-excel[data-row="${focoDestino.row}"][data-col="${focoDestino.col}"]`
    );
    if (siguienteInput) {
      enfocarCeldaEnGrilla(siguienteInput, contenedor);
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

  document.getElementById('btnToggleExtraSabana')?.addEventListener('click', () => {
    estadoSabana.mostrarExtra = !estadoSabana.mostrarExtra;
    renderizarGrillaSabana();
  });

  document.getElementById('btnToggleResumenSabana').addEventListener('click', () => {
    estadoSabana.mostrarResumen = !estadoSabana.mostrarResumen;
    renderizarGrillaSabana();
  });

  document.getElementById('btnToggleAuxiliarSabana').addEventListener('click', () => {
    estadoSabana.mostrarAuxiliar = !estadoSabana.mostrarAuxiliar;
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
    exportarSabanaPDF(obtenerDBLocal(), idCol, idCur, idPer, { formato: formatoPDFVisual() });
  });

  document.getElementById('btnExportBoletinAnualPdf')?.addEventListener('click', () => {
    const idCol = document.getElementById('sabanaSelectColegio').value;
    const idCur = document.getElementById('sabanaSelectCurso').value;
    exportarBoletinAnualPDF(obtenerDBLocal(), idCol, idCur, { formato: formatoPDFVisual() });
  });

  const contenedor = document.getElementById('contenedorTablaSabana');

  contenedor.addEventListener('focusin', (e) => {
    if (e.target.classList.contains('celda-nota-excel')) {
      e.target.select();
      asegurarCeldaEnGrilla(e.target, contenedor);
    }
  });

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
      enfocarCeldaEnGrilla(destino, contenedor);
    }
  });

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

    const db = JSON.parse(JSON.stringify(obtenerDBLocal()));
    const loteOficial = [];
    const loteAux = [];
    let invalidas = 0;

    filasPegadas.forEach((linea, offsetFila) => {
      const columnasPegadas = linea.split('\t');
      columnasPegadas.forEach((valorRaw, offsetCol) => {
        const inputCelda = contenedor.querySelector(
          `input.celda-nota-excel[data-row="${filaInicio + offsetFila}"][data-col="${colInicio + offsetCol}"]`
        );
        if (!inputCelda) return;

        const maxPermitido = Number(inputCelda.dataset.max || 100);
        const validacion = validarEntradaNota(valorRaw,maxPermitido,Boolean(inputCelda.dataset.notaEst));
        if(!validacion.valido) { invalidas++; return; }
        const notaVal = validacion.valor;

        if (inputCelda.dataset.notaEst) {
          const idEst = inputCelda.dataset.notaEst;
          const idAct = inputCelda.dataset.notaAct;
          const notaRedondeada = notaVal === '' ? '' : Math.round(notaVal);
          const idx = db.calificaciones.findIndex(c => c.ID_EST === idEst && c.ID_ACT === idAct);
          if (idx >= 0) {
            if (notaRedondeada === '') db.calificaciones.splice(idx, 1);
            else db.calificaciones[idx].NOTA = notaRedondeada;
          } else if (notaRedondeada !== '') {
            db.calificaciones.push({ ID_EST: idEst, ID_ACT: idAct, NOTA: notaRedondeada });
          }
          loteOficial.push({ ID_EST: idEst, ID_ACT: idAct, NOTA: notaRedondeada });
        } else if (inputCelda.dataset.auxEst) {
          const idEst = inputCelda.dataset.auxEst;
          const idSub = inputCelda.dataset.auxSub;
          db.auxNotas = db.auxNotas || [];
          const idx = db.auxNotas.findIndex(c => c.ID_EST === idEst && c.ID_SUB === idSub);
          if (idx >= 0) {
            if (notaVal === '') db.auxNotas.splice(idx, 1);
            else db.auxNotas[idx].NOTA = notaVal;
          } else if (notaVal !== '') {
            db.auxNotas.push({ ID_EST: idEst, ID_SUB: idSub, NOTA: notaVal });
          }
          loteAux.push({ ID_EST: idEst, ID_SUB: idSub, NOTA: notaVal });
        }
      });
    });

    if(invalidas) { mostrarToastSabana('Pegado cancelado: '+invalidas+' nota(s) inválidas. No se modificaron celdas.','error'); return; }
    if (loteOficial.length > 0 || loteAux.length > 0) {
      guardarDBLocal(db);
      renderizarGrillaSabana({ row: filaInicio, col: colInicio });
      mostrarToastSabana(`Se pegaron ${loteOficial.length + loteAux.length} calificaciones`);
      if (loteOficial.length > 0) {
        await enviarConRespaldoOffline('guardarCalificacionesLote', { notas: loteOficial });
      }
      if (loteAux.length > 0) {
        await enviarConRespaldoOffline('guardarAuxNotasLote', { notas: loteAux });
      }
    }
  });

  contenedor.addEventListener('click', async (e) => {
    const db = obtenerDBLocal();
    const idCur = document.getElementById('sabanaSelectCurso').value;
    const idPer = document.getElementById('sabanaSelectPeriodo').value;

    const btnTodosP = e.target.closest('[data-asis-todos-fecha]');
    if (btnTodosP) {
      const fecha = btnTodosP.dataset.asisTodosFecha;
      if (!permiteAsistencia(fecha, 'P')) { renderizarGrillaSabana(); mostrarToastSabana('No se puede registrar asistencia en una fecha futura o inválida.','error'); return; }
      const estsCurso = db.estudiantes.filter(st => st.ID_CURSO === idCur && st.ESTADO !== 'RETIRADO');
      if (!estsCurso.length) return;

      const loteAsis = [];
      estsCurso.forEach(est => {
        const idxExist = db.asistencia.findIndex(
          a => a.ID_EST === est.ID_EST && a.ID_CURSO === idCur && a.FECHA === fecha
        );
        if (idxExist >= 0) db.asistencia[idxExist].ESTADO = 'P';
        else db.asistencia.push({ ID_EST: est.ID_EST, ID_CURSO: idCur, FECHA: fecha, ESTADO: 'P' });
        loteAsis.push({ ID_EST: est.ID_EST, ID_CURSO: idCur, FECHA: fecha, ESTADO: 'P' });
      });

      guardarDBLocal(db);
      contenedor.querySelectorAll(`button[data-asis-fecha="${fecha}"]`).forEach(btn => {
        btn.textContent = 'P';
        btn.className = `w-8 h-6 rounded border text-[11px] font-black transition ${COLORES_ASISTENCIA['P']}`;
      });
      mostrarToastSabana(`Todos marcados Presentes (${fecha})`);
      await enviarConRespaldoOffline('guardarAsistenciaLote', { registros: loteAsis });
      return;
    }

    const btnNueva = e.target.closest('[data-nueva-act]');
    if (btnNueva) {
      const idDim = btnNueva.dataset.nuevaAct;
      const dimObj = db.dimensiones.find(d => d.ID_DIM === idDim);
      const titulo = await abrirModalTexto({
        titulo: idDim === 'EXTRA_CURSO' ? 'Nueva Actividad Extra' : `Nuevo Criterio — ${dimObj ? mayus(dimObj.NOMBRE) : ''}`,
        subtitulo: 'Se añadirá como columna en el periodo actual',
        label: 'Descripción del criterio o actividad evaluativa',
        placeholder: idDim === 'EXTRA_CURSO' ? 'Ej. BANDA DE MÚSICA' : 'Ej. RESOLUCIÓN DE ECUACIONES LINEALES'
      });
      if (!titulo) return;

      const nueva = {
        ID_ACT: generarId('ACT'),
        ID_CURSO: idCur,
        ID_PERIODO: idPer,
        ID_DIM: idDim,
        TITULO: titulo.toUpperCase(),
        FECHA: hoyLocal()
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

      const nuevoTitulo = await abrirModalTexto({
        titulo: 'Editar Criterio de Evaluación',
        label: 'Descripción del criterio',
        valorInicial: mayus(act.TITULO),
        textoBoton: 'Actualizar'
      });
      if (!nuevoTitulo || nuevoTitulo === act.TITULO) return;

      act.TITULO = nuevoTitulo.toUpperCase();
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('guardarActividad', { payload: act });
      return;
    }

    const btnDel = e.target.closest('[data-del-act]');
    if (btnDel) {
      const idAct = btnDel.dataset.delAct;
      const act = db.actividades.find(a => a.ID_ACT === idAct);
      const ok = await abrirModalConfirmar({
        titulo: '¿Eliminar criterio evaluativo?',
        mensaje: `Se eliminará "${act ? mayus(act.TITULO) : 'esta actividad'}" junto con todas las notas registradas en su columna.`
      });
      if (!ok) return;

      db.actividades = db.actividades.filter(a => a.ID_ACT !== idAct);
      db.calificaciones = db.calificaciones.filter(c => c.ID_ACT !== idAct);
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('eliminarActividad', { id: idAct });
      return;
    }

    if (e.target.closest('[data-nuevo-aux-grupo]')) {
      const datos = await abrirModalNuevaRubricaAux();
      if (!datos) return;

      const subs = [{ id: generarId('SUB'), titulo: datos.primerSub.toUpperCase() }];
      const nuevoGrupo = {
        ID_GRUPO: generarId('AUXG'),
        ID_CURSO: idCur,
        ID_PERIODO: idPer,
        TITULO: datos.titulo.toUpperCase(),
        TIPO_CALCULO: datos.tipoCalculo,
        SUBCRITERIOS_JSON: JSON.stringify(subs)
      };

      db.auxGrupos = db.auxGrupos || [];
      db.auxGrupos.push(nuevoGrupo);
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('guardarAuxGrupo', { payload: nuevoGrupo });
      return;
    }

    const btnToggleCalc = e.target.closest('[data-toggle-calc-aux]');
    if (btnToggleCalc) {
      const grupo = (db.auxGrupos || []).find(g => g.ID_GRUPO === btnToggleCalc.dataset.toggleCalcAux);
      if (!grupo) return;
      grupo.TIPO_CALCULO = grupo.TIPO_CALCULO === 'PROMEDIO' ? 'SUMA' : 'PROMEDIO';
      guardarDBLocal(db);
      renderizarGrillaSabana();
      mostrarToastSabana(`Fórmula cambiada a ${grupo.TIPO_CALCULO}`);
      await enviarConRespaldoOffline('guardarAuxGrupo', { payload: grupo });
      return;
    }

    const btnNuevoSub = e.target.closest('[data-nuevo-sub]');
    if (btnNuevoSub) {
      const grupo = (db.auxGrupos || []).find(g => g.ID_GRUPO === btnNuevoSub.dataset.nuevoSub);
      if (!grupo) return;

      const tituloSub = await abrirModalTexto({
        titulo: `Nuevo Subcriterio — ${mayus(grupo.TITULO)}`,
        label: 'Nombre del subcriterio de evaluación',
        placeholder: 'Ej. ORGANIZACIÓN DE LA INFORMACIÓN, ORTOGRAFÍA...',
        colorBoton: 'bg-purple-700 hover:bg-purple-800'
      });
      if (!tituloSub) return;

      const subs = JSON.parse(grupo.SUBCRITERIOS_JSON || '[]');
      subs.push({ id: generarId('SUB'), titulo: tituloSub.toUpperCase() });
      grupo.SUBCRITERIOS_JSON = JSON.stringify(subs);
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('guardarAuxGrupo', { payload: grupo });
      return;
    }

    const btnEditSub = e.target.closest('[data-edit-sub]');
    if (btnEditSub) {
      const [idGrupo, idSub] = btnEditSub.dataset.editSub.split('__');
      const grupo = (db.auxGrupos || []).find(g => g.ID_GRUPO === idGrupo);
      if (!grupo) return;
      const subs = JSON.parse(grupo.SUBCRITERIOS_JSON || '[]');
      const sub = subs.find(s => s.id === idSub);
      if (!sub) return;

      const nuevo = await abrirModalTexto({
        titulo: 'Editar Subcriterio',
        label: 'Nombre del subcriterio',
        valorInicial: mayus(sub.titulo),
        textoBoton: 'Actualizar',
        colorBoton: 'bg-purple-700 hover:bg-purple-800'
      });
      if (!nuevo || nuevo === sub.titulo) return;

      sub.titulo = nuevo.toUpperCase();
      grupo.SUBCRITERIOS_JSON = JSON.stringify(subs);
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('guardarAuxGrupo', { payload: grupo });
      return;
    }

    const btnDelSub = e.target.closest('[data-del-sub]');
    if (btnDelSub) {
      const [idGrupo, idSub] = btnDelSub.dataset.delSub.split('__');
      const grupo = (db.auxGrupos || []).find(g => g.ID_GRUPO === idGrupo);
      if (!grupo) return;

      const ok = await abrirModalConfirmar({
        titulo: '¿Eliminar subcriterio?',
        mensaje: 'Se quitará esta columna auxiliar y sus notas ingresadas.'
      });
      if (!ok) return;

      const subs = JSON.parse(grupo.SUBCRITERIOS_JSON || '[]').filter(s => s.id !== idSub);
      grupo.SUBCRITERIOS_JSON = JSON.stringify(subs);
      db.auxNotas = (db.auxNotas || []).filter(n => n.ID_SUB !== idSub);
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('guardarAuxGrupo', { payload: grupo });
      return;
    }

    const btnDelGrupo = e.target.closest('[data-del-aux-grupo]');
    if (btnDelGrupo) {
      const idGrupo = btnDelGrupo.dataset.delAuxGrupo;
      const grupo = (db.auxGrupos || []).find(g => g.ID_GRUPO === idGrupo);
      const ok = await abrirModalConfirmar({
        titulo: '¿Eliminar toda la rúbrica auxiliar?',
        mensaje: `Se eliminará "${grupo ? mayus(grupo.TITULO) : 'esta rúbrica'}" con todos sus subcriterios.`
      });
      if (!ok) return;

      const subIds = grupo ? JSON.parse(grupo.SUBCRITERIOS_JSON || '[]').map(s => s.id) : [];
      db.auxGrupos = (db.auxGrupos || []).filter(g => g.ID_GRUPO !== idGrupo);
      db.auxNotas = (db.auxNotas || []).filter(n => !subIds.includes(n.ID_SUB));
      guardarDBLocal(db);
      renderizarGrillaSabana();
      await enviarConRespaldoOffline('eliminarAuxGrupo', { id: idGrupo, subIds });
      return;
    }

    const btnTransferir = e.target.closest('[data-transferir-aux]');
    if (btnTransferir) {
      const grupo = (db.auxGrupos || []).find(g => g.ID_GRUPO === btnTransferir.dataset.transferirAux);
      if (!grupo) return;

      const actsCursoPer = db.actividades.filter(a => a.ID_CURSO === idCur && a.ID_PERIODO === idPer);
      if (!actsCursoPer.length) {
        mostrarToastSabana('Primero crea una actividad (+) en la dimensión destino.', 'error');
        return;
      }

      const actDestino = await abrirModalTransferirAux(grupo, actsCursoPer, db.dimensiones);
      if (!actDestino) return;

      const dimDestino = db.dimensiones.find(d => d.ID_DIM === actDestino.ID_DIM);
      const maxDestino = dimDestino
        ? (esModoPonderado(dimDestino.MODO_EVALUACION) ? 100 : Number(dimDestino.PUNTAJE_MAX))
        : 100;

      const subs = JSON.parse(grupo.SUBCRITERIOS_JSON || '[]');
      const estsCurso = db.estudiantes.filter(st => st.ID_CURSO === idCur && st.ESTADO !== 'RETIRADO');
      const loteTransferido = [];

      estsCurso.forEach(est => {
        let suma = 0;
        let count = 0;
        subs.forEach(sub => {
          const reg = (db.auxNotas || []).find(n => n.ID_EST === est.ID_EST && n.ID_SUB === sub.id);
          if (reg && reg.NOTA !== '' && !isNaN(Number(reg.NOTA))) {
            suma += Number(reg.NOTA);
            count++;
          }
        });

        if (count > 0) {
          const bruto = grupo.TIPO_CALCULO === 'PROMEDIO' ? Math.round(suma / count) : Math.round(suma);
          const notaFinal = Math.max(0, Math.min(maxDestino, bruto));
          const idxNota = db.calificaciones.findIndex(c => c.ID_EST === est.ID_EST && c.ID_ACT === actDestino.ID_ACT);
          if (idxNota >= 0) db.calificaciones[idxNota].NOTA = notaFinal;
          else db.calificaciones.push({ ID_EST: est.ID_EST, ID_ACT: actDestino.ID_ACT, NOTA: notaFinal });
          loteTransferido.push({ ID_EST: est.ID_EST, ID_ACT: actDestino.ID_ACT, NOTA: notaFinal });
        }
      });

      if (!loteTransferido.length) {
        mostrarToastSabana('No hay notas ingresadas en esta rúbrica para transferir.', 'error');
        return;
      }

      guardarDBLocal(db);
      renderizarGrillaSabana();
      mostrarToastSabana(`${loteTransferido.length} notas transferidas a "${mayus(actDestino.TITULO)}"`);
      await enviarConRespaldoOffline('guardarCalificacionesLote', { notas: loteTransferido });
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
      const borrarFutura = btnAsis.dataset.asisBorrarFutura === '1';
      if (fecha > hoyAsistenciaBolivia() && !borrarFutura) { renderizarGrillaSabana(); return; }
      const siguiente = borrarFutura ? (actual ? '' : null) : siguienteAsistencia(fecha, actual);
      if (siguiente === null || !permiteAsistencia(fecha, siguiente)) return;
      // En una fecha futura el botón marcado con × sólo permite eliminar.
      if (borrarFutura && siguiente === '') {
        if (idxExist >= 0) db.asistencia.splice(idxExist, 1);
      } else if (idxExist >= 0) {
        db.asistencia[idxExist].ESTADO = siguiente;
      } else {
        db.asistencia.push({ ID_EST: idEst, ID_CURSO: idCur, FECHA: fecha, ESTADO: siguiente });
      }
      guardarDBLocal(db);
      btnAsis.textContent = siguiente || '·';
      btnAsis.className = `w-8 h-6 rounded border text-[11px] font-black transition ${COLORES_ASISTENCIA[siguiente] || COLORES_ASISTENCIA['']}`;
      if (borrarFutura) delete btnAsis.dataset.asisBorrarFutura;
      if (fecha > hoyAsistenciaBolivia()) { btnAsis.disabled = true; btnAsis.title = 'Fecha futura: registro bloqueado'; btnAsis.classList.add('opacity-60'); }
      await enviarConRespaldoOffline('guardarAsistenciaLote', {
        registros: [{ ID_EST: idEst, ID_CURSO: idCur, FECHA: fecha, ESTADO: siguiente }]
      });
    }
  });

  contenedor.addEventListener('change', async (e) => {
    if (e.target.dataset.notaEst) {
      const idEst = e.target.dataset.notaEst;
      const idAct = e.target.dataset.notaAct;
      const maxPermitido = Number(e.target.dataset.max || 100);
      const rawVal = e.target.value.trim();
      const v=validarEntradaNota(rawVal,maxPermitido,true);
      if(e.target.validity?.badInput || !v.valido) {
        const anterior=obtenerDBLocal().calificaciones.find(c=>String(c.ID_EST)===idEst&&String(c.ID_ACT)===idAct);
        e.target.value=anterior?.NOTA??'';
        mostrarToastSabana('Nota inválida: ingrese un número entre 0 y '+maxPermitido+'.','error'); return;
      }
      const notaVal=v.valor;
      e.target.value = notaVal;

      const clsNota = claseNotaMenor51Porciento(notaVal, maxPermitido);
      e.target.className = `celda-nota-excel w-full h-6.5 text-center ${clsNota} text-xs font-bold outline-none`;

      const db = obtenerDBLocal();
      const idx = db.calificaciones.findIndex(c => c.ID_EST === idEst && c.ID_ACT === idAct);
      if (idx >= 0) {
        if (notaVal === '') db.calificaciones.splice(idx, 1);
        else db.calificaciones[idx].NOTA = notaVal;
      } else if (notaVal !== '') {
        db.calificaciones.push({ ID_EST: idEst, ID_ACT: idAct, NOTA: notaVal });
      }

      guardarDBLocal(db);
      actualizarTotalesFilaEnDOM(idEst);
      await enviarConRespaldoOffline('guardarCalificacionesLote', {
        notas: [{ ID_EST: idEst, ID_ACT: idAct, NOTA: notaVal }]
      });
    } else if (e.target.dataset.auxEst) {
      const idEst = e.target.dataset.auxEst;
      const idSub = e.target.dataset.auxSub;
      const rawVal = e.target.value.trim();
      const v=validarEntradaNota(rawVal,100,false);
      if(e.target.validity?.badInput || !v.valido) {
        const anterior=(obtenerDBLocal().auxNotas||[]).find(c=>String(c.ID_EST)===idEst&&String(c.ID_SUB)===idSub);
        e.target.value=anterior?.NOTA??'';
        mostrarToastSabana('Nota auxiliar inválida: ingrese un número entre 0 y 100.','error'); return;
      }
      const notaVal=v.valor;
      e.target.value = notaVal;

      const db = obtenerDBLocal();
      db.auxNotas = db.auxNotas || [];
      const idx = db.auxNotas.findIndex(c => c.ID_EST === idEst && c.ID_SUB === idSub);
      if (idx >= 0) {
        if (notaVal === '') db.auxNotas.splice(idx, 1);
        else db.auxNotas[idx].NOTA = notaVal;
      } else if (notaVal !== '') {
        db.auxNotas.push({ ID_EST: idEst, ID_SUB: idSub, NOTA: notaVal });
      }

      guardarDBLocal(db);
      actualizarTotalesFilaEnDOM(idEst);
      await enviarConRespaldoOffline('guardarAuxNotasLote', {
        notas: [{ ID_EST: idEst, ID_SUB: idSub, NOTA: notaVal }]
      });
    }
  });
}
