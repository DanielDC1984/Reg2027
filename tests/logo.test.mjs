import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: k => { mem.delete(k); }
};
const { calcularDimensionesLogo, dibujarLogoPDF, procesarArchivoLogo } = await import('../js/logo.js');
const storage = await import('../js/storage.js');

test('dimensiones: respeta la proporción y los límites', () => {
  assert.deepEqual(calcularDimensionesLogo(200, 100, 10, 40), { w: 20, h: 10 });   // 2:1
  const ancho = calcularDimensionesLogo(1000, 100, 10, 24);                        // muy ancho: se limita el ancho
  assert.equal(ancho.w, 24);
  assert.ok(Math.abs(ancho.h - 2.4) < 1e-9);
  assert.deepEqual(calcularDimensionesLogo(0, 100, 10, 24), { w: 0, h: 0 });
});

test('sin logo guardado no se dibuja nada ni falla', () => {
  const llamadas = [];
  const doc = { addImage: (...a) => llamadas.push(a) };
  assert.equal(dibujarLogoPDF(doc, 5, 5, 8), 0);
  assert.equal(llamadas.length, 0);
});

test('con logo guardado se estampa en la posición pedida y devuelve el ancho usado', () => {
  storage.guardarLogo({ dataUrl: 'data:image/png;base64,AAAA', ancho: 200, alto: 100, formato: 'PNG' });
  const llamadas = [];
  const doc = { addImage: (...a) => llamadas.push(a) };
  const w = dibujarLogoPDF(doc, 9, 3.6, 10);
  assert.equal(w, 20);
  assert.equal(llamadas.length, 1);
  const [datos, formato, x, y, ancho, alto] = llamadas[0];
  assert.equal(datos, 'data:image/png;base64,AAAA');
  assert.equal(formato, 'PNG');
  assert.deepEqual([x, y, ancho, alto], [9, 3.6, 20, 10]);
});

test('si el PDF rechaza la imagen, la exportación continúa (no lanza error)', () => {
  const doc = { addImage: () => { throw new Error('imagen inválida'); } };
  assert.equal(dibujarLogoPDF(doc, 0, 0, 10), 0);
});

test('quitar el logo deja los PDF sin logo', () => {
  storage.borrarLogo();
  assert.equal(storage.obtenerLogo(), null);
  assert.equal(dibujarLogoPDF({ addImage() { throw new Error('no debería llamarse'); } }, 0, 0, 10), 0);
});

test('solo se aceptan imágenes PNG, JPG o WEBP', async () => {
  await assert.rejects(() => procesarArchivoLogo({ type: 'application/pdf', size: 10 }), /PNG, JPG o WEBP/);
  await assert.rejects(() => procesarArchivoLogo({ type: 'image/png', size: 9 * 1024 * 1024 }), /8 MB/);
  await assert.rejects(() => procesarArchivoLogo(null), /PNG, JPG o WEBP/);
});
