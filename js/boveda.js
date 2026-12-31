// Bóveda local cifrada: PBKDF2-SHA256 (600k iteraciones) + AES-256-GCM.
// La clave de cifrado solo existe en memoria de la sesión docente.
const ITERACIONES = 600000;
const AAD = new TextEncoder().encode('reg-pedagogico-boveda-v2');
const codificador = new TextEncoder();
const decodificador = new TextDecoder();
export const BOVEDA_ID = 'boveda_cifrada_v2';

export async function derivarClaveBoveda(frase, sal) {
  if (!globalThis.crypto?.subtle) throw new Error('El cifrado requiere HTTPS y Web Crypto.');
  const base = await crypto.subtle.importKey('raw', codificador.encode(String(frase)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name:'PBKDF2', salt:sal, iterations:ITERACIONES, hash:'SHA-256' },
    base, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']);
}

export async function cifrarBoveda(mapa, clave, sal) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = await crypto.subtle.encrypt({ name:'AES-GCM', iv, additionalData:AAD }, clave,
    codificador.encode(JSON.stringify([...mapa])));
  return { version:2, sal, iv, cifrado };
}

export async function nuevaBoveda(mapa, frase) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const clave = await derivarClaveBoveda(frase, sal);
  const registro = await cifrarBoveda(mapa, clave, sal);
  return { clave, registro };
}

export async function descifrarBoveda(registro, frase) {
  if (registro?.version !== 2 || registro.sal?.byteLength !== 16 || registro.iv?.byteLength !== 12) throw new Error('Formato de bóveda no reconocido.');
  const clave = await derivarClaveBoveda(frase, registro.sal);
  const plano = await crypto.subtle.decrypt({ name:'AES-GCM', iv:registro.iv, additionalData:AAD }, clave, registro.cifrado);
  const pares = JSON.parse(decodificador.decode(plano));
  if (!Array.isArray(pares) || pares.some(p => !Array.isArray(p) || p.length !== 2 || typeof p[0] !== 'string' || typeof p[1] !== 'string')) throw new Error('Bóveda inválida.');
  return { clave, mapa:new Map(pares) };
}
