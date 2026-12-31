// Una fecha de asistencia es un día civil de Bolivia, no un instante UTC.
import { DIAS_SEMANA } from './config.js';

const formatoBolivia = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/La_Paz', year: 'numeric', month: '2-digit', day: '2-digit'
});
export function hoyAsistenciaBolivia(instante = new Date()) {
  const partes = Object.fromEntries(formatoBolivia.formatToParts(instante).map(p => [p.type,p.value]));
  return partes.year+'-'+partes.month+'-'+partes.day;
}
export function fechaAsistenciaValida(fecha) {
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = new Date(fecha+'T12:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===fecha;
}
export function permiteAsistencia(fecha, estado, instante = new Date()) {
  return fechaAsistenciaValida(fecha) && ['', 'P', 'F', 'R', 'L'].includes(estado) &&
    (estado === '' || fecha <= hoyAsistenciaBolivia(instante));
}
export function siguienteAsistencia(fecha, actual, instante = new Date()) {
  if (!fechaAsistenciaValida(fecha)) return null;
  if (fecha > hoyAsistenciaBolivia(instante)) return actual ? '' : null;
  const ciclo = ['', 'P', 'F', 'R', 'L'];
  return ciclo[(ciclo.indexOf(actual)+1)%ciclo.length];
}

export function obtenerFechasSemanaCurso(diasCursoStr, offsetSemanas = 0, instante = new Date()) {
  const indices = { LUN:1, MAR:2, MIE:3, JUE:4, VIE:5, SAB:6 };
  const dias = String(diasCursoStr || 'LUN,MIE,VIE').split(',').map(d=>d.trim()).filter(d=>indices[d]);
  // UTC sólo se usa para aritmética de calendario sobre el día civil ya determinado.
  const lunes = new Date(hoyAsistenciaBolivia(instante)+'T12:00:00Z');
  const dia = lunes.getUTCDay() || 7;
  lunes.setUTCDate(lunes.getUTCDate()-(dia-1)+offsetSemanas*7);
  return dias.map(codigo=>{
    const d = new Date(lunes);
    d.setUTCDate(lunes.getUTCDate()+indices[codigo]-1);
    const fecha=d.toISOString().slice(0,10);
    const nombre=DIAS_SEMANA.find(x=>x.id===codigo)?.label || codigo;
    return {codigo,label:(nombre+' '+fecha.slice(8,10)+'/'+fecha.slice(5,7)).toUpperCase(),fecha};
  });
}
