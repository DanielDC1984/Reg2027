// El boletín que ven las familias (servidor) debe dar EXACTAMENTE lo mismo que el cuaderno del docente.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularRendimientoPeriodo, calcularResumenAnualCurso } from '../js/calculos.js';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase, dbDesdeTablas, ESPERADO } from './helpers/datos.mjs';

test('servidor y cuaderno coinciden en notas por periodo y promedio anual', () => {
  const T = tablasBase();
  const db = dbDesdeTablas(T);
  const srv = crearServidor({ tablas: T });
  const anual = calcularResumenAnualCurso(db, 'c1', 'k1').resumen;

  for (const est of T.Estudiantes.filter(e => e.ESTADO !== 'RETIRADO')) {
    const r = srv.ctx.construirFichaServidor(srv.ss, est);
    assert.ok(r.ok, `ficha de ${est.ID_EST}`);
    for (const b of r.ficha.boletinPeriodos) {
      const cuaderno = calcularRendimientoPeriodo(db, 'c1', 'k1', b.idPeriodo).resultadosEstudiantes
        .find(x => x.estudiante.ID_EST === est.ID_EST).notaFinalPeriodo;
      assert.equal(b.notaFinal, cuaderno, `${est.ID_EST} ${b.periodo}`);
    }
    assert.equal(r.ficha.promedioAnual, anual.find(x => x.estudiante.ID_EST === est.ID_EST).promedioAnual, `${est.ID_EST} anual`);
  }
});

test('el servidor produce los valores calculados a mano', () => {
  const T = tablasBase();
  const srv = crearServidor({ tablas: T });
  const e1 = srv.ctx.construirFichaServidor(srv.ss, T.Estudiantes.find(e => e.ID_EST === 'e1')).ficha;
  assert.equal(e1.boletinPeriodos[0].notaFinal, ESPERADO.p1.e1);
  assert.equal(e1.boletinPeriodos[1].notaFinal, ESPERADO.p2.e1);
  assert.equal(e1.promedioAnual, ESPERADO.anual.e1);
});
