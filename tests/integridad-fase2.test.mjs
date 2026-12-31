import test from 'node:test';
import assert from 'node:assert/strict';
import {crearServidor} from './helpers/servidor-falso.mjs';
import {tablasBase,dbDesdeTablas} from './helpers/datos.mjs';
import {validarEntradaNota} from '../js/validacion-notas.js';
const clave='Docente-Prueba-2027';
function preparar(){
  const T=tablasBase();
  T.Cursos.push({ID_CURSO:'k2',ID_COLEGIO:'c1',CURSO:'OTRO',AREA:'MAT'});
  T.Estudiantes.push({ID_EST:'otro',ID_CURSO:'k2',APELLIDOS_NOMBRES:'OTRO',CI:'999',ESTADO:'EFECTIVO'});
  T.AuxGrupos=[{ID_GRUPO:'g1',ID_CURSO:'k1',ID_PERIODO:'p1',TITULO:'G',TIPO_CALCULO:'SUMA',SUBCRITERIOS_JSON:JSON.stringify([{id:'s1',titulo:'S1'},{id:'s2',titulo:'S2'}])},
    {ID_GRUPO:'g2',ID_CURSO:'k2',ID_PERIODO:'p1',TITULO:'G2',TIPO_CALCULO:'SUMA',SUBCRITERIOS_JSON:JSON.stringify([{id:'s3',titulo:'S3'}])}];
  T.AsesorAreas=[{ID_AREA_ASESOR:'ar1',ID_CURSO:'k1',NOMBRE:'MAT',SIGLA:'MAT',ORDEN:1}];
  const s=crearServidor({tablas:T,propiedades:{PIN_DOCENTE:clave},ahora:'2027-06-15'});
  const token=s.llamar({action:'iniciarSesion',pin:clave}).token;
  const enviar=(action,data={})=>s.llamar({action,token,...data});
  return {s,T,enviar,token};
}
const nota=(id,act,NOTA,BASE)=>({ID_EST:id,ID_ACT:act,NOTA,...(BASE!==undefined?{BASE}:{})});
const tabs=['Colegios','Periodos','Dimensiones','Cursos','Estudiantes','Actividades','Calificaciones','Asistencia','Comportamiento','AuxGrupos','AuxNotas','AsesorAreas','AsesorNotas','AccesosFamilia'];
const foto=s=>JSON.stringify(Object.fromEntries(tabs.map(t=>[t,s.tabla(t)])));
test('validación de entrada: no transforma texto inválido en cero, vacío o tope',()=>{
 for(const x of ['abc','-1','101','100.1','1e2',' ', '75,5']) {
   const r=validarEntradaNota(x,100,true);
   if(x===' ') assert.deepEqual(r,{valido:true,valor:''});
   else if(x==='75,5') assert.deepEqual(r,{valido:true,valor:76});
   else assert.equal(r.valido,false,x);
 }
 assert.deepEqual(validarEntradaNota('0',10,true),{valido:true,valor:0});
});
test('nota directa, ponderada, extracurricular y auxiliar usan sus rangos sin recortar',()=>{
 const {s,enviar}=preparar();
 assert.ok(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',10),nota('e1','a2',100),nota('e1','aX',100)]}).ok);
 for(const n of [11,-1,'abc',true,'1e2','100.1']) assert.equal(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',n)]}).ok,false, String(n));
 assert.equal(enviar('guardarCalificacionesLote',{notas:[nota('e1','a2',101)]}).ok,false);
 assert.equal(enviar('guardarAsesorNotasLote',{notas:[{ID_EST:'e1',ID_AREA_ASESOR:'ar1',T1:101}]}).ok,false);
 assert.equal(enviar('guardarAuxNotasLote',{notas:[{ID_EST:'e1',ID_SUB:'s1',NOTA:-1}]}).ok,false);
 assert.equal(s.tabla('Calificaciones').find(r=>r.ID_EST==='e1'&&r.ID_ACT==='a1').NOTA,10);
});
test('lote inválido se rechaza íntegro: ni el primer valor válido cambia',()=>{
 const {s,enviar}=preparar(), antes=foto(s);
 for(const n of [nota('otro','a1',5),nota('e1','desconocida',5),nota('e1','a2',150),{ID_EST:'e1',ID_ACT:'a2'}]) {
   assert.equal(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',4),n]}).ok,false);
   assert.equal(foto(s),antes);
 }
 assert.equal(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',2),nota('e1','a1',4)]}).ok,false);
 assert.equal(foto(s),antes);
});
test('asistencia: rechaza fechas inexistentes, texto inesperado y asociaciones a otro curso',()=>{
 const {s,enviar}=preparar();
 for(const [fecha,estado,curso] of [['2027-02-30','P','k1'],['2027-03-01abc','P','k1'],['2027-03-01','X','k1'],['2027-03-01','P','k2']]){
   assert.equal(enviar('guardarAsistenciaLote',{registros:[{ID_EST:'e1',ID_CURSO:curso,FECHA:fecha,ESTADO:estado}]}).ok,false);
 }
 assert.equal(s.tabla('Asistencia').length,0);
 assert.ok(enviar('guardarAsistenciaLote',{registros:[{ID_EST:'e1',ID_CURSO:'k1',FECHA:'2027-03-01',ESTADO:'P'}]}).ok);
});
test('borrado de nota deja marca persistente, rechaza edición antigua y permite reingreso informado',()=>{
 const {s,enviar}=preparar(), K='e1__a1';
 const v1=enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',4,'')]}).versiones[K];
 const v2=enviar('guardarCalificacionesLote',{notas:[nota('e1','a1','',v1)]}).versiones[K];
 assert.ok(Number(v2)>Number(v1));
 assert.ok(!s.tabla('Calificaciones').some(r=>r.ID_EST==='e1'&&r.ID_ACT==='a1'));
 for(const base of [v1,'',undefined]){
   const r=enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',7,base)]});
   assert.equal(r.conflictos.length,1);
   assert.equal(r.conflictos[0].servidor.NOTA,'');
   assert.equal(r.conflictos[0].actualizadoServidor,v2);
 }
 const sync=enviar('obtenerTodo');
 assert.equal(sync.versionesBorradas['Calificaciones|'+K],v2);
 assert.equal(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',0,v2)]}).conflictos.length,0);
 assert.equal(s.tabla('Calificaciones').find(r=>r.ID_EST==='e1'&&r.ID_ACT==='a1').NOTA,0);
});
for(const [action,campo,base,tabla,key] of [
 ['guardarAuxNotasLote','notas',{ID_EST:'e1',ID_SUB:'s1',NOTA:6},'AuxNotas','e1__s1'],
 ['guardarAsesorNotasLote','notas',{ID_EST:'e1',ID_AREA_ASESOR:'ar1',T1:60,T2:'',T3:'',T4:''},'AsesorNotas','e1__ar1'],
 ['guardarAsistenciaLote','registros',{ID_EST:'e1',ID_CURSO:'k1',FECHA:'2027-03-01',ESTADO:'P'},'Asistencia','e1__k1__2027-03-01']
]){
 test('también protege el borrado concurrente de '+tabla,()=>{
   const {s,enviar}=preparar();
   const v=enviar(action,{[campo]:[{...base,BASE:''}]}).versiones[key];
   const borrada={...base,BASE:v};
   for(const k of ['NOTA','T1','T2','T3','T4','ESTADO']) if(k in borrada) borrada[k]='';
   const vb=enviar(action,{[campo]:[borrada]}).versiones[key];
   assert.equal(s.tabla(tabla).length,0);
   assert.ok(Number(vb)>Number(v));
   assert.equal(enviar(action,{[campo]:[{...base,BASE:v}]}).conflictos.length,1);
 });
}
test('una actividad o estudiante eliminado no revive con una edición atrasada ni recibe notas nuevas',()=>{
 const {s,T,enviar}=preparar();
 assert.ok(enviar('eliminarActividad',{id:'a1'}).ok);
 assert.equal(enviar('guardarActividad',{payload:T.Actividades[0]}).ok,false);
 assert.equal(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',6)]}).ok,false);
 assert.ok(enviar('eliminarEstudiante',{id:'e1'}).ok);
 assert.equal(enviar('guardarEstudiante',{payload:T.Estudiantes[0]}).ok,false);
 assert.equal(enviar('guardarCalificacionesLote',{notas:[nota('e1','a2',6)]}).ok,false);
 assert.ok(!s.tabla('Estudiantes').some(e=>e.ID_EST==='e1'));
});
test('eliminar subcriterios usa datos de servidor y bloquea reediciones y notas antiguas',()=>{
 const {s,T,enviar}=preparar();
 assert.ok(enviar('guardarAuxNotasLote',{notas:[{ID_EST:'e1',ID_SUB:'s1',NOTA:5},{ID_EST:'otro',ID_SUB:'s3',NOTA:9}]}).ok);
 const edit={...T.AuxGrupos[0],SUBCRITERIOS_JSON:JSON.stringify([{id:'s2',titulo:'S2'}])};
 assert.ok(enviar('guardarAuxGrupo',{payload:edit}).ok);
 assert.equal(enviar('guardarAuxGrupo',{payload:T.AuxGrupos[0]}).ok,false);
 assert.equal(enviar('guardarAuxNotasLote',{notas:[{ID_EST:'e1',ID_SUB:'s1',NOTA:5}]}).ok,false);
 assert.ok(enviar('eliminarAuxGrupo',{id:'g1',subIds:['s3']}).ok);
 assert.equal(s.tabla('AuxNotas').length,1);
 assert.equal(s.tabla('AuxNotas')[0].ID_SUB,'s3');
});
test('vaciar un curso elimina hijos y accesos, sin borrar los estudiantes de otro curso',()=>{
 const {s,enviar}=preparar();
 assert.ok(enviar('generarCodigoFamilia',{idEst:'e1'}).ok);
 assert.ok(enviar('vaciarCursoEstudiantes',{idCurso:'k1'}).ok);
 assert.equal(s.tabla('Estudiantes').length,1);
 assert.equal(s.tabla('Estudiantes')[0].ID_EST,'otro');
 assert.equal(s.tabla('Calificaciones').length,0);
 assert.equal(s.tabla('AccesosFamilia').length,0);
 assert.equal(s.tabla('Cursos').length,2);
});
test('importación y dimensiones inválidas no modifican datos válidos',()=>{
 const {s,T,enviar}=preparar(), antes=foto(s);
 assert.equal(enviar('guardarEstudiantesLote',{estudiantes:[{...T.Estudiantes[0],APELLIDOS_NOMBRES:'CAMBIO'},{ID_EST:'mal',ID_CURSO:'no-existe'}]}).ok,false);
 assert.equal(foto(s),antes);
 assert.equal(enviar('guardarDimension',{payload:{...T.Dimensiones[0],PUNTAJE_MAX:3}}).ok,false);
 assert.equal(foto(s),antes);
});
test('respaldo inválido no crea copia ni modifica tablas',()=>{
 const {s,T,enviar}=preparar(), antes=foto(s);
 const db=dbDesdeTablas(T);
 db.calificaciones[0].NOTA=200;
 assert.equal(enviar('restaurarRespaldo',{db}).ok,false);
 assert.equal(foto(s),antes);
 assert.equal(s.drive.copias.length,0);
});
test('fallo durante restauración revierte todas las tablas, conserva copia y revisión original',()=>{
 const {s,T,enviar}=preparar(), antes=foto(s);
 const db=dbDesdeTablas(T); db.colegios[0].NOMBRE='CAMBIO'; db.calificaciones[0].NOTA=5;
 let fallado=false;
 s.drive.fallarEscritura=(nombre,fila)=>{if(nombre==='7_CALIFICACIONES'&&fila===2&&!fallado){fallado=true;return true;}return false;};
 const r=enviar('restaurarRespaldo',{db});
 assert.equal(r.ok,false);assert.equal(r.revertido,true);
 assert.equal(foto(s),antes);
 assert.equal(s.drive.copias.length,1);
 assert.equal(s.props.has('RESTAURACION_EN_CURSO_F2'),false);
 assert.equal(s.props.has('REVISION_DATOS_F2'),false);
});
test('si falla también la reversión, bloquea lectura y escritura hasta recuperación del propietario',()=>{
 const {s,T,enviar}=preparar(), db=dbDesdeTablas(T);
 s.drive.fallarEscritura=nombre=>nombre==='7_CALIFICACIONES';
 const r=enviar('restaurarRespaldo',{db});
 assert.equal(r.recuperacionPendiente,true);
 assert.ok(s.props.has('RESTAURACION_EN_CURSO_F2'));
 assert.equal(enviar('obtenerTodo').recuperacionPendiente,true);
 assert.equal(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',5)]}).recuperacionPendiente,true);
});
test('restauración exitosa bloquea cambios de revisiones anteriores; mantiene el acceso de CI igual',()=>{
 const {s,T,enviar}=preparar();
 assert.ok(enviar('guardarConfigPortal',{portalActivo:true}).ok);
 const c=enviar('generarCodigoFamilia',{idEst:'e1'}).codigo;
 const c2=enviar('generarCodigoFamilia',{idEst:'e2'}).codigo;
 const db=dbDesdeTablas(T);db.estudiantes.find(e=>e.ID_EST==='e2').CI='CHANGED';
 const r=enviar('restaurarRespaldo',{db});
 assert.ok(r.ok,r.error);assert.ok(r.revisionDatos);assert.equal(r.revocados,1);
 assert.equal(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',5)]}).revisionObsoleta,true);
 assert.ok(enviar('guardarCalificacionesLote',{revisionDatos:r.revisionDatos,notas:[nota('e1','a1',5)]}).ok);
 assert.ok(s.llamar({action:'consultarPortalEstudiante',ci:'1111',codigoFamilia:c}).ok);
 assert.equal(s.llamar({action:'consultarPortalEstudiante',ci:'CHANGED',codigoFamilia:c2}).ok,false);
});

test('dimensión histórica con modo vacío conserva el rango directo, y modo con espacios es reconocido',()=>{
 const {s,enviar}=preparar();
 const hoja=s.hojas.find(h=>h.nombre==='3_DIMENSIONES'), idx=hoja.m[0].indexOf('MODO_EVALUACION');
 hoja.m[1][idx]='';
 hoja.m[2][idx]=' ponderado_100 ';
 assert.ok(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',9),nota('e1','a2',90)]}).ok);
 assert.equal(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',11)]}).ok,false);
});

test('borrar nota existente con referencias válidas no requiere rango, conserva control de conflictos',()=>{
 const {s,enviar}=preparar();
 const hoja=s.hojas.find(h=>h.nombre==='3_DIMENSIONES'), idx=hoja.m[0].indexOf('MODO_EVALUACION');
 hoja.m[1][idx]='MODO_DESCONOCIDO';
 assert.equal(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',6)]}).ok,false);
 const r=enviar('guardarCalificacionesLote',{notas:[nota('e1','a1','','')]});
 assert.ok(r.ok,r.error);
 assert.equal(r.conflictos.length,0);
 assert.ok(!s.tabla('Calificaciones').some(n=>n.ID_EST==='e1'&&n.ID_ACT==='a1'));
});

test('la dimensión DIRECTO_PESO de la interfaz admite alta, modificación, cero y borrado de nota',()=>{
 const {s,enviar}=preparar(), K='e4__a1';
 let base='';
 for(const valor of [4,9,10,0,'']){
   const r=enviar('guardarCalificacionesLote',{notas:[nota('e4','a1',valor,base)]});
   assert.ok(r.ok,r.error); assert.equal(r.conflictos.length,0);
   base=r.versiones[K]; assert.ok(base);
   const fila=s.tabla('Calificaciones').find(x=>x.ID_EST==='e4'&&x.ID_ACT==='a1');
   assert.equal(fila?.NOTA,valor===''?undefined:valor);
 }
 const r=enviar('guardarCalificacionesLote',{notas:[nota('e4','a1',11,base)]});
 assert.equal(r.ok,false); assert.match(r.error,/entre 0 y 10/);
});

test('editar una dimensión DIRECTO histórica al modo canónico conserva las notas',()=>{
 const {s,T,enviar}=preparar();
 const hoja=s.hojas.find(h=>h.nombre==='3_DIMENSIONES'), idx=hoja.m[0].indexOf('MODO_EVALUACION');
 hoja.m[1][idx]='DIRECTO';
 const antes=JSON.stringify(s.tabla('Calificaciones'));
 assert.ok(enviar('guardarCalificacionesLote',{notas:[nota('e1','a1',9)]}).ok);
 const r=enviar('guardarDimension',{payload:{...T.Dimensiones[0],MODO_EVALUACION:'DIRECTO_PESO'}});
 assert.ok(r.ok,r.error);
 assert.equal(s.tabla('Dimensiones')[0].MODO_EVALUACION,'DIRECTO_PESO');
 assert.equal(JSON.stringify(s.tabla('Calificaciones').map(({ACTUALIZADO,...f})=>f)),JSON.stringify(JSON.parse(antes).map(({ACTUALIZADO,...f})=>f)));
 assert.equal(enviar('guardarDimension',{payload:{...T.Dimensiones[0],MODO_EVALUACION:'INCORRECTO'}}).ok,false);
});

test('un respaldo con modos directos históricos y actuales se restaura sin perder notas',()=>{
 const {s,T,enviar}=preparar();
 const db=dbDesdeTablas(T);
 db.dimensiones[2].MODO_EVALUACION='DIRECTO';
 const r=enviar('restaurarRespaldo',{db});
 assert.ok(r.ok,r.error);
 assert.equal(s.tabla('Calificaciones').length,T.Calificaciones.length);
 assert.ok(enviar('guardarCalificacionesLote',{revisionDatos:r.revisionDatos,notas:[nota('e4','a1',5),nota('e4','a4',35)]}).ok);
});

import {readFileSync} from 'node:fs';
import {normalizarModoEvaluacion} from '../js/config.js';
test('modos de evaluación: opciones HTML y normalizadores cliente/servidor coinciden',()=>{
 const {s,T,enviar}=preparar();
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const select=html.match(/<select\b[^>]*\bid="selModoDim"[^>]*>([\s\S]*?)<\/select>/)[1];
 const modos=[...select.matchAll(/<option value="([^"]+)"/g)].map(x=>x[1]);
 assert.deepEqual(modos,['DIRECTO_PESO','PONDERADO_100']);
 for(const modo of modos){
   assert.equal(normalizarModoEvaluacion(modo),modo);
   assert.equal(s.ctx.normalizarModoEvaluacion(modo),modo);
   const r=enviar('guardarDimension',{payload:{...T.Dimensiones[0],ID_DIM:'prueba_'+modo,MODO_EVALUACION:modo}});
   assert.ok(r.ok,r.error);
 }
 for(const [entrada,esperado] of [['DIRECTO','DIRECTO_PESO'],[' directo_peso ','DIRECTO_PESO'],['','DIRECTO_PESO'],[' ponderado_100 ','PONDERADO_100'],['desconocido',null]]){
   assert.equal(normalizarModoEvaluacion(entrada),esperado);
   assert.equal(s.ctx.normalizarModoEvaluacion(entrada),esperado);
 }
});
