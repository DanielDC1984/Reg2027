// Validación común de notas, sin convertir texto inválido en borrado ni acotar silenciosamente.
export function validarEntradaNota(raw, max = 100, entero = false) {
  const texto=String(raw ?? '').trim().replace(',', '.');
  if (texto === '') return { valido:true, valor:'' };
  if (!/^\d+(\.\d+)?$/.test(texto)) return { valido:false, valor:'' };
  const n=Number(texto);
  if (!Number.isFinite(n) || !Number.isFinite(Number(max)) || n<0 || n>max) return {valido:false,valor:''};
  const valor=entero?Math.round(n):n;
  return valor<=max ? {valido:true,valor} : {valido:false,valor:''};
}
