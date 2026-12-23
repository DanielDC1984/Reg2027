// La ficha que arma el docente en su cuaderno y la que recibe la familia desde el servidor deben coincidir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase, dbDesdeTablas } from './helpers/datos.mjs';

const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); } };
const { construirDatosFichaLocal } = await import('../js/rendimiento.js');
const { hoyLocal } = await import('../js/utils.js');

const plano = (x) => JSON.parse(JSON.stringify(x));

function escenario() {
  const T = tablasBase();
  const d = (n) => `2027-03-${String(n).padStart(2, '0')}`;
  T.Asistencia = [
    { ID_EST: 'e1', ID_CURSO: 'k1', FECHA: d(1), ESTADO: 'P' }, { ID_EST: 'e1', ID_CURSO: 'k1', FECHA: d(2), ESTADO: 'P' },
    { ID_EST: 'e2', ID_CURSO: 'k1', FECHA: d(1), ESTADO: 'F' },
    { ID_EST: 'e5', ID_CURSO: 'k1', FECHA: d(1), ESTADO: 'L' }, { ID_EST: 'e5', ID_CURSO: 'k1', FECHA: d(2), ESTADO: 'R' },
    { ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-06-10', ESTADO: 'P' }
  ];
  T.Comportamiento = [
    { ID_COMP: 'c1', ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-03-05', TIPO: 'MÉRITO', DETALLE: 'Ayudó' },
    { ID_COMP: 'c2', ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-06-12', TIPO: 'LLAMADA DE ATENCIÓN', DETALLE: 'Tarea' }
  ];
  return T;
}

for (const ahora of ['2027-03-10', '2027-06-15', hoyLocal()]) {
  test(`ficha local = ficha del servidor (notas, asistencia, anual y periodo de detalle) — hoy ${ahora}`, () => {
    const T = escenario();
    const db = dbDesdeTablas(T);
    const s = crearServidor({ tablas: T, ahora });
    // la ficha local usa la fecha real del equipo; se fija para que ambas "vivan" el mismo día
    const RealDate = Date;
    globalThis.Date = class extends RealDate { constructor(...a) { if (a.length === 0) super(`${ahora}T12:00:00`); else super(...a); } static now() { return new RealDate(`${ahora}T12:00:00`).getTime(); } };
    try {
      for (const est of T.Estudiantes.filter(e => e.ESTADO !== 'RETIRADO')) {
        const local = construirDatosFichaLocal(db, 'c1', 'k1', est.ID_EST);
        const srv = plano(s.ctx.construirFichaServidor(s.ss, est).ficha);
        assert.equal(local.promedioAnual, srv.promedioAnual, `${est.ID_EST} promedio anual`);
        assert.deepEqual(local.boletinPeriodos.map(b => b.detalle), srv.boletinPeriodos.map(b => b.detalle), `${est.ID_EST} periodo con detalle`);
        local.boletinPeriodos.forEach((b, i) => {
          const o = srv.boletinPeriodos[i];
          assert.equal(b.notaFinal, o.notaFinal, `${est.ID_EST} ${b.periodo} nota`);
          const [a1, a2] = [b.asistenciaPeriodo, o.asistenciaPeriodo];
          assert.deepEqual([a1.totalDias, a1.p, a1.f, a1.r, a1.l, a1.sinRegistro, a1.pct], [a2.totalDias, a2.p, a2.f, a2.r, a2.l, a2.sinRegistro, a2.pct], `${est.ID_EST} ${b.periodo} asistencia`);
          if (b.detalle) {            // el periodo en detalle trae las mismas actividades en ambos
            assert.deepEqual(b.dimensiones.map(d => d.actividades.length), o.dimensiones.map(d => d.actividades.length));
            assert.deepEqual(b.asistenciaPeriodo.fechas.map(f => f.fechaIso), o.asistenciaPeriodo.fechas.map(f => f.fechaIso));
          }
        });
        assert.deepEqual([local.asistencia.totalDias, local.asistencia.pctAsistencia], [srv.asistencia.totalDias, srv.asistencia.pctAsistencia], `${est.ID_EST} asistencia anual`);
      }
    } finally {
      globalThis.Date = RealDate;
    }
  });
}
