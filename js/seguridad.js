// Verificación LOCAL del PIN (para entrar sin internet).
// Nunca se guarda el PIN: solo un derivado PBKDF2 con sal aleatoria.
const CLAVE_VERIFICADOR = 'reg_pedagogico_pinhash_v1';
const ITERACIONES = 150000;

const aHex = (buf) => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
const deHex = (hex) => new Uint8Array((hex.match(/../g) || []).map(h => parseInt(h, 16)));

async function derivar(pin, sal, iteraciones) {
  const material = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones }, material, 256
  );
  return aHex(bits);
}

export function hayVerificadorPin() {
  return Boolean(localStorage.getItem(CLAVE_VERIFICADOR));
}

export async function guardarVerificadorPin(pin) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivar(pin, sal, ITERACIONES);
  localStorage.setItem(CLAVE_VERIFICADOR, JSON.stringify({ sal: aHex(sal), hash, it: ITERACIONES }));
}

export async function verificarPinLocal(pin) {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_VERIFICADOR) || 'null');
    if (!guardado) return false;
    const hash = await derivar(pin, deHex(guardado.sal), guardado.it || ITERACIONES);
    if (hash.length !== guardado.hash.length) return false;
    let diff = 0;
    for (let i = 0; i < hash.length; i++) diff |= hash.charCodeAt(i) ^ guardado.hash.charCodeAt(i);
    return diff === 0;
  } catch {
    return false;
  }
}
