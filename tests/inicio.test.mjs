import test from 'node:test';
import assert from 'node:assert/strict';
import { tablasBase, dbDesdeTablas } from './helpers/datos.mjs';

const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); } };
const { claseHoy, periodoVigente, calcularResumenInicio, UMBRAL_APROBACION } = await import('../js/inicio.js');

const HOY = '2027-03-10';   // miércoles, dentro del 1er trimestre

function dbConAsistencia(extra = []) {
  const T = tablasBase();
  T.Cursos[0].DIAS_CLASE = 'LUN,MIE';
  // Clases del curso: 4 fechas anteriores + hoy = 5. Regla del módulo: % = (P+R+L) / clases del curso.
  const fechas = ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04'];
  const marcar = (idEst, estados) => estados.map((estado, i) => ({ ID_EST: idEst, ID_CURSO: 'k1', FECHA: fechas[i], ESTADO: estado }));
  T.Asistencia = [
    ...marcar('e1', ['P', 'P', 'P', 'P']),
    ...marcar('e2', ['P', 'F', 'F', 'P']),          // + hoy P  → 3/5 = 60 %
    ...marcar('e4', ['P', 'P', 'P', 'P']),          // sin marca hoy → 4/5 = 80 % (no es riesgo) y la asistencia de hoy queda incompleta
    ...marcar('e5', ['P', 'P', 'P', 'P']),
    { ID_EST: 'e1', ID_CURSO: 'k1', FECHA: HOY, ESTADO: 'P' },
    { ID_EST: 'e2', ID_CURSO: 'k1', FECHA: HOY, ESTADO: 'P' },
    { ID_EST: 'e5', ID_CURSO: 'k1', FECHA: HOY, ESTADO: 'R' },
    ...extra
  ];
  return dbDesdeTablas(T);
}

test('claseHoy usa los días de clase del curso', () => {
  assert.equal(claseHoy('LUN,MIE', HOY), true);
  assert.equal(claseHoy('MAR,JUE', HOY), false);
  assert.equal(claseHoy('', HOY), true);                 // sin dato: lunes-miércoles-viernes
  assert.equal(claseHoy('LUN,MIE,VIE', '2027-03-14'), false);   // domingo
});

test('periodoVigente: el que corre hoy, o el último iniciado, o el primero', () => {
  const ps = tablasBase().Periodos;
  assert.equal(periodoVigente(ps, '2027-03-10').ID_PERIODO, 'p1');
  assert.equal(periodoVigente(ps, '2027-06-15').ID_PERIODO, 'p2');
  assert.equal(periodoVigente(ps, '2028-01-10').ID_PERIODO, 'p3');    // ya terminó todo: el último
  assert.equal(periodoVigente(ps, '2027-01-10').ID_PERIODO, 'p1');    // todavía no empieza: el primero
  assert.equal(periodoVigente([], HOY), null);
});

test('resumen: promedio, estudiantes en riesgo (por nota y por asistencia) y retirados fuera', () => {
  const r = calcularResumenInicio(dbConAsistencia(), HOY);
  const c = r.cursos[0];
  assert.equal(c.nEstudiantes, 4);                     // e3 está retirado
  assert.equal(c.periodo, '1ER TRIMESTRE');
  assert.equal(c.conNotas, true);
  assert.equal(c.promedio, 61);                        // (84 + 60 + 0 + 100) / 4
  assert.deepEqual(c.enRiesgo.map(x => x.idEst), ['e4', 'e2']);   // primero la nota más baja
  assert.deepEqual([...c.enRiesgo[0].motivos], ['nota']);
  assert.equal(c.enRiesgo[0].nota, 0);
  assert.deepEqual([...c.enRiesgo[1].motivos], ['asistencia']);
  assert.equal(c.enRiesgo[1].asistenciaPct, 60);
  assert.equal(r.totales.estudiantes, 4);
  assert.equal(r.totales.enRiesgo, 2);
  assert.ok(60 >= UMBRAL_APROBACION);                  // e2 aprueba por nota: solo entra por asistencia
});

test('asistencia de hoy: sin tomar, incompleta, completa y sin clase', () => {
  assert.equal(calcularResumenInicio(dbConAsistencia(), HOY).cursos[0].asistenciaHoy.estado, 'incompleta');
  const inc = calcularResumenInicio(dbConAsistencia(), HOY).cursos[0].asistenciaHoy;
  assert.deepEqual([inc.marcados, inc.total], [3, 4]);

  const completa = dbConAsistencia([{ ID_EST: 'e4', ID_CURSO: 'k1', FECHA: HOY, ESTADO: 'F' }]);
  assert.equal(calcularResumenInicio(completa, HOY).cursos[0].asistenciaHoy.estado, 'completa');

  const ninguna = dbConAsistencia(); ninguna.asistencia = [];
  const r = calcularResumenInicio(ninguna, HOY);
  assert.equal(r.cursos[0].asistenciaHoy.estado, 'sin_tomar');
  assert.equal(r.totales.asistenciaPendiente, 1);

  const sinClase = calcularResumenInicio(dbConAsistencia(), '2027-03-11');     // jueves: no es día de clase
  assert.equal(sinClase.cursos[0].asistenciaHoy.estado, 'sin_clase');
  assert.equal(sinClase.totales.asistenciaPendiente, 0);
});

test('con pocas clases registradas no se marca riesgo por asistencia', () => {
  const db = dbConAsistencia(); db.asistencia = [
    { ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-03-01', ESTADO: 'F' }, { ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-03-02', ESTADO: 'F' }
  ];
  const c = calcularResumenInicio(db, HOY).cursos[0];
  assert.ok(!c.enRiesgo.some(x => x.idEst === 'e1'));
});

test('periodo todavía sin notas: no hay promedio ni riesgo por nota, y no falla', () => {
  const c = calcularResumenInicio(dbConAsistencia(), '2027-10-01').cursos[0];   // 3er trimestre vacío
  assert.equal(c.periodo, '3ER TRIMESTRE');
  assert.equal(c.conNotas, false);
  assert.equal(c.promedio, null);
  assert.equal(c.enRiesgo.length, 0);
});

test('sin cursos el resumen queda vacío', () => {
  const r = calcularResumenInicio(dbDesdeTablas({ ...tablasBase(), Cursos: [] }), HOY);
  assert.deepEqual(r.cursos, []);
  assert.equal(r.totales.estudiantes, 0);
});

test('el resumen se agrupa por unidad educativa con sus propios totales', () => {
  const T = tablasBase();
  T.Colegios.push({ ID_COLEGIO: 'c2', NOMBRE: 'OTRO COLEGIO', GESTION: '2027', TIPO_PERIODO: 'Bimestral' });
  T.Periodos.push({ ID_PERIODO: 'q1', ID_COLEGIO: 'c2', NOMBRE: '1ER BIMESTRE', FECHA_INICIO: '2027-02-01', FECHA_FIN: '2027-04-10' });
  T.Cursos.push({ ID_CURSO: 'k2', ID_COLEGIO: 'c2', CURSO: '2DO B', AREA: 'FÍSICA', DIAS_CLASE: 'MAR,JUE' });
  T.Estudiantes.push({ ID_EST: 'z1', ID_CURSO: 'k2', RUDE: '9', APELLIDOS_NOMBRES: 'OTRO ALUMNO', GENERO: 'M', CI: '9', FECHA_NAC: '2012-01-01', ESTADO: 'EFECTIVO' });
  T.Colegios.push({ ID_COLEGIO: 'c3', NOMBRE: 'COLEGIO SIN CURSOS', GESTION: '2027', TIPO_PERIODO: 'Trimestral' });
  const r = calcularResumenInicio(dbDesdeTablas(T), HOY);

  assert.deepEqual(r.colegios.map(c => c.nombre), ['U.E. PRUEBA', 'OTRO COLEGIO']);   // el que no tiene cursos no aparece
  assert.equal(r.colegios[0].cursos.length, 1);
  assert.equal(r.colegios[0].nEstudiantes, 4);
  assert.equal(r.colegios[1].nEstudiantes, 1);
  assert.equal(r.colegios[1].cursos[0].periodo, '1ER BIMESTRE');       // cada colegio usa SU periodo vigente
  assert.equal(r.colegios[1].cursos[0].conNotas, false);
  assert.equal(r.totales.estudiantes, 5);
  assert.equal(r.colegios[0].enRiesgo + r.colegios[1].enRiesgo, r.totales.enRiesgo);
});

test('quien no tiene marca en las clases del curso cuenta como no asistido (igual que en el módulo de Asistencia)', () => {
  const db = dbConAsistencia();
  db.asistencia = db.asistencia.filter(a => !(a.ID_EST === 'e5'));          // e5 sin ninguna marca; las demás fechas siguen existiendo
  const c = calcularResumenInicio(db, HOY).cursos[0];
  const e5 = c.enRiesgo.find(x => x.idEst === 'e5');
  assert.ok(e5);
  assert.deepEqual([...e5.motivos], ['asistencia']);
  assert.equal(e5.asistenciaPct, 0);
});
