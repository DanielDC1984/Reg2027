import test from 'node:test';
import assert from 'node:assert/strict';
import {crearServidor} from './helpers/servidor-falso.mjs';
import {tablasBase} from './helpers/datos.mjs';
import {crearGestorVistas} from '../js/gestor-vistas.js';
import {particionarDB,huellasPartes} from '../js/sync-incremental.js';
import {obtenerDiagnosticoSync,textoDiagnosticoSync} from '../js/diagnostico-sync.js';

const PIN='Docente-Prueba-2027';
function preparar(T=tablasBase()){
 const s=crearServidor({tablas:T,propiedades:{PIN_DOCENTE:PIN},ahora:'2027-06-15'});
 const token=s.llamar({action:'iniciarSesion',pin:PIN}).token;
 return {s,token,enviar:(action,data={})=>s.llamar({action,token,...data})};
}
const cuenta=(s,k)=>s.drive.llamadas.filter(x=>x===k).length;

test('sincronización consulta una vez el inventario, identifica cada hoja una vez y lee cada tabla en un rango',()=>{
 const {s,enviar}=preparar(); s.drive.llamadas.length=0;
 const r=enviar('obtenerTodo',{medicionSync:true});
 assert.ok(r.ok);assert.equal(r.modoSync,'completa');
 assert.equal(cuenta(s,'getSheets'),1);
 assert.equal(cuenta(s,'getName'),17);
 assert.equal(cuenta(s,'getDataRange'),14);
 assert.equal(cuenta(s,'getLastColumn'),0);
 assert.equal(cuenta(s,'getLastRow'),17);
 assert.equal(r.medicionSync.version,1);assert.ok(r.medicionSync.lecturaMs>=0);assert.ok(r.medicionSync.comparacionMs>=0);
});

test('las hojas renombradas se redescubren en la petición siguiente, incluso con nombres históricos',()=>{
 const {s,enviar}=preparar();
 const h=s.hojas.find(x=>x.nombre==='7_CALIFICACIONES');
 assert.ok(enviar('obtenerTodo').db.calificaciones.length);
 h.nombre='LEGADO_CALIFICACIONES';
 h.m[1][2]=3;
 const r=enviar('obtenerTodo');assert.equal(r.db.calificaciones[0].NOTA,3);
 h.nombre='7_CALIFICACIONES';
 h.m[1][2]=6;
 assert.equal(enviar('obtenerTodo').db.calificaciones[0].NOTA,6);
});

test('una hoja faltante y una hoja vacía se inicializan y los siguientes comandos conservan sus datos',()=>{
 const {s,enviar}=preparar();
 const i=s.hojas.findIndex(x=>x.nombre==='14_ASESOR_NOTAS');s.hojas.splice(i,1);
 const aux=s.hojas.find(x=>x.nombre==='11_AUX_NOTAS');aux.m=[];
 const r=enviar('obtenerTodo');assert.ok(r.ok);assert.deepEqual(r.db.asesorNotas,[]);assert.deepEqual(r.db.auxNotas,[]);
 assert.equal(s.hojas.filter(x=>x.nombre==='14_ASESOR_NOTAS').length,1);assert.equal(aux.m[0][0],'ID_EST');
 assert.ok(enviar('obtenerTodo').ok);
});

test('se conservan columnas extra, celdas 0 y fechas Date; las fechas repetidas se formatean una sola vez por solicitud',()=>{
 const {s,enviar}=preparar();
 const h=s.hojas.find(x=>x.nombre==='8_ASISTENCIA');
 h.m[0].push('EXTRA');h.m.splice(1);
 const fecha=new Date('2026-12-31T23:30:00-04:00');
 for(let i=0;i<100;i++) h.m.push(['e'+i,'k1',new Date(fecha),'P',0,i===1?'Ñ':'']);
 h.m.splice(20,0,['','','','','','']);
 s.drive.llamadas.length=0;
 const r=enviar('obtenerTodo');
 assert.equal(r.db.asistencia.length,100);
 assert.equal(r.db.asistencia[1].EXTRA,'Ñ');
 assert.equal(r.db.asistencia[0].ACTUALIZADO,0);
 assert.ok(r.db.asistencia.every(x=>x.FECHA==='2026-12-31'));
 assert.equal(cuenta(s,'formatDate'),1);
 h.m[1][2]=new Date('2027-01-01T09:00:00-04:00');
 s.drive.llamadas.length=0;
 const nueva=enviar('obtenerTodo');
 assert.equal(nueva.db.asistencia[0].FECHA,'2027-01-01');
 assert.equal(cuenta(s,'formatDate'),2);
});

test('una edición de nota sigue validando referencias, mantiene conflicto y reutiliza el índice de hojas',()=>{
 const {s,enviar}=preparar();
 s.drive.llamadas.length=0;
 const r=enviar('guardarCalificacionesLote',{notas:[{ID_EST:'e1',ID_ACT:'a1',NOTA:5}]});
 assert.ok(r.ok,r.error);assert.equal(cuenta(s,'getSheets'),1);assert.equal(cuenta(s,'getName'),17);
 const conflict=enviar('guardarCalificacionesLote',{notas:[{ID_EST:'e1',ID_ACT:'a1',NOTA:8,BASE:'vieja'}]});
 assert.equal(conflict.conflictos.length,1);
 assert.equal(s.tabla('Calificaciones').find(x=>x.ID_EST==='e1'&&x.ID_ACT==='a1').NOTA,5);
 const invalid=enviar('guardarCalificacionesLote',{notas:[{ID_EST:'inexistente',ID_ACT:'a1',NOTA:5}]});
 assert.equal(invalid.ok,false);
});

test('diagnóstico de servidor sólo para sesión válida y a petición; protocolo F3 sin medición intacto',async()=>{
 const {s,enviar}=preparar();
 const sin=enviar('obtenerTodo');assert.equal(sin.medicionSync,undefined);
 const huellas=await huellasPartes(particionarDB(sin.db));
 const delta=enviar('obtenerTodo',{syncDelta:{version:1,revision:sin.revisionDatos,huellas},medicionSync:true});
 assert.ok(delta.ok);assert.equal(delta.medicionSync.version,1);
 assert.equal(s.llamar({action:'obtenerTodo',medicionSync:true}).medicionSync,undefined);
});

test('gestor inicializa sólo al entrar y recalcula al regresar con los datos actuales',()=>{
 const llamadas=[];let valor=1;
 const vista=nombre=>({iniciar:()=>llamadas.push([nombre,'inicio',valor]),refrescar:()=>llamadas.push([nombre,'refresh',valor])});
 const g=crearGestorVistas({inicio:vista('inicio'),notas:vista('notas'),administracion:vista('admin')});
 g.mostrar('inicio');valor=2;g.mostrar('inicio');g.mostrar('notas');valor=3;g.mostrar('inicio');g.mostrar('notas');
 assert.deepEqual(llamadas,[['inicio','inicio',1],['inicio','refresh',2],['notas','inicio',2],['inicio','refresh',3],['notas','refresh',3]]);
});
test('gestor no marca una inicialización fallida como exitosa',()=>{
 let intentos=0,refrescos=0;
 const g=crearGestorVistas({notas:{iniciar:()=>{if(++intentos===1)throw Error('fallo');},refrescar:()=>refrescos++}});
 assert.throws(()=>g.mostrar('notas'));g.mostrar('notas');g.mostrar('notas');
 assert.equal(intentos,2);assert.equal(refrescos,1);
});

const disco=new Map();globalThis.localStorage={getItem:k=>disco.get(k)??null,setItem:(k,v)=>disco.set(k,String(v)),removeItem:k=>disco.delete(k)};
globalThis.window=new EventTarget();globalThis.CustomEvent=class extends Event{constructor(t,o){super(t);this.detail=o?.detail;}};
let online=true;Object.defineProperty(globalThis,'navigator',{value:{get onLine(){return online;}},configurable:true});
const api=await import('../js/api.js'),storage=await import('../js/storage.js');
let contexto, bytes, requests, interceptar;
async function conexion(){
 disco.clear();online=true;contexto=preparar();bytes=0;requests=0;interceptar=null;
 globalThis.fetch=async(_url,op)=>{
  const c=JSON.parse(op.body);
  let r=contexto.s.llamar(c);
  if(interceptar)r=interceptar(c,r);
  const txt=JSON.stringify(r);bytes+=Buffer.byteLength(txt);requests++;
  return {text:async()=>txt,json:async()=>r};
 };
 storage.guardarToken(contexto.token);
 assert.ok((await api.sincronizarTodoDesdeNube()).ok);
 bytes=0;requests=0;
}

test('diagnóstico de cliente registra modo real, bytes JSON, solicitudes y no contiene contenido privado',async()=>{
 await conexion();const r=await api.sincronizarTodoDesdeNube();
 const d=obtenerDiagnosticoSync();assert.equal(d.bytes,bytes);assert.equal(d.solicitudes,requests);assert.ok(d.duracionMs>=0);
 assert.equal(d.modo,r.modoSync==='incremental'?'Incremental':'Completa');assert.equal(d.estado,'sin cambios');
 assert.match(textoDiagnosticoSync(),/JSON recibido/);
 assert.ok(!JSON.stringify(d).includes(contexto.token));assert.equal('db' in d,false);assert.equal('huellas' in d,false);
});
test('diagnóstico registra recuperación completa solicitada',async()=>{
 await conexion();const r=await api.sincronizarTodoDesdeNube({forzarCompleta:true});assert.equal(r.modoSync,'completa');
 assert.equal(obtenerDiagnosticoSync().modo,'Completa');assert.equal(obtenerDiagnosticoSync().bloques,null);
});
test('diagnóstico offline y fallo de red no muestran descargas exitosas',async()=>{
 await conexion();online=false;
 await api.sincronizarTodoDesdeNube();assert.equal(obtenerDiagnosticoSync().estado,'sin conexión');assert.equal(obtenerDiagnosticoSync().bytes,null);
 online=true;globalThis.fetch=async()=>{throw Error('red caída');};
 await assert.rejects(api.sincronizarTodoDesdeNube());assert.equal(obtenerDiagnosticoSync().estado,'no confirmada');assert.equal(obtenerDiagnosticoSync().bytes,null);
});

test('diagnóstico de petición diferida no afirma haber cambiado la base',async()=>{
 await conexion();
 globalThis.document={activeElement:{matches:()=>true}};
 try{
  const r=await api.sincronizarTodoDesdeNube({protegerEdicion:true});assert.ok(r.diferida);
  assert.equal(obtenerDiagnosticoSync().estado,'diferida');assert.equal(obtenerDiagnosticoSync().bloques,null);
 }finally{delete globalThis.document;}
});

test('diagnóstico suma ambas descargas al recuperar una respuesta incremental defectuosa',async()=>{
 // Una base grande fuerza delta en la segunda sincronización.
 const T=tablasBase();
 for(let i=0;i<160;i++)T.Calificaciones.push({ID_EST:'x'+i,ID_ACT:'a1',NOTA:3,ACTUALIZADO:i+1});
 await conexion();
 contexto=preparar(T);storage.guardarToken(contexto.token);
 await api.sincronizarTodoDesdeNube({forzarCompleta:true});bytes=0;requests=0;
 interceptar=(c,r)=>c.syncDelta?{...r,modoSync:'incremental',huellas:{},partes:{}}:r;
 const r=await api.sincronizarTodoDesdeNube();assert.equal(r.modoSync,'completa');
 assert.equal(obtenerDiagnosticoSync().solicitudes,2);assert.equal(obtenerDiagnosticoSync().bytes,bytes);
});
