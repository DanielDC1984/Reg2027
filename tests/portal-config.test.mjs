import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { tablasBase } from './helpers/datos.mjs';

const nuevo = () => {
  const T = tablasBase();
  T.Comportamiento = [
    { ID_COMP: 'x1', ID_EST: 'e1', ID_CURSO: 'k1', FECHA: '2027-03-02', TIPO: 'LLAMADA DE ATENCIÓN', DETALLE: 'Habló en clase' }
  ];
  const s = crearServidor({ tablas: T, propiedades: { PIN_DOCENTE: '7777' } });
  s.token = s.llamar({ action: 'iniciarSesion', pin: '7777' }).token;
  s.enviar = (action, extra) => s.llamar({ action, token: s.token, ...extra });
  return s;
};
const familia = (s) => s.llamar({ action: 'consultarPortalEstudiante', ci: '1111', fechaNac: '2012-05-10' });

test('por defecto el portal está activo y muestra la conducta (igual que antes)', () => {
  const s = nuevo();
  assert.deepEqual({ ...s.enviar('obtenerConfigPortal').config }, { portalActivo: true, mostrarConducta: true });
  const r = familia(s);
  assert.ok(r.ok);
  assert.equal(r.ficha.comportamiento.length, 1);
  assert.equal(r.ficha.conductaOculta, false);
});

test('ocultar la conducta: las familias ya no la reciben y se les indica por qué', () => {
  const s = nuevo();
  assert.ok(s.enviar('guardarConfigPortal', { portalActivo: true, mostrarConducta: false }).ok);
  const r = familia(s);
  assert.ok(r.ok);
  assert.equal(r.ficha.comportamiento.length, 0);
  assert.equal(r.ficha.conductaOculta, true);
  assert.ok(r.ficha.boletinPeriodos.length > 0);          // lo demás sigue igual
  // el docente sigue viendo todo en su propia app (los datos no se borran)
  assert.equal(s.tabla('Comportamiento').length, 1);
});

test('desactivar el portal bloquea consulta y emisión de informes en línea, sin contar como intento fallido', () => {
  const s = nuevo();
  s.enviar('guardarConfigPortal', { portalActivo: false, mostrarConducta: true });
  for (let i = 0; i < 7; i++) {
    const r = familia(s);
    assert.equal(r.ok, false);
    assert.match(r.error, /desactivada/);
  }
  assert.equal(s.llamar({ action: 'emitirInforme', ci: '1111', fechaNac: '2012-05-10' }).ok, false);
  // al reactivar, la familia entra normal (no quedó bloqueada por intentos)
  s.enviar('guardarConfigPortal', { portalActivo: true, mostrarConducta: true });
  assert.ok(familia(s).ok);
});

test('con el portal desactivado, la verificación de QR de informes ya entregados sigue funcionando', () => {
  const s = nuevo();
  const emitido = s.llamar({ action: 'emitirInforme', ci: '1111', fechaNac: '2012-05-10' });
  s.enviar('guardarConfigPortal', { portalActivo: false, mostrarConducta: true });
  assert.ok(s.llamar({ action: 'verificarInforme', cod: emitido.cod }).ok);
});

test('solo el docente con sesión puede leer o cambiar la configuración', () => {
  const s = nuevo();
  assert.equal(s.llamar({ action: 'guardarConfigPortal', portalActivo: false }).sesionInvalida, true);
  assert.equal(s.llamar({ action: 'obtenerConfigPortal' }).sesionInvalida, true);
  assert.ok(familia(s).ok);                                // nada cambió
});

test('valores raros no desactivan por accidente: solo "false" explícito desactiva', () => {
  const s = nuevo();
  s.enviar('guardarConfigPortal', { portalActivo: 'false', mostrarConducta: undefined });
  const c = s.enviar('obtenerConfigPortal').config;
  assert.equal(c.portalActivo, false);
  assert.equal(c.mostrarConducta, true);
});
