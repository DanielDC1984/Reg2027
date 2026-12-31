// Estado de sincronización sin ventanas modales. Los rechazos revisados se conservan en el historial.
export function resumirEstadoSync({ enLinea, sesionLocal, pendientes, rechazos }) {
  const cola = Number(pendientes) || 0;
  const porRevisar = (rechazos || []).filter(r => !r.revisado).length;
  const partes = [];
  if (!enLinea || sesionLocal) partes.push('Sin conexión');
  if (cola) partes.push(cola + (cola === 1 ? ' pendiente' : ' pendientes'));
  if (porRevisar) partes.push(porRevisar + ' por revisar');
  if (!partes.length) partes.push('Sincronizado');
  const tipo = porRevisar || !enLinea || sesionLocal ? 'aviso' : cola ? 'pendiente' : 'ok';
  return { tipo, texto: partes.join(' · '), porRevisar, cola };
}
