// Centralizador de Asesoría con periodos configurables (2, 3 o 4) y divisores independientes con vacíos como cero.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); } };
const { configurarPeriodosAsesor, calcularDatosCentralizador, proponerImportacionSabana } = await import('../js/asesoria-calculo.js');
const { calcularResumenAnualCurso } = await import('../js/calculos.js');
const { tablasBase, dbDesdeTablas } = await import('./helpers/datos.mjs');

const fila = (d, id) => d.filas.find(f => f.estudiante.ID_EST === id);

// ---------- Cuántos periodos y cómo se llaman ----------
for (const [tipo, n, etiquetas] of [
  ['Trimestral', 3, ['1T', '2T', '3T']],
  ['Bimestral', 4, ['1B', '2B', '3B', '4B']],
  ['Semestral', 2, ['1S', '2S']],
  ['Anual', 1, ['1A']]
]) {
  test(`régimen ${tipo}: ${n} periodos (${etiquetas.join(', ')})`, () => {
    const db = { colegios: [{ ID_COLEGIO: 'c', TIPO_PERIODO: tipo }], periodos: [] };
    const c = configurarPeriodosAsesor(db, 'c');
    assert.equal(c.n, n);
    assert.deepEqual([...c.etiquetas], etiquetas);
    assert.deepEqual([...c.claves], ['t1', 't2', 't3', 't4'].slice(0, n));
  });
}
test('si el régimen no se reconoce, se usan los periodos creados (hasta 4) o 3 por defecto', () => {
  const periodos = (c, k) => Array.from({ length: k }, (_, i) => ({ ID_PERIODO: `${c}${i}`, ID_COLEGIO: c }));
  const db = { colegios: [{ ID_COLEGIO: 'a', TIPO_PERIODO: '' }, { ID_COLEGIO: 'b', TIPO_PERIODO: '' }, { ID_COLEGIO: 'c' }],
    periodos: [...periodos('a', 4), ...periodos('b', 7)] };
  assert.equal(configurarPeriodosAsesor(db, 'a').n, 4);
  assert.equal(configurarPeriodosAsesor(db, 'b').n, 4);     // tope: 4
  assert.equal(configurarPeriodosAsesor(db, 'c').n, 3);
  assert.equal(configurarPeriodosAsesor(db, 'no-existe').n, 3);
});

// ---------- Datos de ejemplo (3 áreas, colegio trimestral), resultados calculados a mano ----------
function escenario3() {
  const T = tablasBase();
  T.Colegios[0].TIPO_PERIODO = 'Trimestral';
  T.AsesorAreas = ['MAT', 'LCO', 'CNA'].map((s, i) => ({ ID_AREA_ASESOR: 'A' + (i + 1), ID_CURSO: 'k1', NOMBRE: s, SIGLA: s, ORDEN: i + 1 }));
  const n = (est, area, t1, t2, t3 = '', t4 = '') => ({ ID_EST: est, ID_AREA_ASESOR: area, T1: t1, T2: t2, T3: t3, T4: t4 });
  T.AsesorNotas = [
    n('e1', 'A1', 60, 70), n('e1', 'A2', 80, 90), n('e1', 'A3', 50, 60),       // e1 completo en T1 y T2
    n('e2', 'A1', 40, 50), n('e2', 'A2', 60, ''), n('e2', 'A3', 55, 65),       // e2: le falta LCO del 2.º periodo
    n('e3', 'A1', 5, 5)                                                         // retirado: no cuenta
  ];
  return dbDesdeTablas(T);
}

test('PA de cada área: redondeado, incluye vacíos como cero en periodos iniciados', () => {
  const d = calcularDatosCentralizador(escenario3(), 'c1', 'k1');
  assert.equal(d.divisorTrimestres, 2);
  const e1 = fila(d, 'e1').porArea;
  assert.deepEqual([e1.A1.pa, e1.A2.pa, e1.A3.pa], [65, 85, 55]);
  const e2 = fila(d, 'e2').porArea;
  assert.deepEqual([e2.A1.pa, e2.A2.pa, e2.A3.pa], [45, 30, 60]);          // LCO 60 + 0 entre 2
  assert.ok(Number.isInteger(e1.A1.pa) && Number.isInteger(e2.A3.pa));
});

test('promedio general de cada periodo = suma de notas de las áreas iniciadas entre su cantidad', () => {
  const d = calcularDatosCentralizador(escenario3(), 'c1', 'k1');
  const r1 = fila(d, 'e1').resumenPeriodosEst;
  assert.equal(r1.t1.prom, 63);                      // (60 + 80 + 50) / 3 = 63,33
  assert.equal(r1.t2.prom, 73);                      // (70 + 90 + 60) / 3 = 73,33
  const r2 = fila(d, 'e2').resumenPeriodosEst;
  assert.equal(r2.t1.prom, 52);                      // (40 + 60 + 55) / 3 = 51,67 → completo en el 1.º
  assert.equal(r2.t2.prom, 38);               // (50 + 0 + 65)/3
});

test('promedio general anual = promedio de los PA exactos de las áreas iniciadas', () => {
  const d = calcularDatosCentralizador(escenario3(), 'c1', 'k1');
  const e1 = fila(d, 'e1');
  assert.equal(e1.resumenPeriodosEst.pa.prom, 68);           // (63 + 73) / 2
  assert.ok(Math.abs(e1.promedioHonorNum - 205/3) < 1e-10); // sin redondear previamente
  const e2 = fila(d, 'e2');
  assert.equal(e2.resumenPeriodosEst.pa.prom, 45);    // (45 + 30 + 60)/3
  assert.equal(e2.promedioHonorNum, 45);
});

test('se advierten faltantes y se calculan mejores promedios provisionales', () => {
  const d = calcularDatosCentralizador(escenario3(), 'c1', 'k1');
  // e2 (le falta una nota) y e4/e5 (todavía sin notas mientras los demás ya tienen) quedan incompletos
  assert.equal(d.estudiantesIncompletos, 3);
  assert.deepEqual(d.filas.filter(f => f.incompleto).map(f => f.estudiante.ID_EST).sort(), ['e2', 'e4', 'e5']);
  assert.equal(fila(d, 'e1').incompleto, false);
  assert.deepEqual(d.mejoresPromedios.map(f => f.estudiante.ID_EST), ['e1', 'e2']);
  assert.ok(!d.filas.some(f => f.estudiante.ID_EST === 'e3'));
});

test('al completar la nota faltante, se recalculan los promedios', () => {
  const db = escenario3();
  db.asesorNotas.find(n => n.ID_EST === 'e2' && n.ID_AREA_ASESOR === 'A2').T2 = 70;
  const e2 = fila(calcularDatosCentralizador(db, 'c1', 'k1'), 'e2');
  assert.equal(e2.porArea.A2.pa, 65);                                    // (60 + 70) / 2
  assert.equal(e2.resumenPeriodosEst.t2.prom, 62);                       // (50 + 70 + 65) / 3 = 61,67
  assert.equal(e2.resumenPeriodosEst.pa.prom, 57);                       // (52 + 62) / 2
  assert.equal(e2.incompleto, false);
});

test('estudiante sin ninguna nota: cero en áreas iniciadas, vacío en periodos futuros', () => {
  const db = escenario3();
  db.estudiantes.push({ ID_EST: 'e9', ID_CURSO: 'k1', RUDE: '9', APELLIDOS_NOMBRES: 'ZZZ SIN NOTAS', GENERO: 'M', CI: '9', FECHA_NAC: '', ESTADO: 'EFECTIVO' });
  const e9 = fila(calcularDatosCentralizador(db, 'c1', 'k1'), 'e9');
  assert.equal(e9.porArea.A1.pa, 0);
  assert.equal(e9.resumenPeriodosEst.t1.prom, 0);
  assert.equal(e9.resumenPeriodosEst.pa.prom, 0);
});

test('antes de empezar a poner notas, los promedios quedan vacíos', () => {
  const db = escenario3(); db.asesorNotas = [];
  const d = calcularDatosCentralizador(db, 'c1', 'k1');
  assert.equal(d.estudiantesIncompletos, 0);
  assert.equal(fila(d, 'e1').porArea.A1.pa, '');
  assert.equal(fila(d, 'e1').resumenPeriodosEst.pa.prom, '');
});

test('REP cuenta las áreas con nota menor a 51 aunque el estudiante esté incompleto', () => {
  const d = calcularDatosCentralizador(escenario3(), 'c1', 'k1');
  assert.equal(fila(d, 'e2').resumenPeriodosEst.t1.rep, 1);              // MAT 40
  assert.equal(fila(d, 'e1').resumenPeriodosEst.t1.rep, 1);              // CNA 50
  assert.equal(fila(d, 'e1').resumenPeriodosEst.t2.rep, '');
  assert.equal(fila(d, 'e2').resumenPeriodosEst.t2.rep, 2); // MAT 50 y LCO pendiente = 0
});

// ---------- Bimestral (4) y semestral (2) ----------
function escenarioBimestral() {
  const db = escenario3();
  db.colegios[0].TIPO_PERIODO = 'Bimestral';
  db.asesorAreas = db.asesorAreas.slice(0, 2);                    // MAT y LCO
  db.asesorNotas = [
    { ID_EST: 'e1', ID_AREA_ASESOR: 'A1', T1: 60, T2: 62, T3: 64, T4: 66 },
    { ID_EST: 'e1', ID_AREA_ASESOR: 'A2', T1: 70, T2: 70, T3: 70, T4: 71 }
  ];
  return db;
}
test('bimestral (4 periodos): PA ÷ 4, generales por bimestre y anual', () => {
  const d = calcularDatosCentralizador(escenarioBimestral(), 'c1', 'k1');
  assert.deepEqual([...d.claves], ['t1', 't2', 't3', 't4']);
  assert.equal(d.divisorTrimestres, 4);
  const e1 = fila(d, 'e1');
  assert.deepEqual([e1.porArea.A1.pa, e1.porArea.A2.pa], [63, 70]);              // 253/4 = 63,25 ; 281/4 = 70,25
  assert.deepEqual(['t1', 't2', 't3', 't4'].map(k => e1.resumenPeriodosEst[k].prom), [65, 66, 67, 69]);   // 4.º: (66 + 71) / 2 = 68,5 → 69
  assert.equal(e1.resumenPeriodosEst.pa.prom, 67);                                // (65 + 66 + 67 + 69) / 4 = 66,75
  assert.equal(e1.promedioHonorNum, 66.625);
});
test('bimestral con solo 2 bimestres con notas: el divisor es 2 y se calcula ya', () => {
  const db = escenarioBimestral();
  db.asesorNotas.forEach(n => { n.T3 = ''; n.T4 = ''; });
  const d = calcularDatosCentralizador(db, 'c1', 'k1');
  assert.equal(d.divisorTrimestres, 2);
  assert.equal(fila(d, 'e1').porArea.A1.pa, 61);                                  // (60 + 62) / 2
  assert.equal(fila(d, 'e1').resumenPeriodosEst.pa.prom, 66);                     // (65 + 66) / 2 = 65,5 → 66
});
test('semestral (2 periodos): ignora cualquier T3/T4 guardado', () => {
  const db = escenarioBimestral();
  db.colegios[0].TIPO_PERIODO = 'Semestral';
  const d = calcularDatosCentralizador(db, 'c1', 'k1');
  assert.deepEqual([...d.claves], ['t1', 't2']);
  assert.equal(d.divisorTrimestres, 2);
  assert.equal(fila(d, 'e1').porArea.A1.pa, 61);
  assert.equal(fila(d, 'e1').resumenPeriodosEst.t3, undefined);
});

// ---------- Importar desde la sábana con N periodos ----------
test('importar con régimen bimestral: se aceptan 4 periodos', () => {
  const T = tablasBase();
  T.Colegios[0].TIPO_PERIODO = 'Bimestral';
  T.Periodos.push({ ID_PERIODO: 'p4', ID_COLEGIO: 'c1', NOMBRE: '4TO', FECHA_INICIO: '2027-12-16', FECHA_FIN: '2027-12-31' });
  T.Actividades.push({ ID_ACT: 'z4', ID_CURSO: 'k1', ID_PERIODO: 'p4', ID_DIM: 'dSer', TITULO: 'x', FECHA: '2027-12-20' });
  T.Calificaciones.push({ ID_EST: 'e1', ID_ACT: 'z4', NOTA: 8 });
  const db = dbDesdeTablas(T);
  const resumen = calcularResumenAnualCurso(db, 'c1', 'k1');
  const p = proponerImportacionSabana(db, 'A1', resumen, 4);
  assert.equal(p.periodosIgnorados, 0);
  assert.ok(p.llenar.some(x => x.idEst === 'e1' && x.trimestre === 'T4' && x.valor === 8));
  assert.equal(proponerImportacionSabana(db, 'A1', resumen, 3).periodosIgnorados, 1);
});

test('áreas independientes, área sin notas excluida y cero explícito inicia periodo', () => {
  const db = escenario3();
  db.asesorAreas.push({ ID_AREA_ASESOR: 'A4', ID_CURSO: 'k1', NOMBRE: 'SIN NOTAS', ORDEN: 4 });
  db.asesorNotas.filter(n => n.ID_AREA_ASESOR === 'A2').forEach(n => n.T2 = '');
  const d = calcularDatosCentralizador(db, 'c1', 'k1');
  assert.deepEqual(d.divisoresPorArea, { A1: 2, A2: 1, A3: 2, A4: 0 });
  const e1 = fila(d, 'e1'), e2 = fila(d, 'e2');
  assert.deepEqual([e1.porArea.A1.pa,e1.porArea.A2.pa,e1.porArea.A3.pa,e1.porArea.A4.pa],[65,80,55,'']);
  assert.equal(e1.resumenPeriodosEst.t2.prom, 65);
  assert.equal(e1.resumenPeriodosEst.pa.prom, 67);
  assert.equal(e2.porArea.A2.pa,60);
  assert.equal(e2.resumenPeriodosEst.t2.prom,58);
  assert.equal(e2.resumenPeriodosEst.pa.prom,55);
  db.asesorNotas.find(n=>n.ID_EST==='e1' && n.ID_AREA_ASESOR==='A2').T3=0;
  const siguiente=calcularDatosCentralizador(db,'c1','k1');
  assert.equal(siguiente.divisoresPorArea.A2,3);
  assert.equal(fila(siguiente,'e1').porArea.A2.pa,27); // (80 + 0 + 0)/3
  assert.equal(fila(siguiente,'e1').porArea.A1.pa,65); // no afecta otras áreas
  assert.equal(fila(siguiente,'e2').porArea.A2.t2,''); // no se guardan ceros ficticios
});
test('si todas las áreas tienen igual número de periodos, PGA coincide con media de PG sin redondear', () => {
  const d=calcularDatosCentralizador(escenario3(),'c1','k1');
  for(const f of d.filas) assert.ok(Math.abs(f.promedioHonorNum - (f.promediosExactos.t1+f.promediosExactos.t2)/2)<1e-10);
});
