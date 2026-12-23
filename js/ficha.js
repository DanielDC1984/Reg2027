// Ficha individual del estudiante: qué se muestra en detalle y qué solo como resumen.
// Regla: el periodo EN DESARROLLO (o, si no hay, el último iniciado) se muestra en detalle;
// los demás periodos solo con sus promedios, porcentajes y totales generales.
// Funciones puras (sin pantalla) para poder probarlas. Mismo criterio que backend/codigo.gs.
import { hoyLocal } from './utils.js';

/** Índice del periodo que se muestra en detalle: el que corre hoy, o el último ya iniciado, o el primero. */
export function indicePeriodoDetalle(periodos, hoy = hoyLocal()) {
  if (!periodos || !periodos.length) return -1;
  const enCurso = periodos.findIndex(b => b.fechaInicio && b.fechaFin && hoy >= b.fechaInicio && hoy <= b.fechaFin);
  if (enCurso >= 0) return enCurso;
  let ultimo = -1;
  periodos.forEach((b, i) => {
    if (b.fechaInicio && b.fechaInicio <= hoy && (ultimo < 0 || b.fechaInicio >= periodos[ultimo].fechaInicio)) ultimo = i;
  });
  return ultimo >= 0 ? ultimo : 0;
}

/**
 * Reparte los registros de conducta: detalle completo solo para el periodo de detalle; para los demás,
 * un conteo por tipo. Los registros fuera de todo periodo se cuentan aparte.
 */
export function agruparConducta(registros, periodos, idxDetalle) {
  const detalle = [];
  const resumen = periodos.map(b => ({ idPeriodo: b.idPeriodo, periodo: b.periodo, total: 0, porTipo: {} }));
  let fuera = 0;

  (registros || []).forEach(c => {
    const i = periodos.findIndex(b => b.fechaInicio && b.fechaFin && c.FECHA >= b.fechaInicio && c.FECHA <= b.fechaFin);
    if (i < 0) { fuera++; return; }
    if (i === idxDetalle) { detalle.push(c); return; }
    resumen[i].total++;
    resumen[i].porTipo[c.TIPO] = (resumen[i].porTipo[c.TIPO] || 0) + 1;
  });

  detalle.sort((a, b) => String(b.FECHA).localeCompare(String(a.FECHA)));
  const porPeriodo = resumen
    .filter((r, i) => i !== idxDetalle && r.total > 0)
    .map(r => ({
      idPeriodo: r.idPeriodo,
      periodo: r.periodo,
      total: r.total,
      tipos: Object.entries(r.porTipo).map(([tipo, n]) => ({ tipo, n }))
    }));
  return { detalle, porPeriodo, fuera };
}

/**
 * Modelo de vista de la ficha (pantalla y PDF).
 *  - completo=true: todo en detalle (solo para el docente).
 *  - La ficha del servidor ya viene reducida (resumenConducta presente); la local trae todo y se reduce aquí.
 */
export function prepararVistaFicha(ficha, { completo = false, hoy = hoyLocal() } = {}) {
  const periodos = ficha.boletinPeriodos || [];
  const idxDetalle = periodos.some(b => b.detalle !== undefined)
    ? periodos.findIndex(b => b.detalle)
    : indicePeriodoDetalle(periodos, hoy);

  const vistaPeriodos = periodos.map((b, i) => ({ ...b, mostrarDetalle: completo || i === idxDetalle }));

  let conductaDetalle;
  let conductaResumen;
  let conductaFuera = 0;
  if (completo) {
    conductaDetalle = [...(ficha.comportamiento || [])].sort((a, b) => String(b.FECHA).localeCompare(String(a.FECHA)));
    conductaResumen = [];
  } else if (ficha.resumenConducta !== undefined && ficha.resumenConducta !== null) {
    conductaDetalle = ficha.comportamiento || [];
    conductaResumen = ficha.resumenConducta.porPeriodo || [];
    conductaFuera = ficha.resumenConducta.fuera || 0;
  } else if (ficha.resumenConducta === null) {
    conductaDetalle = [];
    conductaResumen = [];
  } else {
    const g = agruparConducta(ficha.comportamiento, periodos, idxDetalle);
    conductaDetalle = g.detalle;
    conductaResumen = g.porPeriodo;
    conductaFuera = g.fuera;
  }

  return { periodos: vistaPeriodos, idxDetalle, conductaDetalle, conductaResumen, conductaFuera };
}

/** Texto de una línea para el resumen de conducta de un periodo: "2 registros: Llamada de atención ×1 · …" */
export function textoResumenConducta(r) {
  const tipos = (r.tipos || []).map(t => `${t.tipo} ×${t.n}`).join(' · ');
  return `${r.total} ${r.total === 1 ? 'registro' : 'registros'}${tipos ? ': ' + tipos : ''}`;
}
