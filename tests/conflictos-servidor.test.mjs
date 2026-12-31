import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase } from './helpers/datos.mjs';

const nuevo = () => {
  const T=tablasBase();
  T.AsesorAreas=[{ID_AREA_ASESOR:'ar1',ID_CURSO:'k1',NOMBRE:'MAT',SIGLA:'MAT',ORDEN:1}];
  T.AuxGrupos=[
    {ID_GRUPO:'g1',ID_CURSO:'k1',ID_PERIODO:'p1',TITULO:'Rúbrica',TIPO_CALCULO:'SUMA',SUBCRITERIOS_JSON:JSON.stringify([{id:'SUB_1',titulo:'S'}])},
    {ID_GRUPO:'gX',ID_CURSO:'k1',ID_PERIODO:'p1',TITULO:'A',TIPO_CALCULO:'SUMA',SUBCRITERIOS_JSON:JSON.stringify([{id:'SUB_A',titulo:'A'}])},
    {ID_GRUPO:'gY',ID_CURSO:'k1',ID_PERIODO:'p1',TITULO:'B',TIPO_CALCULO:'SUMA',SUBCRITERIOS_JSON:JSON.stringify([{id:'SUB_B',titulo:'B'}])}
  ];
  const s = crearServidor({ tablas: T, propiedades: { PIN_DOCENTE: 'Prueba-Docente-27' }, ahora:'2027-06-15' });
  s.token = s.llamar({ action: 'iniciarSesion', pin: 'Prueba-Docente-27' }).token;
  s.enviar = (action, extra) => s.llamar({ action, token: s.token, ...extra });
  return s;
};
const nota = (s, est, act) => s.tabla('Calificaciones').find(n => n.ID_EST === est && n.ID_ACT === act);
const K = (est, act) => `${est}__${act}`;

test('guardar sin BASE (compatibilidad) escribe, sella ACTUALIZADO y devuelve la versión', () => {
  const s = nuevo();
  const r = s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e2', ID_ACT: 'a3', NOTA: 77 }] });
  assert.ok(r.ok);
  assert.equal(r.conflictos.length, 0);
  assert.equal(nota(s, 'e2', 'a3').NOTA, 77);
  assert.ok(Number(nota(s, 'e2', 'a3').ACTUALIZADO) > 0);
  assert.equal(r.versiones[K('e2', 'a3')], String(nota(s, 'e2', 'a3').ACTUALIZADO));
});

test('con la BASE correcta se guarda y la versión cambia', () => {
  const s = nuevo();
  const v1 = s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 5, BASE: '' }] });
  assert.equal(v1.conflictos.length, 0);                       // fila antigua sin versión: BASE '' coincide
  const ver1 = v1.versiones[K('e1', 'a1')];
  const v2 = s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 6, BASE: ver1 }] });
  assert.equal(v2.conflictos.length, 0);
  assert.equal(nota(s, 'e1', 'a1').NOTA, 6);
  assert.notEqual(v2.versiones[K('e1', 'a1')], ver1);
});

test('BASE vieja + valor distinto = conflicto: no se sobrescribe y se informa ambos valores', () => {
  const s = nuevo();
  const dispositivoA = s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 5, BASE: '' }] });
  const verA = dispositivoA.versiones[K('e1', 'a1')];
  // El dispositivo B todavía cree que la versión es ''
  const b = s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 8, BASE: '' }] });
  assert.ok(b.ok);
  assert.equal(b.conflictos.length, 1);
  const c = b.conflictos[0];
  assert.equal(c.tabla, 'Calificaciones');
  assert.deepEqual({ ...c.clave }, { ID_EST: 'e1', ID_ACT: 'a1' });
  assert.equal(Number(c.servidor.NOTA), 5);
  assert.equal(Number(c.cliente.NOTA), 8);
  assert.equal(c.actualizadoServidor, verA);
  assert.equal(nota(s, 'e1', 'a1').NOTA, 5);                   // sigue el valor del dispositivo A
});

test('BASE vieja pero el MISMO valor: no es conflicto', () => {
  const s = nuevo();
  s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 5, BASE: '' }] });
  const r = s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: '5', BASE: '' }] });
  assert.equal(r.conflictos.length, 0);
  assert.equal(nota(s, 'e1', 'a1').NOTA, 5);
});

test('resolver "conservar la mía": reenviar con la versión del servidor sí se aplica', () => {
  const s = nuevo();
  s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 5, BASE: '' }] });
  const conf = s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 8, BASE: '' }] }).conflictos[0];
  const r = s.enviar('guardarCalificacionesLote', { notas: [{ ...conf.clave, NOTA: conf.cliente.NOTA, BASE: conf.actualizadoServidor }] });
  assert.equal(r.conflictos.length, 0);
  assert.equal(nota(s, 'e1', 'a1').NOTA, 8);
});

test('borrar una nota con versión vieja y valor distinto también es conflicto; con la versión correcta borra', () => {
  const s = nuevo();
  const ver = s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 5, BASE: '' }] }).versiones[K('e1', 'a1')];
  const malo = s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: '', BASE: '' }] });
  assert.equal(malo.conflictos.length, 1);
  assert.equal(nota(s, 'e1', 'a1').NOTA, 5);
  const bueno = s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: '', BASE: ver }] });
  assert.equal(bueno.conflictos.length, 0);
  assert.equal(nota(s, 'e1', 'a1'), undefined);
});

test('lote mixto: lo que no choca se guarda y lo que choca se devuelve', () => {
  const s = nuevo();
  s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 5, BASE: '' }] });
  const r = s.enviar('guardarCalificacionesLote', { notas: [
    { ID_EST: 'e1', ID_ACT: 'a1', NOTA: 9, BASE: '' },        // choca
    { ID_EST: 'e2', ID_ACT: 'a3', NOTA: 61, BASE: '' }         // nueva: se guarda
  ] });
  assert.equal(r.conflictos.length, 1);
  assert.equal(nota(s, 'e2', 'a3').NOTA, 61);
  assert.equal(nota(s, 'e1', 'a1').NOTA, 5);
});

test('asistencia: la fecha se compara normalizada y también detecta conflictos', () => {
  const s = nuevo();
  const a = s.enviar('guardarAsistenciaLote', { registros: [{ ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-03-01', ESTADO: 'P', BASE: '' }] });
  assert.equal(a.conflictos.length, 0);
  const b = s.enviar('guardarAsistenciaLote', { registros: [{ ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-03-01', ESTADO: 'F', BASE: '' }] });
  assert.equal(b.conflictos.length, 1);
  assert.equal(b.conflictos[0].servidor.ESTADO, 'P');
  assert.equal(s.tabla('Asistencia').length, 1);
  const ok = s.enviar('guardarAsistenciaLote', { registros: [{ ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-03-01', ESTADO: 'F', BASE: a.versiones['e1__k1__2027-03-01'] }] });
  assert.equal(ok.conflictos.length, 0);
  assert.equal(s.tabla('Asistencia')[0].ESTADO, 'F');
});

test('notas de asesoría (3 trimestres) y notas auxiliares usan el mismo control', () => {
  const s = nuevo();
  s.enviar('guardarAsesorNotasLote', { notas: [{ ID_EST: 'e1', ID_AREA_ASESOR: 'ar1', T1: 60, T2: '', T3: '', BASE: '' }] });
  const c = s.enviar('guardarAsesorNotasLote', { notas: [{ ID_EST: 'e1', ID_AREA_ASESOR: 'ar1', T1: 70, T2: 80, T3: '', BASE: '' }] });
  assert.equal(c.conflictos.length, 1);
  assert.equal(Number(c.conflictos[0].servidor.T1), 60);
  assert.equal(Number(s.tabla('AsesorNotas')[0].T1), 60);

  s.enviar('guardarAuxNotasLote', { notas: [{ ID_EST: 'e1', ID_SUB: 'SUB_1', NOTA: 4, BASE: '' }] });
  const d = s.enviar('guardarAuxNotasLote', { notas: [{ ID_EST: 'e1', ID_SUB: 'SUB_1', NOTA: 9, BASE: '' }] });
  assert.equal(d.conflictos.length, 1);
});

test('borrar un grupo auxiliar mantiene alineadas las versiones de las notas que quedan', () => {
  const s = nuevo();
  s.enviar('guardarAuxNotasLote', { notas: [
    { ID_EST: 'e1', ID_SUB: 'SUB_A', NOTA: 4 }, { ID_EST: 'e2', ID_SUB: 'SUB_B', NOTA: 6 }
  ] });
  const antes = s.tabla('AuxNotas').find(n => n.ID_SUB === 'SUB_B');
  s.enviar('eliminarAuxGrupo', { id: 'gX', subIds: ['SUB_A'] });
  const despues = s.tabla('AuxNotas');
  assert.equal(despues.length, 1);
  assert.equal(despues[0].ID_SUB, 'SUB_B');
  assert.equal(Number(despues[0].NOTA), 6);
  assert.equal(String(despues[0].ACTUALIZADO), String(antes.ACTUALIZADO));
});

test('la sincronización entrega ACTUALIZADO de cada nota al cliente', () => {
  const s = nuevo();
  s.enviar('guardarCalificacionesLote', { notas: [{ ID_EST: 'e2', ID_ACT: 'a3', NOTA: 70 }] });
  const fila = s.enviar('obtenerTodo').db.calificaciones.find(n => n.ID_EST === 'e2' && n.ID_ACT === 'a3');
  assert.ok(Number(fila.ACTUALIZADO) > 0);
});

test('asesoría con 4 periodos (bimestral): el 4.º se guarda y también detecta conflictos', () => {
  const s = nuevo();
  s.enviar('guardarAsesorNotasLote', { notas: [{ ID_EST: 'e1', ID_AREA_ASESOR: 'ar1', T1: 60, T2: 61, T3: 62, T4: 63, BASE: '' }] });
  assert.equal(Number(s.tabla('AsesorNotas')[0].T4), 63);
  const c = s.enviar('guardarAsesorNotasLote', { notas: [{ ID_EST: 'e1', ID_AREA_ASESOR: 'ar1', T1: 60, T2: 61, T3: 62, T4: 90, BASE: '' }] });
  assert.equal(c.conflictos.length, 1);
  assert.equal(Number(c.conflictos[0].servidor.T4), 63);
  assert.equal(Number(c.conflictos[0].cliente.T4), 90);
  assert.equal(Number(s.tabla('AsesorNotas')[0].T4), 63);
});
