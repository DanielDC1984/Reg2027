// Boletín de las familias: detalle solo del periodo en desarrollo, resto resumido, y coincidencia con los módulos del docente.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase, dbDesdeTablas } from './helpers/datos.mjs';

const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); } };
const { calcularAsistenciaPeriodo, calcularRendimientoPeriodo } = await import('../js/calculos.js');
const { indicePeriodoDetalle, agruparConducta, prepararVistaFicha, textoResumenConducta } = await import('../js/ficha.js');

const plano = (x) => JSON.parse(JSON.stringify(x));      // los objetos del servidor simulado vienen de otro "mundo" de JavaScript

// Curso con asistencia irregular a propósito: e2 sin marca en algunas clases; e4 sin marcas.
function datos() {
  const T = tablasBase();
  const d = (n) => `2027-03-${String(n).padStart(2, '0')}`;
  T.Asistencia = [
    { ID_EST: 'e1', ID_CURSO: 'k1', FECHA: d(1), ESTADO: 'P' }, { ID_EST: 'e1', ID_CURSO: 'k1', FECHA: d(2), ESTADO: 'P' }, { ID_EST: 'e1', ID_CURSO: 'k1', FECHA: d(3), ESTADO: 'R' },
    { ID_EST: 'e2', ID_CURSO: 'k1', FECHA: d(1), ESTADO: 'F' },                                           // e2: sin marca en 2 y 3
    { ID_EST: 'e5', ID_CURSO: 'k1', FECHA: d(1), ESTADO: 'P' }, { ID_EST: 'e5', ID_CURSO: 'k1', FECHA: d(2), ESTADO: 'L' }, { ID_EST: 'e5', ID_CURSO: 'k1', FECHA: d(3), ESTADO: 'F' },
    { ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-06-10', ESTADO: 'P' }                                      // una clase del 2.º trimestre
  ];
  T.Comportamiento = [
    { ID_COMP: 'c1', ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-03-05', TIPO: 'MÉRITO', DETALLE: 'Ayudó a un compañero' },
    { ID_COMP: 'c2', ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-03-20', TIPO: 'LLAMADA DE ATENCIÓN', DETALLE: 'Uso del celular' },
    { ID_COMP: 'c3', ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-03-21', TIPO: 'MÉRITO', DETALLE: 'Participación' },
    { ID_COMP: 'c4', ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-06-12', TIPO: 'LLAMADA DE ATENCIÓN', DETALLE: 'Tarea sin hacer' },
    { ID_COMP: 'c5', ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-01-05', TIPO: 'MÉRITO', DETALLE: 'Antes de iniciar los periodos' }
  ];
  return T;
}
const ficha = (ahora, id = 'e1') => {
  const T = datos();
  const s = crearServidor({ tablas: T, propiedades: { PIN_DOCENTE: 'Prueba-Docente-27', PORTAL_CONFIG: JSON.stringify({portalActivo:true,mostrarConducta:true}) }, ahora });
  return { s, T, ficha: plano(s.ctx.construirFichaServidor(s.ss, T.Estudiantes.find(e => e.ID_EST === id)).ficha) };
};

// ---------- Asistencia: misma regla que el módulo del docente ----------
test('asistencia por periodo: clases = fechas distintas del curso; sin marca cuenta como no asistida', () => {
  const T = datos();
  const p1 = T.Periodos[0];
  const e1 = calcularAsistenciaPeriodo(T.Asistencia, 'k1', 'e1', p1);
  assert.deepEqual({ t: e1.totalDias, p: e1.p, r: e1.r, sr: e1.sinRegistro, pct: e1.pct }, { t: 3, p: 2, r: 1, sr: 0, pct: 100 });
  const e2 = calcularAsistenciaPeriodo(T.Asistencia, 'k1', 'e2', p1);
  assert.deepEqual({ t: e2.totalDias, f: e2.f, sr: e2.sinRegistro, pct: e2.pct }, { t: 3, f: 1, sr: 2, pct: 0 });
  const e4 = calcularAsistenciaPeriodo(T.Asistencia, 'k1', 'e4', p1);
  assert.deepEqual({ p: e4.p, sr: e4.sinRegistro, pct: e4.pct }, { p: 0, sr: 3, pct: 0 });
  const e5 = calcularAsistenciaPeriodo(T.Asistencia, 'k1', 'e5', p1);
  assert.equal(e5.pct, 67);                                                    // (P + L) / 3
  assert.equal(calcularAsistenciaPeriodo(T.Asistencia, 'k1', 'e1', T.Periodos[2]).pct, 100);   // 3er trimestre: sin clases → 100 %
});

test('la familia ve EXACTAMENTE la asistencia del módulo (todos los estudiantes y periodos)', () => {
  const T = datos();
  const s = crearServidor({ tablas: T, ahora: '2027-03-10' });
  for (const est of T.Estudiantes.filter(e => e.ESTADO !== 'RETIRADO')) {
    const f = s.ctx.construirFichaServidor(s.ss, est).ficha;
    f.boletinPeriodos.forEach((b, i) => {
      const m = calcularAsistenciaPeriodo(T.Asistencia, 'k1', est.ID_EST, T.Periodos[i]);
      const a = b.asistenciaPeriodo;
      assert.deepEqual([a.totalDias, a.p, a.f, a.r, a.l, a.sinRegistro, a.pct], [m.totalDias, m.p, m.f, m.r, m.l, m.sinRegistro, m.pct], `${est.ID_EST} ${b.periodo}`);
    });
  }
});

test('el porcentaje anual de la ficha es la suma de los periodos', () => {
  const { ficha: f } = ficha('2027-03-10');
  const total = f.boletinPeriodos.reduce((a, b) => a + b.asistenciaPeriodo.totalDias, 0);
  const asistio = f.boletinPeriodos.reduce((a, b) => a + b.asistenciaPeriodo.p + b.asistenciaPeriodo.r + b.asistenciaPeriodo.l, 0);
  assert.equal(f.asistencia.totalDias, total);
  assert.equal(f.asistencia.pctAsistencia, Math.round((asistio / total) * 100));
});

// ---------- Qué periodo se detalla ----------
const periodosEjemplo = [
  { idPeriodo: 'p1', periodo: '1T', fechaInicio: '2027-02-01', fechaFin: '2027-04-30' },
  { idPeriodo: 'p2', periodo: '2T', fechaInicio: '2027-05-01', fechaFin: '2027-08-31' },
  { idPeriodo: 'p3', periodo: '3T', fechaInicio: '2027-09-01', fechaFin: '2027-12-15' }
];
for (const [hoy, esperado] of [['2027-03-10', 0], ['2027-06-15', 1], ['2027-12-15', 2], ['2027-04-30', 0], ['2028-01-20', 2], ['2027-01-10', 0], ['2027-08-31', 1]]) {
  test(`periodo con detalle el ${hoy}: índice ${esperado} (cliente y servidor coinciden)`, () => {
    assert.equal(indicePeriodoDetalle(periodosEjemplo, hoy), esperado);
    const s = crearServidor({ tablas: datos() });
    assert.equal(s.ctx.indicePeriodoDetalleServidor(periodosEjemplo, hoy), esperado);
  });
}
test('sin periodos no hay nada que detallar', () => {
  assert.equal(indicePeriodoDetalle([], '2027-03-10'), -1);
});

// ---------- Lo que recibe la familia ----------
test('el 1er trimestre en desarrollo: se detalla; los demás llegan sin actividades ni fechas', () => {
  const { ficha: f } = ficha('2027-03-10');
  assert.deepEqual(f.boletinPeriodos.map(b => b.detalle), [true, false, false]);
  const p1 = f.boletinPeriodos[0], p2 = f.boletinPeriodos[1];
  assert.ok(p1.dimensiones.some(d => d.actividades.length > 0));
  assert.ok(p1.asistenciaPeriodo.fechas.length > 0);
  assert.ok(p2.dimensiones.every(d => d.actividades.length === 0));
  assert.equal(p2.actividadesExtra.length, 0);
  assert.equal(p2.asistenciaPeriodo.fechas.length, 0);
  assert.equal(p2.notaFinal, 10);                       // pero su nota y su % siguen ahí
  assert.ok(p2.dimensiones.length > 0);
});

test('cuando corre el 2.º trimestre, el 1.º pasa a resumen (también en el servidor, no solo en pantalla)', () => {
  const { ficha: f } = ficha('2027-06-15');
  assert.deepEqual(f.boletinPeriodos.map(b => b.detalle), [false, true, false]);
  assert.ok(f.boletinPeriodos[0].dimensiones.every(d => d.actividades.length === 0));
  assert.equal(f.boletinPeriodos[0].asistenciaPeriodo.fechas.length, 0);
  assert.ok(f.boletinPeriodos[0].asistenciaPeriodo.totalDias > 0);                       // el resumen se conserva
  const texto = JSON.stringify(f).toUpperCase();     // el servidor envía los títulos en mayúsculas
  assert.ok(!texto.includes('PUNTUALIDAD') && !texto.includes('EXAMEN 1'), 'los títulos de actividades del 1.º no deben viajar a la familia');
  assert.ok(texto.includes('CONDUCTA 2T'), 'el detalle del periodo en desarrollo sí debe estar');
});

test('conducta: detalle del periodo en desarrollo y solo conteos de los demás', () => {
  const { ficha: f } = ficha('2027-03-10');
  assert.deepEqual(f.comportamiento.map(c => c.ID_COMP).sort(), ['c1', 'c2', 'c3']);
  assert.equal(f.resumenConducta.porPeriodo.length, 1);
  const r = f.resumenConducta.porPeriodo[0];
  assert.deepEqual([r.periodo, r.total], ['2DO TRIMESTRE', 1]);
  assert.equal(r.tipos[0].tipo, 'LLAMADA DE ATENCIÓN');
  assert.equal(f.resumenConducta.fuera, 1);             // c5: antes de iniciar los periodos
  assert.ok(!JSON.stringify(f).includes('Tarea sin hacer'), 'el texto de la conducta de otros periodos no debe viajar');
  assert.ok(JSON.stringify(f).includes('Uso del celular'), 'el detalle del periodo en desarrollo sí debe estar');
});

test('si el colegio oculta la conducta, no llega ni el resumen', () => {
  const T = datos();
  const s = crearServidor({ tablas: T, propiedades: { PIN_DOCENTE: 'Prueba-Docente-27', PORTAL_CONFIG: JSON.stringify({portalActivo:true,mostrarConducta:true}) }, ahora: '2027-03-10' });
  const token = s.llamar({ action: 'iniciarSesion', pin: 'Prueba-Docente-27' }).token;
  s.llamar({ action: 'guardarConfigPortal', token, portalActivo: true, mostrarConducta: false });
  const f = plano(s.ctx.construirFichaServidor(s.ss, T.Estudiantes[0]).ficha);
  assert.deepEqual(f.comportamiento, []);
  assert.equal(f.resumenConducta, null);
  assert.equal(f.conductaOculta, true);
});

test('notas: lo que ve la familia sigue siendo lo mismo que en la Sábana', () => {
  const T = datos();
  const db = dbDesdeTablas(T);
  const s = crearServidor({ tablas: T, ahora: '2027-03-10' });
  for (const est of T.Estudiantes.filter(e => e.ESTADO !== 'RETIRADO')) {
    const f = s.ctx.construirFichaServidor(s.ss, est).ficha;
    f.boletinPeriodos.forEach(b => {
      const cuaderno = calcularRendimientoPeriodo(db, 'c1', 'k1', b.idPeriodo).resultadosEstudiantes.find(r => r.estudiante.ID_EST === est.ID_EST).notaFinalPeriodo;
      assert.equal(b.notaFinal, cuaderno);
    });
  }
});

// ---------- Cliente: agrupar conducta y vista ----------
test('agruparConducta del cliente reparte igual que el servidor', () => {
  const T = datos();
  const s = crearServidor({ tablas: T, ahora: '2027-03-10' });
  const completa = plano(s.ctx.construirFichaServidor(s.ss, T.Estudiantes[0]).ficha);
  const periodos = completa.boletinPeriodos;
  const cli = agruparConducta(T.Comportamiento, periodos, 0);
  const srv = plano(s.ctx.agruparConductaServidor(T.Comportamiento, periodos, 0));
  assert.deepEqual(cli.detalle.map(c => c.ID_COMP), srv.detalle.map(c => c.ID_COMP));
  assert.equal(cli.fuera, srv.fuera);
  assert.deepEqual(cli.porPeriodo.map(r => [r.periodo, r.total]), srv.porPeriodo.map(r => [r.periodo, r.total]));
});

test('prepararVistaFicha: la ficha del servidor se muestra tal cual; "completo" detalla todo (solo docente)', () => {
  const { ficha: f } = ficha('2027-03-10');
  const v = prepararVistaFicha(f);
  assert.deepEqual(v.periodos.map(p => p.mostrarDetalle), [true, false, false]);
  assert.equal(v.conductaDetalle.length, 3);
  assert.equal(v.conductaResumen.length, 1);
  const vc = prepararVistaFicha({ ...f, resumenConducta: undefined, comportamiento: datos().Comportamiento }, { completo: true });
  assert.ok(vc.periodos.every(p => p.mostrarDetalle));
  assert.equal(vc.conductaDetalle.length, 5);
});

test('prepararVistaFicha con ficha local (trae todo): reduce igual que el servidor', () => {
  const T = datos();
  const s = crearServidor({ tablas: T, ahora: '2027-06-15' });
  const base = plano(s.ctx.construirFichaServidor(s.ss, T.Estudiantes[0]).ficha);
  const local = { ...base, comportamiento: T.Comportamiento, resumenConducta: undefined,
    boletinPeriodos: base.boletinPeriodos.map(b => ({ ...b, detalle: undefined })) };
  const v = prepararVistaFicha(local, { hoy: '2027-06-15' });
  assert.deepEqual(v.periodos.map(p => p.mostrarDetalle), [false, true, false]);
  assert.deepEqual(v.conductaDetalle.map(c => c.ID_COMP), ['c4']);
});

test('texto del resumen de conducta', () => {
  assert.equal(textoResumenConducta({ total: 2, tipos: [{ tipo: 'MÉRITO', n: 1 }, { tipo: 'LLAMADA', n: 1 }] }), '2 registros: MÉRITO ×1 · LLAMADA ×1');
  assert.equal(textoResumenConducta({ total: 1, tipos: [{ tipo: 'MÉRITO', n: 1 }] }), '1 registro: MÉRITO ×1');
});
