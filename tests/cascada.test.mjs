import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarCascadaLocal } from '../js/cascada.js';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase, dbDesdeTablas } from './helpers/datos.mjs';

const conteos = (db) => ({
  est: db.estudiantes.length, act: db.actividades.length, cal: db.calificaciones.length,
  cur: db.cursos.length, per: db.periodos.length, dim: db.dimensiones.length, col: db.colegios.length
});

const casos = [
  ['estudiante', ['e1']],
  ['curso', ['k1']],
  ['periodo', ['p1']],
  ['dimension', ['dSaber']],
  ['colegio', ['c1']]
];

for (const [tipo, ids] of casos) {
  test(`cascada "${tipo}": servidor y cuaderno borran exactamente lo mismo`, () => {
    const T = tablasBase();
    const srv = crearServidor({ tablas: T });
    const r = srv.ctx.eliminarConCascada(srv.ss, tipo, ids);
    assert.ok(r.ok);

    const local = dbDesdeTablas(JSON.parse(JSON.stringify(tablasBase())));
    aplicarCascadaLocal(local, tipo, ids);

    const delServidor = conteos(dbDesdeTablas(Object.fromEntries(
      ['Colegios','Periodos','Dimensiones','Cursos','Estudiantes','Actividades','Calificaciones','Asistencia','Comportamiento','AuxGrupos','AuxNotas','AsesorAreas','AsesorNotas']
        .map(k => [k, srv.tabla(k)])
    )));
    assert.deepEqual(delServidor, conteos(local));
  });
}

test('borrar un estudiante elimina sus 6 notas y nada más', () => {
  const T = tablasBase();
  const srv = crearServidor({ tablas: T });
  const antes = srv.tabla('Calificaciones').length;
  srv.ctx.eliminarConCascada(srv.ss, 'estudiante', ['e1']);
  assert.equal(antes - srv.tabla('Calificaciones').length, 6);
  assert.equal(srv.tabla('Estudiantes').length, T.Estudiantes.length - 1);
});

test('borrar una dimensión elimina sus actividades y las notas de ellas', () => {
  const srv = crearServidor({ tablas: tablasBase() });
  srv.ctx.eliminarConCascada(srv.ss, 'dimension', ['dSaber']);
  assert.ok(!srv.tabla('Actividades').some(a => a.ID_DIM === 'dSaber'));
  assert.ok(!srv.tabla('Calificaciones').some(n => n.ID_ACT === 'a2' || n.ID_ACT === 'a3'));
});
