import test from 'node:test';
import assert from 'node:assert/strict';
process.env.TZ = 'America/La_Paz'; // UTC−4: aquí fallaba toISOString() de noche

const memoria = new Map();
globalThis.localStorage = {
  getItem: k => (memoria.has(k) ? memoria.get(k) : null),
  setItem: (k, v) => { memoria.set(k, String(v)); },
  removeItem: k => { memoria.delete(k); }
};

const { esc, fechaIsoLocal } = await import('../js/utils.js');
const { calcularPA } = await import('../js/asesoria-calculo.js');
const seg = await import('../js/seguridad.js');

test('esc neutraliza HTML y comillas', () => {
  assert.equal(esc('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(esc(`"a" 'b' & \`c\``), '&quot;a&quot; &#39;b&#39; &amp; &#96;c&#96;');
  assert.equal(esc(null), '');
  assert.equal(esc(0), '0');
});

test('fechaIsoLocal usa la hora local (a las 22:30 sigue siendo el mismo día)', () => {
  assert.equal(fechaIsoLocal(new Date(2027, 2, 4, 22, 30)), '2027-03-04');
  assert.equal(fechaIsoLocal(new Date(2027, 0, 1, 0, 5)), '2027-01-01');
});

test('calcularPA (asesoría): promedio según trimestres con notas del curso', () => {
  assert.equal(calcularPA(60, 70, '', 2), 65);
  assert.equal(calcularPA(60, 70, '', 3), 43);   // 130/3 = 43,33 → falta el 3T cuenta como 0
  assert.equal(calcularPA(50, '', '', 1), 50);
  assert.equal(calcularPA('', '', '', 3), '');
  assert.equal(calcularPA(51, 52, 53, 3), 52);
});

test('verificador local del PIN: acepta el correcto, rechaza el incorrecto y no guarda el PIN', async () => {
  assert.equal(seg.hayVerificadorPin(), false);
  await seg.guardarVerificadorPin('4321');
  assert.equal(seg.hayVerificadorPin(), true);
  assert.equal(await seg.verificarPinLocal('4321'), true);
  assert.equal(await seg.verificarPinLocal('1234'), false);
  assert.equal(await seg.verificarPinLocal(''), false);
  const guardado = [...memoria.values()].join('|');
  assert.ok(!guardado.includes('4321'), 'el PIN no debe aparecer en el almacenamiento');
});

test('año de gestión sugerido: desde octubre se prepara el año siguiente', async () => {
  const { anioSugerido } = await import('../js/utils.js');
  assert.equal(anioSugerido(new Date(2026, 8, 30)), 2026);   // septiembre
  assert.equal(anioSugerido(new Date(2026, 9, 1)), 2027);    // octubre
  assert.equal(anioSugerido(new Date(2026, 11, 19)), 2027);  // hoy
  assert.equal(anioSugerido(new Date(2027, 1, 10)), 2027);   // durante el año escolar
});
