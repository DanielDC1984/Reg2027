import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase } from './helpers/datos.mjs';

const nuevo = (props = { PIN_DOCENTE: '7777' }) => crearServidor({ tablas: tablasBase(), propiedades: props });

test('iniciarSesion con PIN correcto entrega un token y no hace falta enviar el PIN después', () => {
  const s = nuevo();
  const r = s.llamar({ action: 'iniciarSesion', pin: '7777' });
  assert.ok(r.ok && r.token && r.token.length >= 32);
  const sync = s.llamar({ action: 'obtenerTodo', token: r.token });
  assert.ok(sync.ok && sync.db);
});

test('sin token (aunque se envíe el PIN en cada petición) se rechaza', () => {
  const s = nuevo();
  const r = s.llamar({ action: 'obtenerTodo', pin: '7777' });
  assert.equal(r.ok, false);
  assert.equal(r.sesionInvalida, true);
});

test('un token inventado se rechaza', () => {
  const s = nuevo();
  const r = s.llamar({ action: 'guardarColegio', token: 'a'.repeat(64), payload: { ID_COLEGIO: 'x' } });
  assert.equal(r.sesionInvalida, true);
  assert.equal(s.tabla('Colegios').length, 1);
});

test('5 PIN incorrectos bloquean, incluso con el PIN correcto después', () => {
  const s = nuevo();
  for (let i = 0; i < 5; i++) assert.equal(s.llamar({ action: 'iniciarSesion', pin: '0000' }).ok, false);
  const r = s.llamar({ action: 'iniciarSesion', pin: '7777' });
  assert.equal(r.ok, false);
  assert.match(r.error, /Demasiados intentos/);
});

test('desbloquearPinDocente levanta el bloqueo', () => {
  const s = nuevo();
  for (let i = 0; i < 5; i++) s.llamar({ action: 'iniciarSesion', pin: '0000' });
  s.ctx.desbloquearPinDocente();
  assert.ok(s.llamar({ action: 'iniciarSesion', pin: '7777' }).ok);
});

test('cambiar el PIN invalida las sesiones de otros dispositivos y mantiene la actual', () => {
  const s = nuevo();
  const otro = s.llamar({ action: 'iniciarSesion', pin: '7777' }).token;
  const actual = s.llamar({ action: 'iniciarSesion', pin: '7777' }).token;
  const r = s.llamar({ action: 'cambiarPinDocente', token: actual, nuevoPin: '8888' });
  assert.ok(r.ok && r.token);
  assert.equal(s.llamar({ action: 'obtenerTodo', token: otro }).sesionInvalida, true);
  assert.equal(s.llamar({ action: 'obtenerTodo', token: actual }).sesionInvalida, true); // el token viejo ya no sirve
  assert.ok(s.llamar({ action: 'obtenerTodo', token: r.token }).ok);                       // el nuevo sí
  assert.equal(s.llamar({ action: 'iniciarSesion', pin: '7777' }).ok, false);
  assert.ok(s.llamar({ action: 'iniciarSesion', pin: '8888' }).ok);
});

test('cerrarSesion invalida el token', () => {
  const s = nuevo();
  const { token } = s.llamar({ action: 'iniciarSesion', pin: '7777' });
  assert.ok(s.llamar({ action: 'cerrarSesion', token }).ok);
  assert.equal(s.llamar({ action: 'obtenerTodo', token }).sesionInvalida, true);
});

test('sin PIN guardado se usa el PIN por defecto y se avisa', () => {
  const s = nuevo({});
  const r = s.llamar({ action: 'iniciarSesion', pin: '2026' });
  assert.ok(r.ok);
  assert.equal(r.pinPorDefecto, true);
});

test('restablecerPinPorDefecto vuelve a 2026 y cierra todas las sesiones', () => {
  const s = nuevo();
  const { token } = s.llamar({ action: 'iniciarSesion', pin: '7777' });
  s.ctx.restablecerPinPorDefecto();
  assert.equal(s.llamar({ action: 'obtenerTodo', token }).sesionInvalida, true);
  assert.ok(s.llamar({ action: 'iniciarSesion', pin: '2026' }).ok);
});

test('portal de familias: 5 intentos fallidos con un CI bloquean ese CI', () => {
  const s = nuevo();
  for (let i = 0; i < 5; i++) {
    const r = s.llamar({ action: 'consultarPortalEstudiante', ci: '1111', fechaNac: '2000-01-01' });
    assert.equal(r.ok, false);
  }
  const bloqueado = s.llamar({ action: 'consultarPortalEstudiante', ci: '1111', fechaNac: '2012-05-10' });
  assert.equal(bloqueado.ok, false);
  assert.match(bloqueado.error, /Demasiados intentos/);
  // otro CI no se ve afectado
  assert.ok(s.llamar({ action: 'consultarPortalEstudiante', ci: '2222', fechaNac: '2012-06-11' }).ok);
});

test('QR verificable: el código emitido se verifica y uno inventado no', () => {
  const s = nuevo();
  const emitido = s.llamar({ action: 'emitirInforme', ci: '1111', fechaNac: '2012-05-10' });
  assert.ok(emitido.ok && /^CP-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(emitido.cod));

  const v = s.llamar({ action: 'verificarInforme', cod: emitido.cod });
  assert.ok(v.ok);
  assert.equal(v.datos.e, 'PEREZ ANA');
  assert.equal(v.datos.p, 47);

  assert.equal(s.llamar({ action: 'verificarInforme', cod: 'CP-AAAA-BBBB-CCCC' }).ok, false);
  assert.equal(s.llamar({ action: 'verificarInforme', cod: 'inventado' }).ok, false);
});

test('el candado impide escrituras sin sesión: ningún dato cambia', () => {
  const s = nuevo();
  s.llamar({ action: 'eliminarEstudiante', id: 'e1' });
  s.llamar({ action: 'guardarCalificacionesLote', notas: [{ ID_EST: 'e1', ID_ACT: 'a1', NOTA: 1 }] });
  assert.equal(s.tabla('Estudiantes').length, 5);
  assert.equal(s.tabla('Calificaciones').find(n => n.ID_EST === 'e1' && n.ID_ACT === 'a1').NOTA, 9);
});
