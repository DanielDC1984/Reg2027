import { generarId } from './config.js';
import { obtenerDBLocal, guardarDBLocal } from './storage.js';
import { enviarConRespaldoOffline } from './api.js';
import { hoyLocal, esc } from './utils.js';

export function inicializarModuloComportamiento() {
  document.getElementById('compFecha').value = hoyLocal();
  asignarEventosComportamiento();
  refrescarFiltrosComportamiento();
}

export function refrescarFiltrosComportamiento() {
  const db = obtenerDBLocal();
  const selCol = document.getElementById('compSelectColegio');
  const colActual = selCol.value;

  selCol.innerHTML = db.colegios.length
    ? db.colegios.map(c => `<option value="${esc(c.ID_COLEGIO)}">${esc(c.NOMBRE)} (${esc(c.GESTION)})</option>`).join('')
    : '<option value="">-- Sin colegios --</option>';

  if (colActual && db.colegios.some(c => c.ID_COLEGIO === colActual)) {
    selCol.value = colActual;
  }
  actualizarCursosComportamiento();
}

function actualizarCursosComportamiento() {
  const db = obtenerDBLocal();
  const idCol = document.getElementById('compSelectColegio').value;
  const selCur = document.getElementById('compSelectCurso');
  const curActual = selCur.value;

  const cursos = db.cursos.filter(c => c.ID_COLEGIO === idCol);
  selCur.innerHTML = cursos.length
    ? cursos.map(c => `<option value="${esc(c.ID_CURSO)}">${esc(c.CURSO)} — ${esc(c.AREA)}</option>`).join('')
    : '<option value="">-- Sin cursos --</option>';

  if (curActual && cursos.some(c => c.ID_CURSO === curActual)) {
    selCur.value = curActual;
  }
  actualizarEstudiantesYListaComportamiento();
}

function actualizarEstudiantesYListaComportamiento() {
  const db = obtenerDBLocal();
  const idCur = document.getElementById('compSelectCurso').value;
  const selEst = document.getElementById('compSelectEstudiante');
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

  renderizarHistorialComportamiento(db, idCur);
}

function renderizarHistorialComportamiento(db, idCur) {
  const contenedor = document.getElementById('listaHistorialComportamiento');
  const filtroTipo = document.getElementById('compFiltroTipo').value;

  let registros = db.comportamiento.filter(c => c.ID_CURSO === idCur);
  if (filtroTipo !== 'TODOS') {
    registros = registros.filter(c => c.TIPO === filtroTipo);
  }
  registros.sort((a, b) => String(b.FECHA).localeCompare(String(a.FECHA)));

  if (!registros.length) {
    contenedor.innerHTML = '<p class="p-6 text-center text-xs text-slate-400 italic">No hay reportes registrados en este curso.</p>';
    return;
  }

  const badgePorTipo = {
    'Mérito / Positivo': 'bg-emerald-100 text-emerald-800 border-emerald-200',
    'Llamada de atención': 'bg-amber-100 text-amber-800 border-amber-200',
    'Incumplimiento': 'bg-orange-100 text-orange-800 border-orange-200',
    'Citación a padres': 'bg-rose-100 text-rose-800 border-rose-200'
  };

  contenedor.innerHTML = registros.map(reg => {
    const est = db.estudiantes.find(e => e.ID_EST === reg.ID_EST);
    const clsBadge = badgePorTipo[reg.TIPO] || 'bg-slate-100 text-slate-800 border-slate-200';
    return `
      <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-start justify-between gap-2 text-xs">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-mono text-[11px] text-slate-500">${esc(reg.FECHA)}</span>
            <strong class="text-slate-900">${esc(est ? est.APELLIDOS_NOMBRES : 'Estudiante')}</strong>
            <span class="border px-2 py-0.5 rounded-full text-[10px] font-bold ${clsBadge}">${esc(reg.TIPO)}</span>
          </div>
          <p class="text-slate-700">${esc(reg.DETALLE)}</p>
        </div>
        <div class="flex gap-1 shrink-0">
          <button data-edit-comp="${esc(reg.ID_COMP)}" class="text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded font-bold">Editar</button>
          <button data-del-comp="${esc(reg.ID_COMP)}" class="text-rose-600 hover:bg-rose-50 px-2 py-1 rounded font-bold">✕</button>
        </div>
      </div>
    `;
  }).join('');
}

function asignarEventosComportamiento() {
  document.getElementById('compSelectColegio').addEventListener('change', actualizarCursosComportamiento);
  document.getElementById('compSelectCurso').addEventListener('change', actualizarEstudiantesYListaComportamiento);
  document.getElementById('compFiltroTipo').addEventListener('change', () => {
    renderizarHistorialComportamiento(obtenerDBLocal(), document.getElementById('compSelectCurso').value);
  });

  document.getElementById('formComportamiento').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idCur = document.getElementById('compSelectCurso').value;
    const idEst = document.getElementById('compSelectEstudiante').value;
    if (!idCur || !idEst) return alert('Seleccione curso y estudiante.');

    const idEdit = document.getElementById('hdnIdComp').value;
    const registro = {
      ID_COMP: idEdit || generarId('COMP'),
      ID_EST: idEst,
      ID_CURSO: idCur,
      FECHA: document.getElementById('compFecha').value,
      TIPO: document.getElementById('compTipo').value,
      DETALLE: document.getElementById('compDetalle').value.trim()
    };

    const db = obtenerDBLocal();
    const idx = db.comportamiento.findIndex(c => c.ID_COMP === registro.ID_COMP);
    if (idx >= 0) db.comportamiento[idx] = registro;
    else db.comportamiento.push(registro);

    guardarDBLocal(db);
    document.getElementById('hdnIdComp').value = '';
    document.getElementById('compDetalle').value = '';
    renderizarHistorialComportamiento(db, idCur);
    await enviarConRespaldoOffline('guardarComportamiento', { payload: registro });
  });

  document.getElementById('listaHistorialComportamiento').addEventListener('click', async (e) => {
    const db = obtenerDBLocal();
    const idCur = document.getElementById('compSelectCurso').value;

    if (e.target.dataset.editComp) {
      const reg = db.comportamiento.find(x => x.ID_COMP === e.target.dataset.editComp);
      if (reg) {
        document.getElementById('hdnIdComp').value = reg.ID_COMP;
        document.getElementById('compSelectEstudiante').value = reg.ID_EST;
        document.getElementById('compFecha').value = reg.FECHA;
        document.getElementById('compTipo').value = reg.TIPO;
        document.getElementById('compDetalle').value = reg.DETALLE;
      }
    }

    if (e.target.dataset.delComp) {
      if (!confirm('¿Eliminar este reporte de comportamiento?')) return;
      const id = e.target.dataset.delComp;
      db.comportamiento = db.comportamiento.filter(x => x.ID_COMP !== id);
      guardarDBLocal(db);
      renderizarHistorialComportamiento(db, idCur);
      await enviarConRespaldoOffline('eliminarComportamiento', { id });
    }
  });
}
