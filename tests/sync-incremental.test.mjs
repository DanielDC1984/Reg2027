import test from 'node:test';
import assert from 'node:assert/strict';
import {crearServidor} from './helpers/servidor-falso.mjs';
import {tablasBase,dbDesdeTablas} from './helpers/datos.mjs';
import {particionarDB,huellasPartes,aplicarDelta,TABLAS_SYNC} from '../js/sync-incremental.js';

const PIN='Docente-Prueba-2027';
const grande=()=>{
 const T=tablasBase();
 // 4800 filas de notas sintéticas. Mantiene relaciones y rangos válidos.
 for(let e=0;e<100;e++) T.Estudiantes.push({...T.Estudiantes[0],ID_EST:'pruebaE'+e,CI:'CI'+e,APELLIDOS_NOMBRES:'ESTUDIANTE DE PRUEBA '+e});
 for(let a=0;a<48;a++) T.Actividades.push({...T.Actividades[0],ID_ACT:'pruebaA'+a,TITULO:'ACTIVIDAD DE PRUEBA '+a});
 for(let e=0;e<100;e++) for(let a=0;a<48;a++) T.Calificaciones.push({ID_EST:'pruebaE'+e,ID_ACT:'pruebaA'+a,NOTA:(e+a)%11,ACTUALIZADO:1798000000000+e*48+a});
 return T;
};
const preparar=(T=grande())=>{
 const s=crearServidor({tablas:T,propiedades:{PIN_DOCENTE:PIN},ahora:'2027-06-15'});
 const token=s.llamar({action:'iniciarSesion',pin:PIN}).token;
 const enviar=(action,data={})=>s.llamar({action,token,...data});
 return {s,token,enviar,T};
};
const nota=(ID_EST,ID_ACT,NOTA,BASE)=>({ID_EST,ID_ACT,NOTA,...(BASE===undefined?{}:{BASE})});
const bytes=x=>Buffer.byteLength(JSON.stringify(x),'utf8');
const obtenerPartes=async full=>{
 const partes=particionarDB(full.db);
 return {partes,huellas:await huellasPartes(partes)};
};
const pedirDelta=(enviar,full,huellas)=>enviar('obtenerTodo',{syncDelta:{version:1,revision:full.revisionDatos,huellas}});
const ordenadas=(filas,c=['ID_EST','ID_ACT'])=>[...filas].sort((a,b)=>c.map(k=>a[k]).join('|').localeCompare(c.map(k=>b[k]).join('|')));

test('primera sincronización: completa, autenticada y sin accesos familiares ni informes',()=>{
 const {s,enviar}=preparar();
 const full=enviar('obtenerTodo');
 assert.equal(full.modoSync,'completa');
 assert.deepEqual(Object.keys(full.db).sort(),[...TABLAS_SYNC].sort());
 assert.equal(full.db.calificaciones.length,4816);
 assert.ok(!('accesosFamilia' in full.db));
 assert.ok(!('informes' in full.db));
 assert.equal(s.llamar({action:'obtenerTodo',syncDelta:{version:1,revision:'',huellas:{}}}).sesionInvalida,true);
});
test('paridad SHA-256 cliente y servidor, incluida la ñ/Unicode; sin cambios no se envían filas',async()=>{
 const {enviar}=preparar();
 const full=enviar('obtenerTodo'),{partes,huellas}=await obtenerPartes(full);
 const r=pedirDelta(enviar,full,huellas);
 assert.equal(r.modoSync,'incremental');assert.deepEqual(r.partes,{});
 assert.deepEqual(r.huellas,huellas);
 assert.ok(bytes(r)<bytes(full)*.05);
 const aplicado=await aplicarDelta(r,full.db,partes,huellas,full.revisionDatos);
 assert.equal(aplicado.cambios,0);
 assert.deepEqual(aplicado.db,full.db);
});
test('edición de una nota: sólo un bloque transferido y una fila escrita; reconstrucción coincide con nube',async()=>{
 const {s,enviar}=preparar();
 const full=enviar('obtenerTodo'), {partes,huellas}=await obtenerPartes(full);
 s.drive.escrituras.length=0;
 const r=enviar('guardarCalificacionesLote',{notas:[nota('pruebaE50','pruebaA20',5)]});
 assert.ok(r.ok,r.error);
 const escr=s.drive.escrituras.filter(e=>e.hoja==='7_CALIFICACIONES');
 assert.equal(escr.length,1);assert.equal(escr[0].filas,1);
 const delta=pedirDelta(enviar,full,huellas);
 assert.equal(delta.modoSync,'incremental');assert.equal(Object.keys(delta.partes).length,1);
 assert.match(Object.keys(delta.partes)[0],/^calificaciones:/);
 assert.ok(bytes(delta)<bytes(full)*.12);
 const aplicado=await aplicarDelta(delta,full.db,partes,huellas,full.revisionDatos);
 const actual=enviar('obtenerTodo').db;
 assert.deepEqual(ordenadas(aplicado.db.calificaciones),ordenadas(actual.calificaciones));
 const recheck=pedirDelta(enviar,full,await huellasPartes(particionarDB(aplicado.db)));
 assert.deepEqual(recheck.partes,{});
});
test('escritura: no-op no escribe; inserciones consecutivas se anexan de una vez y borrado sigue compactando',()=>{
 const {s,enviar}=preparar();
 s.drive.escrituras.length=0;
 assert.ok(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',9)]}).ok);
 assert.equal(s.drive.escrituras.filter(x=>x.hoja==='7_CALIFICACIONES').length,0);
 const total=s.tabla('Calificaciones').length;
 assert.ok(enviar('guardarCalificacionesLote',{notas:[nota('e4','a1',5),nota('e4','a2',90)]}).ok);
 let writes=s.drive.escrituras.filter(x=>x.hoja==='7_CALIFICACIONES');
 assert.equal(writes.length,1);assert.equal(writes[0].fila,total+2);assert.equal(writes[0].filas,2);
 assert.equal(s.tabla('Calificaciones').length,total+2);
 const r=enviar('guardarCalificacionesLote',{notas:[nota('e4','a1','')]});
 assert.ok(r.ok);assert.equal(s.tabla('Calificaciones').length,total+1);
 const full=enviar('obtenerTodo');
 assert.ok(full.versionesBorradas['Calificaciones|e4__a1']);
 assert.equal(full.db.calificaciones.some(n=>n.ID_EST==='e4'&&n.ID_ACT==='a1'),false);
});
test('cambios directos y borrados manuales en hojas se detectan aunque ACTUALIZADO no cambie',async()=>{
 const {s,enviar}=preparar();
 const full=enviar('obtenerTodo'),{partes,huellas}=await obtenerPartes(full);
 const cal=s.hojas.find(h=>h.nombre==='7_CALIFICACIONES');
 cal.m[2][cal.m[0].indexOf('NOTA')]=99;
 cal.m.splice(3,1);
 s.hojas.find(h=>h.nombre==='5_ESTUDIANTES').m[1][3]='NOMBRE CORREGIDO';
 const delta=pedirDelta(enviar,full,huellas);
 assert.equal(delta.modoSync,'incremental');
 assert.ok(Object.hasOwn(delta.partes,'estudiantes'));
 const aplicado=await aplicarDelta(delta,full.db,partes,huellas,full.revisionDatos);
 const actual=enviar('obtenerTodo').db;
 assert.deepEqual(ordenadas(aplicado.db.calificaciones),ordenadas(actual.calificaciones));
 assert.deepEqual(aplicado.db.estudiantes,actual.estudiantes);
});
test('borrar la última nota de un bloque transmite array vacío; marcas de borrado conservadas',async()=>{
 const T=grande();T.AuxGrupos=[{ID_GRUPO:'g',ID_CURSO:'k1',ID_PERIODO:'p1',TITULO:'R',TIPO_CALCULO:'SUMA',SUBCRITERIOS_JSON:'[{"id":"sub","titulo":"S"}]'}];
 T.AuxNotas=[{ID_EST:'e1',ID_SUB:'sub',NOTA:8}];
 const {enviar}=preparar(T);const full=enviar('obtenerTodo'),{partes,huellas}=await obtenerPartes(full);
 const r=enviar('guardarAuxNotasLote',{notas:[{ID_EST:'e1',ID_SUB:'sub',NOTA:'',BASE:''}]});assert.ok(r.ok,r.error);
 const delta=pedirDelta(enviar,full,huellas);
 assert.equal(delta.modoSync,'incremental');assert.equal(Object.keys(delta.partes).length,1);
 assert.deepEqual(Object.values(delta.partes)[0],[]);
 assert.ok(delta.versionesBorradas['AuxNotas|e1__sub']);
 const d=await aplicarDelta(delta,full.db,partes,huellas,full.revisionDatos);
 assert.deepEqual(d.db.auxNotas,[]);
});
test('revisión de restauración distinta y solicitud incompleta fuerzan foto completa',async()=>{
 const {s,enviar}=preparar();
 const full=enviar('obtenerTodo'),{huellas}=await obtenerPartes(full);
 assert.equal(enviar('obtenerTodo',{syncDelta:{version:1,revision:'',huellas:{}}}).modoSync,'completa');
 s.props.set('REVISION_DATOS_F2','revisionNueva');
 const r=pedirDelta(enviar,full,huellas);
 assert.equal(r.modoSync,'completa');assert.equal(r.revisionDatos,'revisionNueva');
 assert.deepEqual(r.db,full.db);
});
test('huellas o bloques faltantes/manipulados no se aplican',async()=>{
 const {enviar}=preparar();
 const full=enviar('obtenerTodo'),{partes,huellas}=await obtenerPartes(full);
 enviar('guardarCalificacionesLote',{notas:[nota('pruebaE50','pruebaA20',5)]});
 const delta=pedirDelta(enviar,full,huellas);
 const ausente={...delta,partes:{}};
 await assert.rejects(aplicarDelta(ausente,full.db,partes,huellas,full.revisionDatos),/Bloque faltante/);
 const corrupta=structuredClone(delta);
 Object.values(corrupta.partes)[0][0].NOTA=777;
 await assert.rejects(aplicarDelta(corrupta,full.db,partes,huellas,full.revisionDatos),/Huella/);
});
test('filas duplicadas históricas se compactan al modificar, sin romper las posiciones',()=>{
 const T=tablasBase();T.Calificaciones.push({ID_EST:'e1',ID_ACT:'a1',NOTA:8});
 const {s,enviar}=preparar(T);
 assert.ok(enviar('guardarCalificacionesLote',{notas:[nota('e1','a4',3)]}).ok);
 assert.equal(s.tabla('Calificaciones').filter(r=>r.ID_EST==='e1'&&r.ID_ACT==='a1').length,1);
 assert.equal(s.tabla('Calificaciones').find(r=>r.ID_EST==='e1'&&r.ID_ACT==='a1').NOTA,8);
});

// Integración con cliente real, simulando red, almacenamiento local y dos sincronizaciones.
const disco=new Map();
globalThis.localStorage={getItem:k=>disco.get(k)??null,setItem:(k,v)=>disco.set(k,String(v)),removeItem:k=>disco.delete(k)};
globalThis.window=new EventTarget();
globalThis.CustomEvent=class extends Event{constructor(t,o){super(t);this.detail=o?.detail;}};
let online=true;Object.defineProperty(globalThis,'navigator',{value:{get onLine(){return online;}},configurable:true});
const api=await import('../js/api.js'), storage=await import('../js/storage.js');
let ctx, peticiones, interceptar;
async function conexion(T=grande()){
 disco.clear();online=true;peticiones=[];interceptar=null;ctx=preparar(T);
 globalThis.fetch=async(_url,op)=>{
  const cuerpo=JSON.parse(op.body);peticiones.push(cuerpo);
  let r=ctx.s.llamar(cuerpo);
  if(interceptar) r=await interceptar(cuerpo,r);
  return {json:async()=>r};
 };
 storage.guardarToken(ctx.token);
 assert.ok((await api.sincronizarTodoDesdeNube()).ok);
 peticiones.length=0;
}
test('sin cambios no se escribe local ni se descarga ninguna tabla, opción completa fuerza descarga',async()=>{
 await conexion();const marca=storage.marcaCambiosDBLocal();
 const r=await api.sincronizarTodoDesdeNube();assert.equal(r.modoSync,'incremental');assert.equal(r.sinCambios,true);
 assert.equal(storage.marcaCambiosDBLocal(),marca);assert.ok(peticiones[0].syncDelta);
 const f=await api.sincronizarTodoDesdeNube({forzarCompleta:true});assert.equal(f.modoSync,'completa');assert.equal(f.sinCambios,true);
 assert.ok(!peticiones[1].syncDelta);
});
test('respuesta incremental inválida activa respaldo completo automático y conserva las notas correctas',async()=>{
 await conexion();
 ctx.enviar('guardarCalificacionesLote',{notas:[nota('pruebaE50','pruebaA20',3)]});
 interceptar=async(c,r)=>{if(c.syncDelta&&r.modoSync==='incremental') return {...r,partes:{}};return r;};
 const r=await api.sincronizarTodoDesdeNube();
 assert.ok(r.ok);assert.equal(r.modoSync,'completa');assert.equal(peticiones.length,2);assert.ok(!peticiones[1].syncDelta);
 assert.equal(storage.obtenerDBLocal().calificaciones.find(n=>n.ID_EST==='pruebaE50'&&n.ID_ACT==='pruebaA20').NOTA,3);
});
test('respuesta de nube demorada no pisa una nota editada durante sincronización; envíos seriales',async()=>{
 await conexion();
 let iniciar, liberar;const recibida=new Promise(r=>iniciar=r);const pausa=new Promise(r=>liberar=r);
 interceptar=async(c,r)=>{if(c.action==='obtenerTodo'){iniciar();await pausa;}return r;};
 const sync=api.sincronizarTodoDesdeNube();
 await recibida;
 const db=storage.obtenerDBLocal();db.calificaciones.find(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1').NOTA=4;storage.guardarDBLocal(db);
 const edit=api.enviarConRespaldoOffline('guardarCalificacionesLote',{notas:[nota('e1','a1',4)]});
 assert.equal(peticiones.length,1);
 liberar();const r=await sync;assert.equal(r.diferida,true);assert.equal(storage.obtenerDBLocal().calificaciones.find(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1').NOTA,4);
 assert.ok((await edit).ok);assert.equal(ctx.s.tabla('Calificaciones').find(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1').NOTA,4);
});
test('protección de edición: mientras hay un input activo se conserva la copia local',async()=>{
 await conexion();ctx.enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',3)]});
 globalThis.document={activeElement:{matches:()=>true}};
 try{
  const r=await api.sincronizarTodoDesdeNube({protegerEdicion:true});assert.equal(r.diferida,true);
  assert.equal(storage.obtenerDBLocal().calificaciones.find(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1').NOTA,9);
 }finally{delete globalThis.document;}
 assert.ok((await api.sincronizarTodoDesdeNube()).ok);
 assert.equal(storage.obtenerDBLocal().calificaciones.find(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1').NOTA,3);
});
test('cola: tres cambios distintos consecutivos se agrupan en una petición; todas las operaciones se resuelven',async()=>{
 await conexion(tablasBase());online=false;
 for(const n of [nota('e1','a1',4),nota('e2','a1',5),nota('e4','a1',6)]) await api.enviarConRespaldoOffline('guardarCalificacionesLote',{notas:[n]});
 assert.equal(storage.obtenerColaOffline().length,3);online=true;
 assert.equal(await api.procesarColaPendiente(),3);
 assert.equal(peticiones.length,1);assert.equal(peticiones[0].notas.length,3);assert.equal(storage.obtenerColaOffline().length,0);
});
test('cola: lote con una nota inválida se divide, archiva sólo el rechazo y guarda las otras',async()=>{
 await conexion(tablasBase());online=false;
 for(const n of [nota('e1','a1',4),nota('e2','a1',999),nota('e4','a1',6)]) await api.enviarConRespaldoOffline('guardarCalificacionesLote',{notas:[n]});
 online=true;assert.equal(await api.procesarColaPendiente(),2);
 assert.equal(peticiones.length,4);assert.equal(storage.obtenerErroresCola().length,1);assert.equal(storage.obtenerErroresCola()[0].extraData.notas[0].NOTA,999);
 assert.equal(storage.obtenerColaOffline().length,0);
 assert.equal(ctx.s.tabla('Calificaciones').find(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1').NOTA,4);
 assert.equal(ctx.s.tabla('Calificaciones').find(n=>n.ID_EST==='e2'&&n.ID_ACT==='a1').NOTA,7);
});
test('cola: misma celda repetida no se mezcla, conserva el orden y su última versión',async()=>{
 await conexion(tablasBase());online=false;
 for(const n of [nota('e1','a1',4),nota('e1','a1',5),nota('e2','a1',6)]) await api.enviarConRespaldoOffline('guardarCalificacionesLote',{notas:[n]});
 online=true;assert.equal(await api.procesarColaPendiente(),3);
 assert.deepEqual(peticiones.map(p=>p.notas.length),[1,2]);assert.equal(storage.obtenerConflictos().length,0);
 assert.equal(ctx.s.tabla('Calificaciones').find(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1').NOTA,5);
});
test('cola: error temporal de un lote deja todas las operaciones pendientes y no genera rechazo',async()=>{
 await conexion(tablasBase());online=false;
 for(const n of [nota('e1','a1',4),nota('e2','a1',6)]) await api.enviarConRespaldoOffline('guardarCalificacionesLote',{notas:[n]});
 const original=ctx.s.ctx.guardarCalificacionesLote;
 ctx.s.ctx.guardarCalificacionesLote=()=>{throw new Error('Fallo simulado');};
 online=true;assert.equal(await api.procesarColaPendiente(),0);
 assert.equal(storage.obtenerColaOffline().length,2);assert.equal(storage.obtenerErroresCola().length,0);
 ctx.s.ctx.guardarCalificacionesLote=original;assert.equal(await api.procesarColaPendiente(),2);
});

test('índice de asistencia conserva primera marca duplicada, fechas distintas, ausencias y registros sin marca',async()=>{
 const {prepararIndiceAsistencia,calcularAsistenciaIndexada,calcularAsistenciaPeriodo}=await import('../js/calculos.js');
 const registros=[
  {ID_CURSO:'k',ID_EST:'a',FECHA:'2026-12-28',ESTADO:'P'},
  {ID_CURSO:'k',ID_EST:'a',FECHA:'2026-12-28',ESTADO:'F'},
  {ID_CURSO:'k',ID_EST:'a',FECHA:'2026-12-29',ESTADO:'R'},
  {ID_CURSO:'k',ID_EST:'b',FECHA:'2026-12-30',ESTADO:'P'},
  {ID_CURSO:'k',ID_EST:'a',FECHA:undefined,ESTADO:'P'},
  {ID_CURSO:'otro',ID_EST:'a',FECHA:'2026-12-31',ESTADO:'F'}
 ];
 const periodo={FECHA_INICIO:'2026-12-01',FECHA_FIN:'2026-12-31'};
 const indice=prepararIndiceAsistencia(registros,'k',periodo);
 const a=calcularAsistenciaIndexada(indice,'a');
 assert.deepEqual(a,{totalDias:3,p:1,f:0,r:1,l:0,sinRegistro:1,pct:67,fechas:[{fecha:'2026-12-28',estado:'P'},{fecha:'2026-12-29',estado:'R'}]});
 assert.deepEqual(a,calcularAsistenciaPeriodo(registros,'k','a',periodo));
 assert.equal(calcularAsistenciaIndexada(indice,'b').pct,33);
});
test('la primera o última nota de una actividad actualiza los totales de las otras filas sin reconstruir la grilla',async()=>{
 await conexion(tablasBase());
 const {renderizarGrillaSabana,actualizarTotalesFilaEnDOM}=await import('../js/sabana.js');
 const celda=()=>({textContent:'',className:''});
 const fila=id=>{const celdas=new Map();return {dataset:{estRow:id},querySelector(k){if(!celdas.has(k)) celdas.set(k,celda());return celdas.get(k);}};};
 const filas=[fila('e1'),fila('e2')];
 const cabecera={dataset:{actividadId:'a5'},activa:false,classList:{toggle(k,b){cabecera.activa=!b;}}};
 const tabla={innerHTML:'',querySelectorAll:k=>k==='[data-actividad-id]'?[cabecera]:filas};
 const nodos={contenedorTablaSabana:tabla,sabanaSelectColegio:{value:'c1'},sabanaSelectCurso:{value:'k1'},sabanaSelectPeriodo:{value:'p1'},lblSemanaSabana:{}};
 globalThis.document={getElementById:id=>nodos[id]};
 try{
  renderizarGrillaSabana();
  const html=tabla.innerHTML;
  let db=storage.obtenerDBLocal();db.calificaciones.push({ID_EST:'e2',ID_ACT:'a5',NOTA:45});storage.guardarDBLocal(db);
  actualizarTotalesFilaEnDOM('e2');
  assert.equal(filas[0].querySelector('[data-sub-dim="dHacer"]').textContent,20);
  assert.equal(filas[0].querySelector('[data-nota-final="1"]').textContent,64);
  assert.equal(cabecera.activa,true);
  assert.equal(tabla.innerHTML,html);
  db=storage.obtenerDBLocal();db.calificaciones=db.calificaciones.filter(n=>n.ID_ACT!=='a5');storage.guardarDBLocal(db);
  actualizarTotalesFilaEnDOM('e2');
  assert.equal(filas[0].querySelector('[data-sub-dim="dHacer"]').textContent,40);
  assert.equal(filas[0].querySelector('[data-nota-final="1"]').textContent,84);
  assert.equal(cabecera.activa,false);
  assert.equal(tabla.innerHTML,html);
 }finally{delete globalThis.document;}
});
test('cliente Fase 3 sigue funcionando con una respuesta completa del servidor Fase 2',async()=>{
 await conexion();
 interceptar=async(c,r)=>{
  if(c.action==='obtenerTodo'){
    const legado=ctx.s.llamar({action:'obtenerTodo',token:ctx.token});
    delete legado.modoSync;return legado;
  }
  return r;
 };
 const r=await api.sincronizarTodoDesdeNube();assert.ok(r.ok);
 assert.equal(r.sinCambios,true);assert.ok(peticiones[0].syncDelta);
});
