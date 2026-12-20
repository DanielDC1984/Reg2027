// Pantalla de Inicio: resumen del día (estudiantes en riesgo, asistencia pendiente, cambios sin sincronizar).
// Los cálculos son funciones puras (se prueban sin pantalla); abajo está el dibujo.
import { calcularRendimientoPeriodo } from './calculos.js';
import { obtenerDBLocal, obtenerColaOffline, obtenerConflictos } from './storage.js';
import { esc, hoyLocal } from './utils.js';

export const UMBRAL_APROBACION = 51;     // nota mínima de aprobación
export const UMBRAL_ASISTENCIA = 80;     // % de asistencia por debajo del cual se avisa
export const MIN_DIAS_ASISTENCIA = 3;    // no se juzga la asistencia con menos registros que estos

const INDICE_DIA = ['DOM', 'LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB'];

/** ¿El curso tiene clase en esa fecha (yyyy-mm-dd) según sus días de clase? */
export function claseHoy(diasClase, fechaIso) {
  const [y, m, d] = String(fechaIso).split('-').map(Number);
  const codigo = INDICE_DIA[new Date(y, m - 1, d).getDay()];
  const dias = String(diasClase || 'LUN,MIE,VIE').split(',').map(x => x.trim());
  return dias.includes(codigo);
}

/** Periodo que corre hoy; si no hay, el último ya iniciado; si tampoco, el primero. */
export function periodoVigente(periodos, fechaIso) {
  if (!periodos || !periodos.length) return null;
  const ordenados = [...periodos].sort((a, b) => String(a.FECHA_INICIO).localeCompare(String(b.FECHA_INICIO)));
  const enCurso = ordenados.find(p => p.FECHA_INICIO && p.FECHA_FIN && fechaIso >= p.FECHA_INICIO && fechaIso <= p.FECHA_FIN);
  if (enCurso) return enCurso;
  const pasados = ordenados.filter(p => p.FECHA_INICIO && p.FECHA_INICIO <= fechaIso);
  return pasados.length ? pasados[pasados.length - 1] : ordenados[0];
}

function asistenciaDeEstudiante(db, idEst, idCurso, periodo) {
  const regs = db.asistencia.filter(a => a.ID_EST === idEst && a.ID_CURSO === idCurso && a.ESTADO &&
    (!periodo.FECHA_INICIO || a.FECHA >= periodo.FECHA_INICIO) && (!periodo.FECHA_FIN || a.FECHA <= periodo.FECHA_FIN));
  if (!regs.length) return { total: 0, pct: null };
  const asistio = regs.filter(a => a.ESTADO === 'P' || a.ESTADO === 'R' || a.ESTADO === 'L').length;
  return { total: regs.length, pct: Math.round((asistio / regs.length) * 100) };
}

export function calcularResumenInicio(db, fechaIso = hoyLocal()) {
  const cursos = [];

  db.cursos.forEach(curso => {
    const colegio = db.colegios.find(c => c.ID_COLEGIO === curso.ID_COLEGIO);
    if (!colegio) return;
    const periodo = periodoVigente(db.periodos.filter(p => p.ID_COLEGIO === curso.ID_COLEGIO), fechaIso);
    const activos = db.estudiantes.filter(e => e.ID_CURSO === curso.ID_CURSO && e.ESTADO !== 'RETIRADO');

    let promedio = null;
    let conNotas = false;
    const enRiesgo = [];

    if (periodo) {
      const calc = calcularRendimientoPeriodo(db, curso.ID_COLEGIO, curso.ID_CURSO, periodo.ID_PERIODO);
      conNotas = calc.periodoConDatos;
      if (conNotas && calc.resultadosEstudiantes.length) {
        promedio = Math.round(calc.resultadosEstudiantes.reduce((a, r) => a + r.notaFinalPeriodo, 0) / calc.resultadosEstudiantes.length);
      }
      calc.resultadosEstudiantes.forEach(r => {
        const asis = asistenciaDeEstudiante(db, r.estudiante.ID_EST, curso.ID_CURSO, periodo);
        const motivos = [];
        if (conNotas && r.notaFinalPeriodo < UMBRAL_APROBACION) motivos.push('nota');
        if (asis.total >= MIN_DIAS_ASISTENCIA && asis.pct < UMBRAL_ASISTENCIA) motivos.push('asistencia');
        if (motivos.length) {
          enRiesgo.push({ idEst: r.estudiante.ID_EST, nombre: r.estudiante.APELLIDOS_NOMBRES, nota: conNotas ? r.notaFinalPeriodo : null, asistenciaPct: asis.pct, motivos });
        }
      });
      enRiesgo.sort((a, b) => (a.nota ?? 101) - (b.nota ?? 101));
    }

    const hayClase = claseHoy(curso.DIAS_CLASE, fechaIso) && periodo &&
      (!periodo.FECHA_INICIO || fechaIso >= periodo.FECHA_INICIO) && (!periodo.FECHA_FIN || fechaIso <= periodo.FECHA_FIN);
    const registrados = new Set(db.asistencia.filter(a => a.ID_CURSO === curso.ID_CURSO && a.FECHA === fechaIso && a.ESTADO).map(a => a.ID_EST));
    const marcados = activos.filter(e => registrados.has(e.ID_EST)).length;

    cursos.push({
      idColegio: curso.ID_COLEGIO,
      idCurso: curso.ID_CURSO,
      colegio: colegio.NOMBRE,
      curso: curso.CURSO,
      area: curso.AREA,
      periodo: periodo ? periodo.NOMBRE : null,
      nEstudiantes: activos.length,
      promedio,
      conNotas,
      enRiesgo,
      asistenciaHoy: {
        corresponde: Boolean(hayClase) && activos.length > 0,
        marcados,
        total: activos.length,
        estado: !hayClase || !activos.length ? 'sin_clase' : (marcados === 0 ? 'sin_tomar' : (marcados < activos.length ? 'incompleta' : 'completa'))
      }
    });
  });

  const colegios = db.colegios
    .map(col => {
      const propios = cursos.filter(c => c.idColegio === col.ID_COLEGIO);
      return {
        idColegio: col.ID_COLEGIO,
        nombre: col.NOMBRE,
        gestion: col.GESTION,
        regimen: col.TIPO_PERIODO,
        cursos: propios,
        nEstudiantes: propios.reduce((a, c) => a + c.nEstudiantes, 0),
        enRiesgo: propios.reduce((a, c) => a + c.enRiesgo.length, 0),
        asistenciaPendiente: propios.filter(c => c.asistenciaHoy.estado === 'sin_tomar' || c.asistenciaHoy.estado === 'incompleta').length
      };
    })
    .filter(c => c.cursos.length);

  return {
    fecha: fechaIso,
    cursos,
    colegios,
    totales: {
      estudiantes: cursos.reduce((a, c) => a + c.nEstudiantes, 0),
      enRiesgo: cursos.reduce((a, c) => a + c.enRiesgo.length, 0),
      asistenciaPendiente: cursos.filter(c => c.asistenciaHoy.estado === 'sin_tomar' || c.asistenciaHoy.estado === 'incompleta').length
    }
  };
}

// ---------------------------------------------------------------------------
// Dibujo
// ---------------------------------------------------------------------------
const MAX_RIESGO_VISIBLE = 5;

function tarjetaResumen(valor, etiqueta, tono, accion = '') {
  const colores = {
    ok: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    aviso: 'bg-amber-50 border-amber-300 text-amber-900',
    mal: 'bg-rose-50 border-rose-200 text-rose-800',
    neutro: 'bg-white border-slate-200 text-slate-800'
  }[tono];
  const contenido = `<span class="block text-2xl font-extrabold leading-none">${esc(valor)}</span><span class="block text-xs font-bold mt-1">${esc(etiqueta)}</span>`;
  return accion
    ? `<button type="button" data-accion="${esc(accion)}" class="text-left border rounded-2xl p-3 ${colores} active:scale-95 transition">${contenido}</button>`
    : `<div class="border rounded-2xl p-3 ${colores}">${contenido}</div>`;
}

const ETIQUETA_ASISTENCIA = {
  sin_tomar: ['Asistencia de hoy sin tomar', 'bg-rose-100 text-rose-800 border-rose-300'],
  incompleta: ['Asistencia incompleta', 'bg-amber-100 text-amber-900 border-amber-300'],
  completa: ['Asistencia de hoy completa ✓', 'bg-emerald-100 text-emerald-800 border-emerald-300'],
  sin_clase: ['Hoy no hay clase', 'bg-slate-100 text-slate-600 border-slate-200']
};

function tarjetaCurso(c) {
  const [txtAsis, claseAsis] = ETIQUETA_ASISTENCIA[c.asistenciaHoy.estado];
  const visibles = c.enRiesgo.slice(0, MAX_RIESGO_VISIBLE);
  const resto = c.enRiesgo.length - visibles.length;
  return `
    <div class="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5 shadow-sm">
      <div>
        <p class="text-xs font-extrabold text-slate-900">${esc(c.curso)} — ${esc(c.area)}</p>
        <p class="text-[11px] text-slate-500">${c.periodo ? esc(c.periodo) : 'Sin periodos'}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <span class="font-bold text-slate-700">${esc(c.nEstudiantes)} estudiantes</span>
        <span class="text-slate-300">•</span>
        <span class="font-bold text-slate-700">${c.promedio === null ? 'Sin notas aún' : 'Promedio ' + esc(c.promedio)}</span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-[11px] font-bold border rounded-full px-2.5 py-1 ${claseAsis}">${esc(txtAsis)}${c.asistenciaHoy.estado === 'incompleta' ? ` (${esc(c.asistenciaHoy.marcados)}/${esc(c.asistenciaHoy.total)})` : ''}</span>
        ${c.asistenciaHoy.estado === 'sin_tomar' || c.asistenciaHoy.estado === 'incompleta'
          ? `<button type="button" data-asistencia-col="${esc(c.idColegio)}" data-asistencia-cur="${esc(c.idCurso)}" class="bg-indigo-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg">Tomar asistencia</button>` : ''}
      </div>
      ${c.enRiesgo.length ? `
      <div class="border-t border-slate-100 pt-2 space-y-1">
        <p class="text-[11px] font-extrabold uppercase tracking-wide text-rose-700">En riesgo (${esc(c.enRiesgo.length)})</p>
        ${visibles.map(r => `
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="font-semibold text-slate-800 truncate">${esc(r.nombre)}</span>
            <span class="shrink-0 text-[11px] font-bold">
              ${r.motivos.includes('nota') ? `<span class="text-rose-700">Nota ${esc(r.nota)}</span>` : ''}
              ${r.motivos.includes('asistencia') ? `<span class="text-amber-700 ml-1.5">Asist. ${esc(r.asistenciaPct)}%</span>` : ''}
            </span>
          </div>`).join('')}
        ${resto > 0 ? `<p class="text-[11px] text-slate-500">y ${esc(resto)} más…</p>` : ''}
      </div>` : (c.conNotas ? '<p class="text-[11px] font-bold text-emerald-700 border-t border-slate-100 pt-2">Nadie en riesgo en este periodo ✓</p>' : '')}
    </div>`;
}

const CLAVE_FILTRO = 'inicio_filtro_colegio';
const filtroActual = () => { try { return sessionStorage.getItem(CLAVE_FILTRO) || 'todos'; } catch { return 'todos'; } };

export function renderizarInicio() {
  const cont = document.getElementById('contenidoInicio');
  if (!cont) return;
  const db = obtenerDBLocal();
  const resumen = calcularResumenInicio(db);
  const pendientes = obtenerColaOffline().length;
  const conflictos = obtenerConflictos().length;
  const t = resumen.totales;

  if (!resumen.cursos.length) {
    cont.innerHTML = `
      <div class="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
        <p class="text-sm font-bold text-slate-800">Todavía no hay cursos registrados</p>
        <p class="text-xs text-slate-600">Cree su unidad educativa, periodos, dimensiones y cursos en Ajustes para empezar.</p>
        <button type="button" data-ir="vistaAdmin" class="bg-indigo-600 text-white text-xs font-bold px-4 py-2 rounded-xl">Ir a Ajustes</button>
      </div>`;
    return;
  }

  const tarjetas = [
    tarjetaResumen(t.estudiantes, 'Estudiantes', 'neutro'),
    tarjetaResumen(t.enRiesgo, 'En riesgo', t.enRiesgo ? 'mal' : 'ok'),
    tarjetaResumen(t.asistenciaPendiente, 'Cursos sin asistencia hoy', t.asistenciaPendiente ? 'aviso' : 'ok'),
    tarjetaResumen(pendientes, 'Cambios sin sincronizar', pendientes ? 'aviso' : 'ok', pendientes ? 'sincronizar' : '')
  ];
  if (conflictos) tarjetas.push(tarjetaResumen(conflictos, 'Choques por resolver', 'mal', 'conflictos'));

  // Filtro por unidad educativa (solo si hay más de una)
  let filtro = filtroActual();
  if (filtro !== 'todos' && !resumen.colegios.some(c => c.idColegio === filtro)) filtro = 'todos';
  const chips = resumen.colegios.length > 1 ? `
    <div class="flex flex-wrap gap-2" role="group" aria-label="Filtrar por unidad educativa">
      ${[['todos', `Todos (${resumen.colegios.length})`], ...resumen.colegios.map(c => [c.idColegio, c.nombre])].map(([id, nombre]) => `
        <button type="button" data-filtro-colegio="${esc(id)}"
          class="text-xs font-bold px-3 py-1.5 rounded-full border ${id === filtro ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300'}">${esc(nombre)}</button>`).join('')}
    </div>` : '';

  const mostrados = resumen.colegios.filter(c => filtro === 'todos' || c.idColegio === filtro);
  const fechaLarga = new Date().toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });

  cont.innerHTML = `
    <p class="text-xs font-bold text-slate-500 capitalize">${esc(fechaLarga)}</p>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">${tarjetas.join('')}</div>
    ${chips}
    ${mostrados.map(col => `
      <section class="space-y-2">
        <div class="flex flex-wrap items-end justify-between gap-x-3 gap-y-0.5 border-b border-slate-200 pb-1.5">
          <h2 class="text-sm font-extrabold text-indigo-950">${esc(col.nombre)}</h2>
          <p class="text-[11px] font-bold text-slate-500">${esc(col.regimen || '')}${col.gestion ? ' ' + esc(col.gestion) : ''} • ${esc(col.cursos.length)} cursos • ${esc(col.nEstudiantes)} estudiantes • <span class="${col.enRiesgo ? 'text-rose-700' : 'text-emerald-700'}">${esc(col.enRiesgo)} en riesgo</span></p>
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">${col.cursos.map(tarjetaCurso).join('')}</div>
      </section>`).join('')}
    <p class="text-[11px] text-slate-500">En riesgo: nota menor a ${UMBRAL_APROBACION} o asistencia menor a ${UMBRAL_ASISTENCIA}% (con al menos ${MIN_DIAS_ASISTENCIA} registros) en el periodo vigente de cada unidad educativa. Usa las mismas notas que la Sábana.</p>`;
}

let accionesConfiguradas = false;
export function configurarInicio({ abrirConflictos } = {}) {
  const cont = document.getElementById('contenidoInicio');
  if (!cont || accionesConfiguradas) return;
  accionesConfiguradas = true;

  cont.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.filtroColegio) {
      try { sessionStorage.setItem(CLAVE_FILTRO, btn.dataset.filtroColegio); } catch { /* sin almacenamiento */ }
      renderizarInicio();
    } else if (btn.dataset.ir) {
      document.querySelector(`#sidebarMenu [data-tab="${btn.dataset.ir}"]`)?.click();
    } else if (btn.dataset.accion === 'sincronizar') {
      document.getElementById('btnSincronizarManual')?.click();
    } else if (btn.dataset.accion === 'conflictos' && abrirConflictos) {
      abrirConflictos();
    } else if (btn.dataset.asistenciaCol) {
      document.querySelector('#sidebarMenu [data-tab="vistaAsistencia"]')?.click();
      const col = document.getElementById('asisSelectColegio');
      const cur = document.getElementById('asisSelectCurso');
      if (col) { col.value = btn.dataset.asistenciaCol; col.dispatchEvent(new Event('change')); }
      if (cur) { cur.value = btn.dataset.asistenciaCur; cur.dispatchEvent(new Event('change')); }
    }
  });
}
