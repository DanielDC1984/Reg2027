// Diagnóstico sólo en memoria de esta sesión; no guarda filas, PIN, token, URL ni huellas.
let ultimo=null;
const reloj=()=>globalThis.performance?.now?.()??Date.now();
const ms=n=>Math.max(0,Math.round(n));
const numero=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;

export function iniciarMedicionSync(){
  const inicio=reloj();
  let solicitudes=0, recibidas=0, bytes=0, redMs=0, lecturaMs=0, comparacionMs=0, muestrasServidor=0, bytesConocidos=true;
  return {
    solicitud(){ solicitudes++; },
    recibir({tamano,duracion,servidor}){
      recibidas++;
      if(numero(tamano)===null) bytesConocidos=false; else bytes+=tamano;
      redMs+=numero(duracion)??0;
      if(servidor?.version===1&&numero(servidor.lecturaMs)!==null&&numero(servidor.comparacionMs)!==null){
        lecturaMs+=servidor.lecturaMs;comparacionMs+=servidor.comparacionMs;muestrasServidor++;
      }
    },
    terminar(resp={}){
      // No presentar una descarga diferida como si se hubiera aplicado a la copia local.
      const estado=resp.ok?(resp.diferida?'diferida':resp.sinCambios?'sin cambios':'actualizada'):(resp.offline?'sin conexión':'no confirmada');
      const modo=resp.modoSync==='incremental'?'Incremental':resp.modoSync==='completa'?'Completa':resp.ok?'Completa (servidor anterior)':'No confirmado';
      ultimo=Object.freeze({
        fecha:Date.now(),estado,modo,solicitudes,bytes:solicitudes&&recibidas===solicitudes&&bytesConocidos?bytes:null,
        duracionMs:ms(reloj()-inicio),redMs:ms(redMs),
        lecturaMs:muestrasServidor===solicitudes&&solicitudes?ms(lecturaMs):null,
        comparacionMs:muestrasServidor===solicitudes&&solicitudes?ms(comparacionMs):null,
        bloques:resp.ok&&resp.modoSync==='incremental'&&!resp.diferida?numero(resp.bloquesActualizados):null
      });
      if(typeof window!=='undefined') window.dispatchEvent(new CustomEvent('diagnostico-sync'));
    }
  };
}
export function obtenerDiagnosticoSync(){return ultimo;}
export function textoDiagnosticoSync(d=ultimo){
  if(!d)return 'Todavía no hay mediciones en esta sesión.';
  const fecha=new Date(d.fecha).toLocaleTimeString('es-BO',{timeZone:'America/La_Paz',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const segundos=n=>(n/1000).toLocaleString('es-BO',{minimumFractionDigits:2,maximumFractionDigits:2})+' s';
  const lineas=[
    d.modo+' · '+d.estado+' · '+fecha,
    'Duración sync: '+segundos(d.duracionMs)+' · Solicitudes de descarga: '+d.solicitudes
  ];
  if(d.bytes!==null) lineas.push('JSON recibido: '+(d.bytes/1024).toLocaleString('es-BO',{maximumFractionDigits:2})+' KiB (sin compresión; no incluye el envío).');
  if(d.bloques!==null) lineas.push('Bloques o tablas modificados: '+d.bloques);
  if(d.lecturaMs!==null) lineas.push('Servidor: lectura '+segundos(d.lecturaMs)+' · Huellas y comparación '+segundos(d.comparacionMs));
  return lineas.join('\n');
}
