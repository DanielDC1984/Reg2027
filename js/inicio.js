// Pantalla de Inicio: resumen del día (estudiantes en riesgo, asistencia pendiente, cambios sin sincronizar).
// Los cálculos son funciones puras (se prueban sin pantalla); abajo está el dibujo.
import { calcularRendimientoPeriodo, crearMapaNotas, prepararIndiceAsistencia, calcularAsistenciaIndexada } from './calculos.js';
import { obtenerDBLocal, obtenerColaOffline, obtenerConflictos } from './storage.js';
import { esc } from './utils.js';
import { hoyAsistenciaBolivia } from './asistencia-fechas.js';
import { calcularDatosCentralizador, tieneNumero } from './asesoria-calculo.js';

export const UMBRAL_APROBACION = 51;     // nota mínima de aprobación
export const UMBRAL_ASISTENCIA = 80;     // % de asistencia por debajo del cual se avisa
export const MIN_DIAS_ASISTENCIA = 3;    // no se juzga la asistencia con menos registros que estos

const INDICE_DIA = ['DOM', 'LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB'];

/** ¿El curso tiene clase en esa fecha (yyyy-mm-dd) según sus días de clase? */
export function claseHoy(diasClase, fechaIso) {
  const [y, m, d] = String(fechaIso).split('-').map(Number);
  const codigo = INDICE_DIA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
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

// Misma asistencia que ve el docente en el módulo de Asistencia y la familia en su boletín.
function asistenciaDeEstudiante(indice, idEst) {
  const a = calcularAsistenciaIndexada(indice,idEst);
  return { total: a.totalDias, pct: a.totalDias > 0 ? a.pct : null };
}

// Los filtros se validan contra la base actual: nunca cruzan periodos de otra unidad.
export function resolverFiltrosInicio(db, filtros = {}) {
  const colegio = db.colegios.some(c => c.ID_COLEGIO === filtros.colegio) ? filtros.colegio : '';
  const curso = colegio && db.cursos.some(c => c.ID_COLEGIO === colegio && c.ID_CURSO === filtros.curso) ? filtros.curso : '';
  const periodo = colegio && db.periodos.some(p => p.ID_COLEGIO === colegio && p.ID_PERIODO === filtros.periodo) ? filtros.periodo : '';
  return { colegio, curso, periodo };
}

function estadisticasPeriodo(db, curso, periodo, mapaNotas) {
  const datos = { promedio: null, conNotas: false, bajo51: 0, enNivel: 0, pendientes: 0, celdasPendientes: 0,
    actividadesEvaluadas: 0, actividadesTotal: 0, enRiesgo: [], alertas: [] };
  if (!periodo) return datos;
  const calc = calcularRendimientoPeriodo(db, curso.ID_COLEGIO, curso.ID_CURSO, periodo.ID_PERIODO, mapaNotas);
  const indiceAsistencia = prepararIndiceAsistencia(db.asistencia, curso.ID_CURSO, periodo);
  datos.conNotas = calc.periodoConDatos;
  // Puntos adicionales no son tareas obligatorias: un vacío no es una deuda.
  const extras = new Set(['EXTRA_CURSO', ...calc.dimensiones.filter(d=>d.ES_EXTRACURRICULAR === 'SI').map(d=>d.ID_DIM)]);
  const regulares = calc.actividadesPeriodo.filter(a=>!extras.has(a.ID_DIM));
  const iniciadas = regulares.filter(a=>calc.actividadesActivas.has(a.ID_ACT));
  datos.actividadesEvaluadas = iniciadas.length;
  datos.actividadesTotal = regulares.length;
  if (datos.conNotas && calc.resultadosEstudiantes.length) {
    datos.promedio = Math.round(calc.resultadosEstudiantes.reduce((a, r) => a + r.notaFinalPeriodo, 0) / calc.resultadosEstudiantes.length);
  }
  for (const r of calc.resultadosEstudiantes) {
    const idEst = r.estudiante.ID_EST;
    const asis = asistenciaDeEstudiante(indiceAsistencia, idEst);
    const nota = datos.conNotas ? r.notaFinalPeriodo : null;
    const motivos = [];
    if (datos.conNotas) {
      if (nota < UMBRAL_APROBACION) { datos.bajo51++; motivos.push('nota'); }
      else datos.enNivel++;
    }
    if (asis.total >= MIN_DIAS_ASISTENCIA && asis.pct < UMBRAL_ASISTENCIA) motivos.push('asistencia');
    let celdas = 0;
    for (const act of iniciadas) {
      if (!calc.mapaNotas.has(`${idEst}__${act.ID_ACT}`)) celdas++;
    }
    if (celdas) { datos.pendientes++; datos.celdasPendientes += celdas; }
    const alerta = { idEst, nombre: r.estudiante.APELLIDOS_NOMBRES, nota, asistenciaPct: asis.pct, motivos };
    if (motivos.length) datos.enRiesgo.push(alerta);
    if (motivos.length || celdas) datos.alertas.push({ ...alerta, celdasPendientes: celdas });
  }
  const ordenar = (a, b) => (a.nota ?? 101) - (b.nota ?? 101);
  datos.enRiesgo.sort(ordenar);
  datos.alertas.sort(ordenar);
  return datos;
}

function resumenAsesoria(db, curso, detalle, areasPorCurso, notasPorCurso) {
  const areas = areasPorCurso.get(curso.ID_CURSO);
  if (!areas?.length) return null;
  const calc = calcularDatosCentralizador({ ...db, asesorAreas: areas, asesorNotas: notasPorCurso.get(curso.ID_CURSO) || [] }, curso.ID_COLEGIO, curso.ID_CURSO);
  const nConPga = calc.filas.filter(f => tieneNumero(f.resumenPeriodosEst.pa.prom)).length;
  return {
    promedio: calc.promedioGeneralCurso,
    pendientes: calc.estudiantesIncompletos,
    bajo51: calc.filas.filter(f => tieneNumero(f.resumenPeriodosEst.pa.prom) && f.resumenPeriodosEst.pa.prom < UMBRAL_APROBACION).length,
    nConPga,
    nAreas: calc.areasTodas.length,
    ...(detalle ? {
      etiquetas: [...calc.config.etiquetas, 'PA'],
      areas: calc.areasTodas.map(a => ({
        nombre: a.NOMBRE,
        notas: [...calc.claves, 'pa'].map(k => calc.promediosPorArea[a.ID_AREA_ASESOR][k])
      })),
      general: [...calc.claves, 'pa'].map(k => calc.promediosResumenCurso[k])
    } : {})
  };
}

function totalesCursos(cursos) {
  const suma = k => cursos.reduce((a, c) => a + c[k], 0);
  return {
    estudiantes: suma('nEstudiantes'),
    enRiesgo: cursos.reduce((a, c) => a + c.enRiesgo.length, 0),
    bajo51: suma('bajo51'), enNivel: suma('enNivel'), pendientes: suma('pendientes'),
    celdasPendientes: suma('celdasPendientes'),
    asistenciaPendiente: cursos.filter(c => ['sin_tomar', 'incompleta'].includes(c.asistenciaHoy.estado)).length
  };
}

export function calcularResumenInicio(db, fechaIso = hoyAsistenciaBolivia(), filtros = {}) {
  const f = resolverFiltrosInicio(db, filtros);
  const cursos = [];
  const mapaNotas = crearMapaNotas(db.calificaciones);
  const areasPorCurso = new Map(), cursoPorArea = new Map(), notasPorCurso = new Map();
  const agregar = (mapa, k, v) => { if (!mapa.has(k)) mapa.set(k, []); mapa.get(k).push(v); };
  for (const a of db.asesorAreas || []) {
    agregar(areasPorCurso, a.ID_CURSO, a);
    cursoPorArea.set(a.ID_AREA_ASESOR, a.ID_CURSO);
  }
  for (const n of db.asesorNotas || []) {
    const id = cursoPorArea.get(n.ID_AREA_ASESOR);
    if (id) agregar(notasPorCurso, id, n);
  }
  db.cursos.forEach(curso => {
    if ((f.colegio && curso.ID_COLEGIO !== f.colegio) || (f.curso && curso.ID_CURSO !== f.curso)) return;
    const colegio = db.colegios.find(c => c.ID_COLEGIO === curso.ID_COLEGIO);
    if (!colegio) return;
    const periodos = db.periodos.filter(p => p.ID_COLEGIO === curso.ID_COLEGIO);
    const periodoHoy = periodoVigente(periodos, fechaIso);
    const periodo = f.periodo ? periodos.find(p => p.ID_PERIODO === f.periodo) : periodoHoy;
    const activos = db.estudiantes.filter(e => e.ID_CURSO === curso.ID_CURSO && e.ESTADO !== 'RETIRADO');
    const stats = estadisticasPeriodo(db, curso, periodo, mapaNotas);

    // La asistencia de hoy no debe cambiar al consultar notas de otro periodo.
    const hayClase = claseHoy(curso.DIAS_CLASE, fechaIso) && periodoHoy &&
      (!periodoHoy.FECHA_INICIO || fechaIso >= periodoHoy.FECHA_INICIO) && (!periodoHoy.FECHA_FIN || fechaIso <= periodoHoy.FECHA_FIN);
    const registrados = new Set(db.asistencia.filter(a => a.ID_CURSO === curso.ID_CURSO && a.FECHA === fechaIso && a.ESTADO).map(a => a.ID_EST));
    const marcados = activos.filter(e => registrados.has(e.ID_EST)).length;
    const comparativa = f.curso ? [...periodos].sort((a,b) => String(a.FECHA_INICIO).localeCompare(String(b.FECHA_INICIO))).map(p => {
      const d = p.ID_PERIODO === periodo?.ID_PERIODO ? stats : estadisticasPeriodo(db, curso, p, mapaNotas);
      return { id: p.ID_PERIODO, nombre: p.NOMBRE, promedio: d.promedio, bajo51: d.bajo51, enNivel: d.enNivel, pendientes: d.pendientes, conNotas: d.conNotas };
    }) : [];

    cursos.push({
      idColegio: curso.ID_COLEGIO, idCurso: curso.ID_CURSO,
      colegio: colegio.NOMBRE, curso: curso.CURSO, area: curso.AREA,
      periodo: periodo?.NOMBRE ?? null, idPeriodo: periodo?.ID_PERIODO ?? '',
      nEstudiantes: activos.length, ...stats, comparativa,
      asesoria: resumenAsesoria(db, curso, Boolean(f.curso), areasPorCurso, notasPorCurso),
      asistenciaHoy: {
        idPeriodo: periodoHoy?.ID_PERIODO ?? '',
        corresponde: Boolean(hayClase) && activos.length > 0,
        marcados, total: activos.length,
        estado: !hayClase || !activos.length ? 'sin_clase' : (marcados === 0 ? 'sin_tomar' : (marcados < activos.length ? 'incompleta' : 'completa'))
      }
    });
  });
  const colegios = db.colegios.map(col => {
    const propios = cursos.filter(c => c.idColegio === col.ID_COLEGIO);
    const t = totalesCursos(propios);
    return { idColegio: col.ID_COLEGIO, nombre: col.NOMBRE, gestion: col.GESTION, regimen: col.TIPO_PERIODO,
      cursos: propios, nEstudiantes: t.estudiantes, enRiesgo: t.enRiesgo, asistenciaPendiente: t.asistenciaPendiente };
  }).filter(c => c.cursos.length);
  return { fecha: fechaIso, cursos, colegios, totales: totalesCursos(cursos), filtros: f };
}

// ---------------------------------------------------------------------------
// Dibujo
// ---------------------------------------------------------------------------
function tarjetaResumen(valor, etiqueta, tono, accion = '') {
  const colores = {
    ok: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    aviso: 'bg-amber-50 border-amber-300 text-amber-900',
    mal: 'bg-rose-50 border-rose-200 text-rose-800',
    neutro: 'bg-white border-slate-200 text-slate-800'
  }[tono];
  const contenido = `<span class="block text-2xl font-extrabold leading-none">${esc(valor)}</span><span class="block text-xs font-bold mt-1">${esc(etiqueta)}</span>`;
  return accion
    ? `<button type="button" data-accion="${esc(accion)}" class="text-left border rounded-2xl p-3 ${colores}">${contenido}</button>`
    : `<div class="border rounded-2xl p-3 ${colores}">${contenido}</div>`;
}

const ETIQUETA_ASISTENCIA = {
  sin_tomar: ['Asistencia de hoy sin tomar', 'bg-rose-100 text-rose-800 border-rose-300'],
  incompleta: ['Asistencia incompleta', 'bg-amber-100 text-amber-900 border-amber-300'],
  completa: ['Asistencia de hoy completa ✓', 'bg-emerald-100 text-emerald-800 border-emerald-300'],
  sin_clase: ['Hoy no hay clase', 'bg-slate-100 text-slate-600 border-slate-200']
};
const mostrarNumero = n => n === null || n === '' || n === undefined ? '—' : esc(n);
function tablaComparativa(c) {
  return c.comparativa.length ? `
    <details class="border-t border-slate-100 pt-2" open>
      <summary class="text-xs font-bold text-indigo-900 cursor-pointer">Comparación por periodo — Sábana</summary>
      <div class="overflow-x-auto mt-2"><table class="w-full text-xs text-right">
      <thead><tr>${['Periodo','Prom.','≥51','<51','Pend.'].map(t => `<th class="p-1">${esc(t)}</th>`).join('')}</tr></thead>
      <tbody>${c.comparativa.map(p => `<tr class="border-t border-slate-100"><td class="p-1 text-left">${esc(p.nombre)}</td><td>${mostrarNumero(p.promedio)}</td><td>${p.conNotas ? p.enNivel : '—'}</td><td>${p.conNotas ? p.bajo51 : '—'}</td><td>${p.pendientes}</td></tr>`).join('')}</tbody></table></div>
    </details>` : '';
}
function tarjetaAsesoria(c) {
  const a = c.asesoria;
  if (!a) return '';
  return `<div class="border-t border-slate-200 pt-2 space-y-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span class="text-xs font-extrabold text-indigo-900">Asesoría · PGA del curso</span>
      <button type="button" data-vista="asesor" data-col="${esc(c.idColegio)}" data-cur="${esc(c.idCurso)}" class="text-xs font-bold text-indigo-700 border border-slate-300 px-2 py-1 rounded-lg">Abrir centralizador</button>
    </div>
    <p class="text-xs text-slate-700">${mostrarNumero(a.promedio)} • ${a.nAreas} áreas • ${a.pendientes} con notas pendientes${a.nConPga ? ` • ${a.bajo51} con PGA bajo 51` : ' • Sin notas aún'}</p>
    ${a.areas ? `<details open><summary class="text-xs font-bold cursor-pointer">Promedios por área y periodo</summary>
    <div class="overflow-x-auto mt-2"><table class="w-full text-xs text-right">
    <thead><tr><th class="p-1 text-left">Área</th>${a.etiquetas.map(k=>`<th class="p-1">${esc(k)}</th>`).join('')}</tr></thead>
    <tbody>${a.areas.map(r=>`<tr class="border-t border-slate-100"><td class="p-1 text-left">${esc(r.nombre)}</td>${r.notas.map(n=>`<td class="p-1">${mostrarNumero(n)}</td>`).join('')}</tr>`).join('')}
    <tr class="border-t border-slate-200 font-bold"><td class="p-1 text-left">General</td>${a.general.map(n=>`<td class="p-1">${mostrarNumero(n)}</td>`).join('')}</tr></tbody></table></div></details>` : ''}
    <p class="text-[11px] text-slate-500">Datos del centralizador, independientes del periodo seleccionado en Sábana.</p>
    </div>`;
}
function tarjetaCurso(c) {
  const [txtAsis, claseAsis] = ETIQUETA_ASISTENCIA[c.asistenciaHoy.estado];
  const attrs = `data-col="${esc(c.idColegio)}" data-cur="${esc(c.idCurso)}"`;
  return `<div class="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5 shadow-sm">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div><p class="text-xs font-extrabold text-slate-900">${esc(c.curso)} — ${esc(c.area)}</p>
      <p class="text-[11px] text-slate-500">${c.periodo ? esc(c.periodo) : 'Sin periodos'}</p></div>
      ${c.idPeriodo ? `<button type="button" data-vista="notas" ${attrs} data-per="${esc(c.idPeriodo)}" class="text-xs font-bold text-indigo-700 border border-slate-300 px-2 py-1 rounded-lg">Ver notas</button>` : ''}
    </div>
    <div class="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-700">
      <span>${c.nEstudiantes} estudiantes</span><span>•</span><span>${c.promedio === null ? 'Sin notas aún' : 'Promedio ' + esc(c.promedio)}</span>
    </div>
    ${c.conNotas ? `<div class="grid grid-cols-2 gap-2 text-xs">
      <div class="bg-emerald-50 text-emerald-800 rounded-lg p-2 font-bold">${c.enNivel} con nota ≥51</div>
      <div class="bg-rose-50 text-rose-800 rounded-lg p-2 font-bold">${c.bajo51} con nota bajo 51</div>
    </div>` : ''}
    <p class="text-xs text-slate-700">${c.actividadesEvaluadas}/${c.actividadesTotal} actividades regulares iniciadas · ${c.pendientes} estudiantes con ${c.celdasPendientes} celdas pendientes</p>
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-[11px] font-bold border rounded-full px-2.5 py-1 ${claseAsis}">${esc(txtAsis)}${c.asistenciaHoy.estado === 'incompleta' ? ` (${c.asistenciaHoy.marcados}/${c.asistenciaHoy.total})` : ''}</span>
      ${['sin_tomar','incompleta'].includes(c.asistenciaHoy.estado) ? `<button type="button" data-vista="asistencia" ${attrs} data-per="${esc(c.asistenciaHoy.idPeriodo)}" class="bg-indigo-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg">Tomar asistencia</button>` : ''}
    </div>
    ${c.alertas.length ? `<details class="border-t border-slate-100 pt-2" data-alertas="${esc(c.idCurso)}">
      <summary class="text-xs font-extrabold text-rose-700 cursor-pointer">Ver alertas (${c.alertas.length}) · ${c.enRiesgo.length} en riesgo</summary>
      <div class="space-y-1 mt-2">${c.alertas.map(r => `<div class="flex flex-wrap items-center justify-between gap-x-2 text-xs border-b border-slate-100 py-1">
        <span class="font-semibold text-slate-800">${esc(r.nombre)}</span><span class="text-[11px] font-bold">
        ${r.motivos.includes('nota') ? `<span class="text-rose-700">Nota ${esc(r.nota)}</span> ` : ''}
        ${r.motivos.includes('asistencia') ? `<span class="text-amber-700">Asist. ${esc(r.asistenciaPct)}%</span> ` : ''}
        ${r.celdasPendientes ? `<span class="text-amber-700">${r.celdasPendientes} pendiente(s)</span>` : ''}</span></div>`).join('')}</div>
    </details>` : ''}
    ${tablaComparativa(c)}
    ${tarjetaAsesoria(c)}
  </div>`;
}

const CLAVE_FILTRO = 'inicio_filtro_colegio';
const CLAVE_FILTROS = 'inicio_filtros_fase5a';
let memoriaFiltros;
function filtroActual() {
  if (memoriaFiltros) return memoriaFiltros;
  try {
    const guardado = JSON.parse(sessionStorage.getItem(CLAVE_FILTROS) || 'null');
    if (guardado && typeof guardado === 'object') return guardado;
    const colegio = sessionStorage.getItem(CLAVE_FILTRO);
    return { colegio: colegio === 'todos' ? '' : colegio || '' };
  } catch { return {}; }
}
function guardarFiltros(f) {
  memoriaFiltros = f;
  try { sessionStorage.setItem(CLAVE_FILTROS, JSON.stringify(f)); } catch { /* mantiene memoria */ }
}
function selector(id, etiqueta, opciones, valor, deshabilitado = false) {
  return `<label class="block text-xs font-bold text-slate-700">${esc(etiqueta)}
    <select id="inicioFiltro-${id}" data-filtro-inicio="${id}" class="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-xs" ${deshabilitado ? 'disabled' : ''}>
      ${opciones.map(([k,t])=>`<option value="${esc(k)}" ${k === valor ? 'selected' : ''}>${esc(t)}</option>`).join('')}
    </select></label>`;
}

export function renderizarInicio() {
  const cont = document.getElementById('contenidoInicio');
  if (!cont) return;
  const db = obtenerDBLocal();
  const f = resolverFiltrosInicio(db, filtroActual());
  guardarFiltros(f);
  const resumen = calcularResumenInicio(db, hoyAsistenciaBolivia(), f);
  const pendientes = obtenerColaOffline().length;
  const conflictos = obtenerConflictos().length;
  const t = resumen.totales;
  const abiertos = new Set(Array.from(cont.querySelectorAll?.('details[data-alertas][open]') || []).map(d=>d.dataset.alertas));
  const tarjetas = [
    tarjetaResumen(t.estudiantes, 'Matrículas activas', 'neutro'),
    tarjetaResumen(t.enRiesgo, 'En riesgo', t.enRiesgo ? 'mal' : 'ok'),
    tarjetaResumen(t.bajo51, 'Nota bajo 51', t.bajo51 ? 'mal' : 'neutro'),
    tarjetaResumen(t.pendientes, 'Con notas pendientes', t.pendientes ? 'aviso' : 'ok'),
    tarjetaResumen(t.asistenciaPendiente, 'Cursos sin asistencia completa hoy', t.asistenciaPendiente ? 'aviso' : 'ok'),
    tarjetaResumen(pendientes, 'Cambios sin sincronizar (global)', pendientes ? 'aviso' : 'ok', pendientes ? 'sincronizar' : '')
  ];
  if (conflictos) tarjetas.push(tarjetaResumen(conflictos, 'Choques por resolver (global)', 'mal', 'conflictos'));
  const filtros = `<div class="bg-white border border-slate-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
    ${selector('colegio', 'Unidad educativa', [['','Todas'], ...db.colegios.map(c=>[c.ID_COLEGIO, `${c.NOMBRE} (${c.GESTION || '—'})`])], f.colegio)}
    ${selector('curso', 'Curso / área', [['','Todos'], ...db.cursos.filter(c=>c.ID_COLEGIO === f.colegio).map(c=>[c.ID_CURSO,`${c.CURSO} — ${c.AREA}`])], f.curso, !f.colegio)}
    ${selector('periodo', 'Periodo académico', [['','Vigente por unidad'], ...db.periodos.filter(p=>p.ID_COLEGIO === f.colegio).map(p=>[p.ID_PERIODO,p.NOMBRE])], f.periodo, !f.colegio)}
    </div>`;
  const fechaLarga = new Date(resumen.fecha + 'T12:00:00Z').toLocaleDateString('es-BO', { timeZone: 'America/La_Paz', weekday: 'long', day: 'numeric', month: 'long' });
  cont.innerHTML = `
    <p class="text-xs font-bold text-slate-500 capitalize">${esc(fechaLarga)}</p>
    ${filtros}
    <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${tarjetas.join('')}</div>
    ${resumen.colegios.map(col => `<section class="space-y-2">
      <div class="flex flex-wrap items-end justify-between gap-x-3 gap-y-0.5 border-b border-slate-200 pb-1.5">
        <h2 class="text-sm font-extrabold text-indigo-950">${esc(col.nombre)}</h2>
        <p class="text-[11px] font-bold text-slate-500">${esc(col.regimen || '')} ${esc(col.gestion || '')} • ${col.cursos.length} cursos • ${col.nEstudiantes} matrículas</p>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">${col.cursos.map(tarjetaCurso).join('')}</div>
    </section>`).join('')}
    ${resumen.cursos.length ? '' : '<div class="bg-white border border-slate-200 rounded-xl p-4 text-xs">No hay cursos en esta selección. <button type="button" data-ir="vistaAdmin" class="font-bold text-indigo-700">Ir a Ajustes</button></div>'}
    <p class="text-[11px] text-slate-500">Matrículas: un estudiante en varios cursos cuenta en cada curso. En riesgo: nota provisional bajo 51 o asistencia menor a 80% (al menos 3 días registrados). Pendientes: celdas vacías en actividades regulares con al menos una nota; cero es una nota ingresada. No incluye puntos extracurriculares. Las categorías pueden coincidir. La asistencia de hoy siempre corresponde a la fecha de Bolivia. PGA de Asesoría no se mezcla con Sábana.</p>`;
  for (const d of cont.querySelectorAll?.('details[data-alertas]') || []) if (abiertos.has(d.dataset.alertas)) d.open = true;
}

function elegir(id, valor) {
  const el = document.getElementById(id);
  if (el && valor) { el.value = valor; el.dispatchEvent(new Event('change')); }
}
let accionesConfiguradas = false;
export function configurarInicio({ abrirConflictos } = {}) {
  const cont = document.getElementById('contenidoInicio');
  if (!cont || accionesConfiguradas) return;
  accionesConfiguradas = true;
  cont.addEventListener('change', e => {
    const k = e.target.dataset.filtroInicio;
    if (!['colegio','curso','periodo'].includes(k)) return;
    const f = { ...filtroActual(), [k]: e.target.value };
    if (k === 'colegio') { f.curso = ''; f.periodo = ''; }
    guardarFiltros(f);
    renderizarInicio();
  });
  cont.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.ir === 'vistaAdmin') {
      document.querySelector('#sidebarMenu [data-tab="vistaAdmin"]')?.click();
    } else if (btn.dataset.accion === 'sincronizar') {
      document.getElementById('btnSincronizarManual')?.click();
    } else if (btn.dataset.accion === 'conflictos' && abrirConflictos) {
      abrirConflictos();
    } else if (btn.dataset.vista === 'asistencia') {
      document.querySelector('#sidebarMenu [data-tab="vistaAsistencia"]')?.click();
      elegir('asisSelectColegio', btn.dataset.col);
      elegir('asisSelectCurso', btn.dataset.cur);
      elegir('asisSelectPeriodo', btn.dataset.per);
      elegir('asisFechaPase', hoyAsistenciaBolivia());
    } else if (btn.dataset.vista === 'notas') {
      document.querySelector('#sidebarMenu [data-tab="vistaNotas"]')?.click();
      elegir('sabanaSelectColegio', btn.dataset.col);
      elegir('sabanaSelectCurso', btn.dataset.cur);
      elegir('sabanaSelectPeriodo', btn.dataset.per);
    } else if (btn.dataset.vista === 'asesor') {
      document.querySelector('#sidebarMenu [data-tab="vistaAsesor"]')?.click();
      elegir('asesorSelectColegio', btn.dataset.col);
      elegir('asesorSelectCurso', btn.dataset.cur);
    }
  });
}
