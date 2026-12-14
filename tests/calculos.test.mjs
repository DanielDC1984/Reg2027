import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularRendimientoPeriodo, calcularResumenAnualCurso, promedioAnualDesdePeriodos } from '../js/calculos.js';
import { tablasBase, dbDesdeTablas, ESPERADO } from './helpers/datos.mjs';

const db = dbDesdeTablas(tablasBase());
const notaPeriodo = (idPer, idEst) =>
  calcularRendimientoPeriodo(db, 'c1', 'k1', idPer).resultadosEstudiantes
    .find(r => r.estudiante.ID_EST === idEst)?.notaFinalPeriodo;

test('nota del 1er trimestre (dimensiones, ponderado, extra y tope 100)', () => {
  for (const [id, esperado] of Object.entries(ESPERADO.p1)) {
    assert.equal(notaPeriodo('p1', id), esperado, `estudiante ${id}`);
  }
});

test('nota del 2do trimestre', () => {
  for (const [id, esperado] of Object.entries(ESPERADO.p2)) {
    assert.equal(notaPeriodo('p2', id), esperado, `estudiante ${id}`);
  }
});

test('un estudiante retirado no aparece en los resultados', () => {
  const ids = calcularRendimientoPeriodo(db, 'c1', 'k1', 'p1').resultadosEstudiantes.map(r => r.estudiante.ID_EST);
  assert.ok(!ids.includes('e3'));
});

test('actividad sin notas de nadie no cuenta; actividad con notas de otros cuenta como 0', () => {
  // e2 no tiene a3 (otros sí) → entra como 0; a5 no la tiene nadie → no entra.
  assert.equal(notaPeriodo('p1', 'e2'), 60);
});

test('el promedio anual no se diluye con trimestres sin actividades', () => {
  const anual = calcularResumenAnualCurso(db, 'c1', 'k1').resumen;
  for (const [id, esperado] of Object.entries(ESPERADO.anual)) {
    assert.equal(anual.find(r => r.estudiante.ID_EST === id).promedioAnual, esperado, `estudiante ${id}`);
  }
});

test('promedioAnualDesdePeriodos', () => {
  assert.equal(promedioAnualDesdePeriodos([]), 0);
  assert.equal(promedioAnualDesdePeriodos([{ nota: 80, conDatos: true }, { nota: 0, conDatos: false }]), 80);
  assert.equal(promedioAnualDesdePeriodos([{ nota: 60, conDatos: true }, { nota: 61, conDatos: true }]), 61); // 60,5 → 61
  assert.equal(promedioAnualDesdePeriodos([{ nota: 0, conDatos: true }, { nota: 90, conDatos: true }]), 45);
});
