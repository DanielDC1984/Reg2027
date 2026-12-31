import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase, dbDesdeTablas } from './helpers/datos.mjs';
import { analizarRespaldo } from '../js/respaldo.js';

const clon = (o) => JSON.parse(JSON.stringify(o));
const nuevo = () => crearServidor({ tablas: tablasBase(), propiedades: { PIN_DOCENTE: 'Prueba-Docente-27' } });
const conSesion = (s) => s.llamar({ action: 'iniciarSesion', pin: 'Prueba-Docente-27' }).token;
const restaurar = (s, token, db) => s.llamar({ action: 'restaurarRespaldo', token, db, revisionDatos:s.props.get('REVISION_DATOS_F2') || '' });
const respaldoDe = () => dbDesdeTablas(clon(tablasBase()));
const TABLAS = ['Colegios','Periodos','Dimensiones','Cursos','Estudiantes','Actividades','Calificaciones','Asistencia','Comportamiento','AuxGrupos','AuxNotas','AsesorAreas','AsesorNotas'];
const foto = (s) => Object.fromEntries(TABLAS.map(k => [k, s.tabla(k)]));

test('restaurar reemplaza los datos, crea copia previa y no toca los informes (QR)', () => {
  const s = nuevo();
  const token = conSesion(s);
  s.llamar({action:'guardarConfigPortal',token,portalActivo:true,mostrarConducta:true});
  const codigoFamilia=s.llamar({action:'generarCodigoFamilia',token,idEst:'e1'}).codigo;
  const qr = s.llamar({ action: 'emitirInforme', ci: '1111', codigoFamilia });
  assert.ok(qr.ok);

  // Respaldo "antiguo": sin el estudiante e5 ni sus notas, y con otra nota para e1.
  const db = respaldoDe();
  db.estudiantes = db.estudiantes.filter(e => e.ID_EST !== 'e5');
  db.calificaciones = db.calificaciones.filter(n => n.ID_EST !== 'e5');
  db.calificaciones.find(n => n.ID_EST === 'e1' && n.ID_ACT === 'a1').NOTA = 5;

  const r = restaurar(s, token, db);
  assert.ok(r.ok, r.error);
  assert.equal(s.tabla('Estudiantes').length, 4);
  assert.ok(!s.tabla('Calificaciones').some(n => n.ID_EST === 'e5'));
  assert.equal(s.tabla('Calificaciones').find(n => n.ID_EST === 'e1' && n.ID_ACT === 'a1').NOTA, 5);
  assert.equal(s.drive.copias.length, 1);
  assert.match(s.drive.copias[0], /previo a restaurar/);
  assert.ok(r.copiaPrevia.nombre);
  assert.equal(s.tabla('Informes').length, 1);                       // el registro del QR sigue ahí
  assert.ok(s.llamar({ action: 'verificarInforme', cod: qr.cod }).ok);
});

test('ida y vuelta: exportar desde un servidor y restaurar en otro deja los datos idénticos', () => {
  const origen = nuevo();
  const tOrigen = conSesion(origen);
  const exportado = origen.llamar({ action: 'obtenerTodo', token: tOrigen }).db;

  const destino = crearServidor({ propiedades: { PIN_DOCENTE: 'Prueba-Docente-27' } });   // Sheet vacío
  const r = restaurar(destino, conSesion(destino), exportado);
  assert.ok(r.ok, r.error);
  assert.deepEqual(foto(destino), foto(origen));
});

test('si la copia previa en Drive falla, NO se restaura nada', () => {
  const s = nuevo();
  const token = conSesion(s);
  const antes = foto(s);
  s.drive.driveFalla = true;
  const db = respaldoDe();
  db.estudiantes = [];
  const r = restaurar(s, token, db);
  assert.equal(r.ok, false);
  assert.match(r.error, /No se restauró nada/);
  assert.deepEqual(foto(s), antes);
});

test('sin sesión no se puede restaurar', () => {
  const s = nuevo();
  const antes = foto(s);
  const r = restaurar(s, '', respaldoDe());
  assert.equal(r.sesionInvalida, true);
  assert.deepEqual(foto(s), antes);
  assert.equal(s.drive.copias.length, 0);
});

const rechazos = [
  ['falta una tabla obligatoria', db => { delete db.estudiantes; }, /estudiantes/],
  ['una tabla no es una lista', db => { db.cursos = 'x'; }, /cursos/],
  ['una fila sin identificador', db => { db.estudiantes[0].ID_EST = ''; }, /falta ID_EST/],
  ['un estudiante repetido', db => { db.estudiantes.push({ ...db.estudiantes[0] }); }, /repetido/],
  ['un curso repetido', db => { db.cursos.push({ ...db.cursos[0] }); }, /repetido/],
  ['una fila que no es objeto', db => { db.periodos.push(5); }, /inválida/]
];
for (const [nombre, estropear, patron] of rechazos) {
  test(`respaldo inválido (${nombre}): se rechaza y no cambia nada ni se hace copia`, () => {
    const s = nuevo();
    const token = conSesion(s);
    const antes = foto(s);
    const db = respaldoDe();
    estropear(db);
    const r = restaurar(s, token, db);
    assert.equal(r.ok, false);
    assert.match(r.error, patron);
    assert.deepEqual(foto(s), antes);
    assert.equal(s.drive.copias.length, 0);
  });
}

test('notas/asistencia repetidas se unifican (gana la última) en vez de bloquear la restauración', () => {
  const s = nuevo();
  const token = conSesion(s);
  const db = respaldoDe();
  db.auxGrupos = [{ ID_GRUPO: 'g1', ID_CURSO: 'k1', ID_PERIODO: 'p1', TITULO: 'G', TIPO_CALCULO: 'SUMA',
    SUBCRITERIOS_JSON: JSON.stringify([{ id: 'SUB_1', titulo: 'S' }]) }];
  db.auxNotas = [
    { ID_EST: 'e1', ID_SUB: 'SUB_1', NOTA: 3 },
    { ID_EST: 'e1', ID_SUB: 'SUB_1', NOTA: 8 },   // repetida: debe quedar esta
    { ID_EST: 'e2', ID_SUB: 'SUB_1', NOTA: 5 }
  ];
  db.calificaciones.push({ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 1 }); // repite la de e1/a1 (que valía 9)
  const r = restaurar(s, token, db);
  assert.ok(r.ok, r.error);
  assert.equal(r.unificados.AuxNotas, 1);
  assert.equal(r.unificados.Calificaciones, 1);
  const aux = s.tabla('AuxNotas');
  assert.equal(aux.length, 2);
  assert.equal(aux.find(n => n.ID_EST === 'e1').NOTA, 8);
  assert.equal(s.tabla('Calificaciones').find(n => n.ID_EST === 'e1' && n.ID_ACT === 'a1').NOTA, 1);
  assert.equal(s.tabla('Calificaciones').filter(n => n.ID_EST === 'e1' && n.ID_ACT === 'a1').length, 1);
});

test('registros huérfanos (de borrados antiguos) se omiten y se informan', () => {
  const s = nuevo();
  const token = conSesion(s);
  const db = respaldoDe();
  db.calificaciones.push({ ID_EST: 'fantasma', ID_ACT: 'a1', NOTA: 10 });
  db.calificaciones.push({ ID_EST: 'e1', ID_ACT: 'actividadBorrada', NOTA: 10 });
  const r = restaurar(s, token, db);
  assert.ok(r.ok);
  assert.equal(r.descartados.Calificaciones, 2);
  assert.equal(s.tabla('Calificaciones').length, tablasBase().Calificaciones.length);
});

test('un respaldo anterior a la asesoría (sin esas tablas) deja la asesoría vacía sin fallar', () => {
  const s = nuevo();
  const token = conSesion(s);
  const db = respaldoDe();
  delete db.asesorAreas; delete db.asesorNotas; delete db.auxGrupos; delete db.auxNotas;
  assert.ok(restaurar(s, token, db).ok);
  assert.equal(s.tabla('AsesorAreas').length, 0);
});

test('restaurar un respaldo más chico deja la hoja sin filas sobrantes', () => {
  const s = nuevo();
  const token = conSesion(s);
  const db = respaldoDe();
  db.estudiantes = db.estudiantes.slice(0, 1);
  db.calificaciones = db.calificaciones.filter(n => n.ID_EST === db.estudiantes[0].ID_EST);
  assert.ok(restaurar(s, token, db).ok);
  assert.equal(s.tabla('Estudiantes').length, 1);
  assert.equal(s.llamar({ action: 'obtenerTodo', token }).db.estudiantes.length, 1);
});

// ---------------- Cliente: lectura del archivo ----------------
test('cliente: acepta el formato de la app y la base "plana", y cuenta las filas', () => {
  const db = respaldoDe();
  const actual = { estudiantes: [1, 2], calificaciones: [] };
  const a = analizarRespaldo(JSON.stringify({ version: 1, generado: '2026-12-16T10:00:00Z', db }), actual);
  assert.ok(a.ok);
  assert.equal(a.resumen.find(r => r.clave === 'estudiantes').enRespaldo, 5);
  assert.equal(a.resumen.find(r => r.clave === 'estudiantes').actual, 2);
  assert.equal(a.generado, '2026-12-16T10:00:00Z');
  assert.ok(analizarRespaldo(JSON.stringify(db), actual).ok);
});

test('cliente: rechaza archivos que no son un respaldo', () => {
  assert.equal(analizarRespaldo('esto no es json', {}).ok, false);
  assert.equal(analizarRespaldo('[1,2,3]', {}).ok, false);
  assert.equal(analizarRespaldo('null', {}).ok, false);
  assert.equal(analizarRespaldo(JSON.stringify({ colegios: [] }), {}).ok, false);
  const malo = respaldoDe(); malo.cursos = {};
  assert.match(analizarRespaldo(JSON.stringify(malo), {}).error, /cursos/);
});

test('limpiarDuplicados: unifica repetidos directamente en el Sheet y no toca lo demás', () => {
  const T = tablasBase();
  T.AuxNotas = [
    { ID_EST: 'e1', ID_SUB: 'SUB_1', NOTA: 3 },
    { ID_EST: 'e1', ID_SUB: 'SUB_1', NOTA: 8 },
    { ID_EST: 'e2', ID_SUB: 'SUB_1', NOTA: 5 }
  ];
  T.Calificaciones.push({ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 2 });
  const s = crearServidor({ tablas: T });
  const antesEst = s.tabla('Estudiantes');
  const r = s.ctx.unificarDuplicadosEnHojas(s.ss);
  assert.deepEqual({ ...r.unificados }, { Calificaciones: 1, AuxNotas: 1 });
  assert.equal(s.tabla('AuxNotas').find(n => n.ID_EST === 'e1').NOTA, 8);
  assert.equal(s.tabla('Calificaciones').filter(n => n.ID_EST === 'e1' && n.ID_ACT === 'a1').length, 1);
  assert.deepEqual(s.tabla('Estudiantes'), antesEst);
  // segunda vez: nada que hacer
  assert.deepEqual({ ...s.ctx.unificarDuplicadosEnHojas(s.ss).unificados }, {});
});

test('un respaldo viejo de asesoría (sin T4) se restaura sin problema, y uno con T4 conserva el 4.º periodo', () => {
  const s = nuevo();
  const token = conSesion(s);
  const viejo = respaldoDe();
  viejo.asesorAreas = [{ ID_AREA_ASESOR: 'A1', ID_CURSO: 'k1', NOMBRE: 'MAT', SIGLA: 'MAT', ORDEN: 1 }];
  viejo.asesorNotas = [{ ID_EST: 'e1', ID_AREA_ASESOR: 'A1', T1: 60, T2: 70, T3: 80 }];
  assert.ok(restaurar(s, token, viejo).ok);
  assert.equal(Number(s.tabla('AsesorNotas')[0].T3), 80);
  const nuevoResp = respaldoDe();
  nuevoResp.asesorAreas = viejo.asesorAreas;
  nuevoResp.asesorNotas = [{ ID_EST: 'e1', ID_AREA_ASESOR: 'A1', T1: 60, T2: 70, T3: 80, T4: 90 }];
  assert.ok(restaurar(s, token, nuevoResp).ok);
  assert.equal(Number(s.tabla('AsesorNotas')[0].T4), 90);
});
