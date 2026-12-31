import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); } };
const {
  calcularPA, obtenerDivisorTrimestresCurso, calcularDatosCentralizador,
  limpiarEntradaNota, normalizarNotaCien, proponerImportacionSabana, obtenerAreasOrdenadas
} = await import('../js/asesoria-calculo.js');
const { calcularResumenAnualCurso } = await import('../js/calculos.js');
const { tablasBase, dbDesdeTablas } = await import('./helpers/datos.mjs');

// ---------------- Entrada de notas ----------------
test('escribir: se conservan dígitos, coma, punto y signo; no se borra la coma ni se inventan valores', () => {
  assert.equal(limpiarEntradaNota('75'), '75');
  assert.equal(limpiarEntradaNota('7a5'), '75');
  assert.equal(limpiarEntradaNota('7,5'), '7,5');                // antes la coma se borraba y quedaba 75
  assert.equal(limpiarEntradaNota('75.5'), '75.5');
  assert.equal(limpiarEntradaNota('-5'), '-5');                  // se conserva para poder avisar que no es válido
  assert.equal(limpiarEntradaNota('1234567'), '123456');
  assert.equal(limpiarEntradaNota(null), '');
});

const casos = [
  ['75', true, 75], ['0', true, 0], ['100', true, 100], ['  88 ', true, 88], ['', true, ''], ['   ', true, ''],
  ['75,5', true, 76], ['75.4', true, 75], ['7,5', true, 8], ['99,6', true, 100],
  ['101', false], ['150', false], ['-5', false], ['abc', false], ['N/A', false], ['7 5', true, 75], ['1e2', false], ['100,5', false]
];
for (const [entrada, valido, valor] of casos) {
  test(`normalizarNotaCien(${JSON.stringify(entrada)})`, () => {
    const r = normalizarNotaCien(entrada);
    assert.equal(r.valido, valido);
    if (valido) assert.equal(r.valor, valor);
  });
}
test('75,5 ya NO se convierte en 100 (error anterior)', () => {
  assert.notEqual(normalizarNotaCien('75,5').valor, 100);
  assert.equal(normalizarNotaCien('75,5').valor, 76);
});

// ---------------- Promedio de área y divisor ----------------
test('PA: promedio de los trimestres con notas; un trimestre sin nota cuenta como 0 si ya hay más trimestres', () => {
  assert.equal(calcularPA(60, 70, '', 2), 65);
  assert.equal(calcularPA(60, 70, '', 3), 43);        // 130 / 3
  assert.equal(calcularPA(50, '', '', 1), 50);
  assert.equal(calcularPA(0, '', '', 1), 0);
  assert.equal(calcularPA('', '', '', 3), '');
  assert.equal(calcularPA(51, 52, 53, 3), 52);
});

function escenarioAsesoria() {
  const T = tablasBase();
  T.AsesorAreas = [
    { ID_AREA_ASESOR: 'A1', ID_CURSO: 'k1', NOMBRE: 'MATEMÁTICA', SIGLA: 'MAT', ORDEN: 1 },
    { ID_AREA_ASESOR: 'A2', ID_CURSO: 'k1', NOMBRE: 'COMUNICACIÓN', SIGLA: 'LCO', ORDEN: 2 }
  ];
  T.AsesorNotas = [
    { ID_EST: 'e1', ID_AREA_ASESOR: 'A1', T1: 60, T2: 70, T3: '' },
    { ID_EST: 'e1', ID_AREA_ASESOR: 'A2', T1: 80, T2: 90, T3: '' },
    { ID_EST: 'e2', ID_AREA_ASESOR: 'A1', T1: 40, T2: 50, T3: '' },
    { ID_EST: 'e3', ID_AREA_ASESOR: 'A1', T1: 10, T2: 10, T3: 99 }       // retirado: no debe influir
  ];
  return dbDesdeTablas(T);
}

test('divisor: el último trimestre con alguna nota (sin contar retirados ni otras áreas)', () => {
  const db = escenarioAsesoria();
  const areas = obtenerAreasOrdenadas(db, 'k1');
  assert.equal(obtenerDivisorTrimestresCurso(db, 'k1', areas), 2);
  db.asesorNotas.push({ ID_EST: 'e2', ID_AREA_ASESOR: 'A2', T1: '', T2: '', T3: 55 });
  assert.equal(obtenerDivisorTrimestresCurso(db, 'k1', areas), 3);
});

test('centralizador: PA por área calculados a mano, retirado excluido', () => {
  const db = escenarioAsesoria();
  const d = calcularDatosCentralizador(db, 'c1', 'k1');
  assert.equal(d.divisorTrimestres, 2);
  const pa = (est, area) => d.filas.find(f => f.estudiante.ID_EST === est).porArea[area].pa;
  assert.equal(pa('e1', 'A1'), 65);
  assert.equal(pa('e1', 'A2'), 85);
  assert.equal(pa('e2', 'A1'), 45);
  assert.ok(!d.filas.some(f => f.estudiante.ID_EST === 'e3'));
});

test('cuando aparece el primer 3T, solo cambia el divisor del área correspondiente', () => {
  const db = escenarioAsesoria();
  const antes = calcularDatosCentralizador(db, 'c1', 'k1');
  assert.equal(antes.filas.find(f => f.estudiante.ID_EST === 'e1').porArea.A1.pa, 65);
  db.asesorNotas.find(n => n.ID_EST === 'e2' && n.ID_AREA_ASESOR === 'A1').T3 = 80;     // se escribe el 3T de OTRO estudiante
  const despues = calcularDatosCentralizador(db, 'c1', 'k1');
  assert.equal(despues.divisorTrimestres, 3);
  assert.equal(despues.divisoresPorArea.A2, 2);
  assert.equal(despues.filas.find(f => f.estudiante.ID_EST === 'e1').porArea.A2.pa, 85);
  assert.equal(despues.filas.find(f => f.estudiante.ID_EST === 'e1').porArea.A1.pa, 43);   // (60 + 70 + 0)/3
  assert.equal(despues.filas.find(f => f.estudiante.ID_EST === 'e2').porArea.A1.pa, 57);      // (40 + 50 + 80) / 3 = 56,67 → 57
});

// ---------------- Importar desde la sábana ----------------
function dbSabana() {
  const db = escenarioAsesoria();
  db.asesorNotas = [];                       // el área empieza vacía
  return db;
}

test('importar: llena solo celdas vacías de periodos con notas; un periodo sin notas no trae ceros', () => {
  const db = dbSabana();
  const resumen = calcularResumenAnualCurso(db, 'c1', 'k1');
  const p = proponerImportacionSabana(db, 'A1', resumen);
  // periodos con notas en la sábana de prueba: 1.º y 2.º (el 3.º está vacío)
  const porEst = (id) => p.llenar.filter(x => x.idEst === id).map(x => `${x.trimestre}=${x.valor}`).sort();
  assert.deepEqual(porEst('e1'), ['T1=84', 'T2=10']);
  assert.deepEqual(porEst('e2'), ['T1=60', 'T2=5']);
  assert.ok(!p.llenar.some(x => x.trimestre === 'T3'), 'el 3.º periodo no tiene notas: no se importa');
  assert.equal(p.distintas.length, 0);
});

test('importar: un 0 real de un periodo con notas SÍ se importa (no se pierde como celda vacía)', () => {
  const db = dbSabana();
  const resumen = calcularResumenAnualCurso(db, 'c1', 'k1');
  const e4 = proponerImportacionSabana(db, 'A1', resumen).llenar.filter(x => x.idEst === 'e4');
  assert.deepEqual(e4.map(x => [x.trimestre, x.valor]).sort(), [['T1', 0], ['T2', 0]]);
});

test('importar: lo escrito a mano se detecta como "distinta" y no se pisa salvo que se confirme', () => {
  const db = dbSabana();
  db.asesorNotas = [
    { ID_EST: 'e1', ID_AREA_ASESOR: 'A1', T1: 77, T2: '', T3: 55 },     // T1 distinta; T3 escrita a mano (sábana sin 3.º)
    { ID_EST: 'e2', ID_AREA_ASESOR: 'A1', T1: 60, T2: '', T3: '' }      // T1 igual
  ];
  const resumen = calcularResumenAnualCurso(db, 'c1', 'k1');
  const p = proponerImportacionSabana(db, 'A1', resumen);
  assert.deepEqual(p.distintas.map(x => [x.idEst, x.trimestre, x.actual, x.valor]), [['e1', 'T1', 77, 84]]);
  assert.equal(p.iguales, 1);
  assert.ok(!p.llenar.some(x => x.idEst === 'e1' && x.trimestre === 'T1'));
  assert.ok(!p.distintas.concat(p.llenar).some(x => x.trimestre === 'T3'), 'el T3 escrito a mano no se toca');
});

test('importar: avisa cuántos periodos de más tiene el colegio (Asesoría maneja 3)', () => {
  const db = dbSabana();
  db.periodos.push({ ID_PERIODO: 'p4', ID_COLEGIO: 'c1', NOMBRE: '4TO', FECHA_INICIO: '2027-12-16', FECHA_FIN: '2027-12-31' });
  const resumen = calcularResumenAnualCurso(db, 'c1', 'k1');
  assert.equal(proponerImportacionSabana(db, 'A1', resumen).periodosIgnorados, 1);
});

test('importar: los periodos se toman en orden cronológico aunque estén desordenados en la base', () => {
  const db = dbSabana();
  db.periodos.reverse();                                           // p3, p2, p1
  const resumen = calcularResumenAnualCurso(db, 'c1', 'k1');
  const e1 = proponerImportacionSabana(db, 'A1', resumen).llenar.filter(x => x.idEst === 'e1').map(x => `${x.trimestre}=${x.valor}`).sort();
  assert.deepEqual(e1, ['T1=84', 'T2=10']);
});
