import test from 'node:test';
import assert from 'node:assert/strict';
import { tablasBase, dbDesdeTablas } from './helpers/datos.mjs';
import { crearServidor } from './helpers/servidor-falso.mjs';
import { calcularResumenInicio, resolverFiltrosInicio, renderizarInicio, configurarInicio } from '../js/inicio.js';
import { calcularDatosCentralizador } from '../js/asesoria-calculo.js';
import { cursosCoincidentesAsesor, coincidenciasEstudianteAsesor } from '../js/organizacion-asesoria.js';
import { guardarDBLocal } from '../js/storage.js';
const HOY='2027-03-10';
const PIN='Docente-Prueba-2027';
const mem=new Map();
globalThis.localStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)};
globalThis.sessionStorage=globalThis.localStorage;
function base(){
 const T=tablasBase();
 T.Cursos[0].DIAS_CLASE='LUN,MIE';
 T.Colegios.push({ID_COLEGIO:'c2',NOMBRE:'OTRA UNIDAD',GESTION:'2027',TIPO_PERIODO:'Bimestre'});
 T.Periodos.push({ID_PERIODO:'q1',ID_COLEGIO:'c2',NOMBRE:'1ER BIMESTRE',FECHA_INICIO:'2027-02-01',FECHA_FIN:'2027-04-30'});
 T.Cursos.push({ID_CURSO:'k2',ID_COLEGIO:'c1',CURSO:'1RO A',AREA:'FÍSICA',DIAS_CLASE:'MAR,JUE'},
   {ID_CURSO:'k3',ID_COLEGIO:'c2',CURSO:'1RO A',AREA:'ASESORÍA',DIAS_CLASE:'MAR,JUE'});
 T.Estudiantes.push({...T.Estudiantes[0],ID_EST:'z1',ID_CURSO:'k2'},{...T.Estudiantes[0],ID_EST:'z2',ID_CURSO:'k3'});
 T.AsesorAreas=[{ID_AREA_ASESOR:'ar1',ID_CURSO:'k1',NOMBRE:'MATEMÁTICA',SIGLA:'MAT',ORDEN:1},
   {ID_AREA_ASESOR:'ar2',ID_CURSO:'k1',NOMBRE:'FÍSICA',SIGLA:'FIS',ORDEN:2},
   {ID_AREA_ASESOR:'ar3',ID_CURSO:'k3',NOMBRE:'OTRA',SIGLA:'OTR',ORDEN:1}];
 T.AsesorNotas=[{ID_EST:'e1',ID_AREA_ASESOR:'ar1',T1:90,T2:70,T3:''},{ID_EST:'e2',ID_AREA_ASESOR:'ar2',T1:100,T2:'',T3:''},
   {ID_EST:'z2',ID_AREA_ASESOR:'ar3',T1:100,T2:'',T3:''}];
 return T;
}
test('filtros cambian matrículas y alertas, sin mezclar unidades ni periodos',()=>{
 const db=dbDesdeTablas(base());
 assert.equal(calcularResumenInicio(db,HOY).totales.estudiantes,6);
 const c1=calcularResumenInicio(db,HOY,{colegio:'c1'});
 assert.equal(c1.totales.estudiantes,5);
 assert.equal(c1.totales.bajo51,1);
 const c2=calcularResumenInicio(db,HOY,{colegio:'c2'});
 assert.equal(c2.totales.estudiantes,1);
 assert.equal(c2.cursos[0].idPeriodo,'q1');
 assert.equal(c2.totales.bajo51,0);
 const k2=calcularResumenInicio(db,HOY,{colegio:'c1',curso:'k2'});
 assert.equal(k2.totales.estudiantes,1);
 assert.equal(k2.cursos[0].promedio,null);
 assert.deepEqual(resolverFiltrosInicio(db,{colegio:'c1',curso:'k3',periodo:'q1'}),{colegio:'c1',curso:'',periodo:''});
 assert.deepEqual(resolverFiltrosInicio(db,{colegio:'borrado',curso:'k1',periodo:'p1'}),{colegio:'',curso:'',periodo:''});
});
test('pendientes = vacíos en actividades regulares iniciadas; cero no es vacío, retirados fuera, extra voluntario fuera',()=>{
 const T=base();
 let c=calcularResumenInicio(dbDesdeTablas(T),HOY,{colegio:'c1',curso:'k1'}).cursos[0];
 assert.equal(c.promedio,61);
 assert.deepEqual([c.actividadesEvaluadas,c.actividadesTotal,c.enNivel,c.bajo51,c.pendientes,c.celdasPendientes],[4,5,3,1,2,5]);
 assert.equal(c.alertas.find(r=>r.idEst==='e2').celdasPendientes,1);
 assert.equal(c.alertas.find(r=>r.idEst==='e4').celdasPendientes,4);
 assert.equal(c.enRiesgo.length,1);
 assert.ok(!c.alertas.some(r=>r.idEst==='e3'));
 T.Calificaciones.push({ID_EST:'e2',ID_ACT:'a3',NOTA:0});
 c=calcularResumenInicio(dbDesdeTablas(T),HOY,{colegio:'c1',curso:'k1'}).cursos[0];
 assert.deepEqual([c.promedio,c.pendientes,c.celdasPendientes],[61,1,4]);
 assert.ok(!c.alertas.some(r=>r.idEst==='e2'));
 T.Calificaciones.push({ID_EST:'e3',ID_ACT:'a5',NOTA:10});
 assert.equal(calcularResumenInicio(dbDesdeTablas(T),HOY).cursos[0].actividadesEvaluadas,4);
});
test('periodo distinto cambia evaluación, no el parte de hoy; comparación usa los mismos promedios',()=>{
 const T=base(),db=dbDesdeTablas(T);
 const f={colegio:'c1',curso:'k1',periodo:'p3'};
 const c=calcularResumenInicio(db,HOY,f).cursos[0];
 assert.equal(c.promedio,null);
 assert.equal(c.pendientes,0);
 assert.equal(c.bajo51,0);
 assert.equal(c.asistenciaHoy.estado,'sin_tomar');
 assert.equal(c.asistenciaHoy.idPeriodo,'p1');
 assert.deepEqual(c.comparativa.map(x=>x.promedio),[61,4,null]);
});
test('Asesoría muestra el PGA y áreas del cálculo existente, independiente de la sábana',()=>{
 const db=dbDesdeTablas(base());
 const c=calcularResumenInicio(db,HOY,{colegio:'c1',curso:'k1',periodo:'p3'}).cursos[0];
 const calc=calcularDatosCentralizador(db,'c1','k1');
 assert.equal(c.promedio,null);
 assert.equal(c.asesoria.promedio,calc.promedioGeneralCurso);
 assert.equal(c.asesoria.pendientes,calc.estudiantesIncompletos);
 assert.equal(c.asesoria.bajo51,4);
 assert.deepEqual(c.asesoria.areas.map(a=>a.notas),[[23,18,'—',20],[25,'—','—',25]]);
 assert.deepEqual(c.asesoria.general,[24,18,'—',23]);
 assert.equal(calcularResumenInicio(db,HOY,{colegio:'c2',curso:'k3'}).cursos[0].asesoria.promedio,100);
});
test('comparación de nombre conservadora, no mezcla colegios o paralelos; RUDE respeta ceros y retirados',()=>{
 const db=dbDesdeTablas(base());
 assert.deepEqual(cursosCoincidentesAsesor(db,'c1',' 1ro   a ').map(c=>c.ID_CURSO),['k1','k2']);
 assert.equal(cursosCoincidentesAsesor(db,'c2','1ro a').length,1);
 assert.equal(cursosCoincidentesAsesor(db,'c1','1ro b').length,0);
 assert.equal(coincidenciasEstudianteAsesor(db,'k1',' pérez  ana ','').nombre.length,1);
 assert.equal(coincidenciasEstudianteAsesor(db,'k1','OTRO','3').rude[0].ESTADO,'RETIRADO');
 assert.equal(coincidenciasEstudianteAsesor(db,'k1','OTRO','03').rude.length,0);
 assert.equal(coincidenciasEstudianteAsesor(db,'k2','PEREZ ANA','1').rude.length,1);
});
function preparar(){
 const s=crearServidor({tablas:base(),propiedades:{PIN_DOCENTE:PIN},ahora:'2027-06-15'});
 const token=s.llamar({action:'iniciarSesion',pin:PIN}).token;
 return {s,enviar:(action,data)=>s.llamar({action,token,...data})};
}
test('servidor: alta concurrente del mismo curso independiente rechazada, área distinta y otro colegio permitidos',()=>{
 const {s,enviar}=preparar();
 const curso={ID_CURSO:'k4',ID_COLEGIO:'c1',CURSO:'1RO A',AREA:'ASESORÍA',DIAS_CLASE:'LUN,MIE,VIE',altaAsesoria:true};
 assert.ok(enviar('guardarCurso',{payload:curso}).ok);
 assert.ok(enviar('guardarCurso',{payload:curso}).ok); // reintento mismo ID
 assert.equal(enviar('guardarCurso',{payload:{...curso,ID_CURSO:'k5',CURSO:' 1ro  a ',AREA:'asesoria'}}).ok,false);
 assert.ok(enviar('guardarCurso',{payload:{...curso,ID_CURSO:'k5',CURSO:'1RO B'}}).ok);
 assert.equal(s.tabla('Cursos').filter(c=>c.ID_COLEGIO==='c1' && c.CURSO==='1RO A' && c.AREA==='ASESORÍA').length,1);
 assert.ok(!('altaAsesoria' in s.tabla('Cursos').find(c=>c.ID_CURSO==='k4')));
});
test('servidor: RUDE repetido (incluido retirado) se rechaza solo en su curso; nombre homónimo permitido',()=>{
 const {s,enviar}=preparar();
 const e={ID_EST:'nuevo',ID_CURSO:'k1',RUDE:'3',APELLIDOS_NOMBRES:'PEREZ ANA',GENERO:'',ESTADO:'EFECTIVO',altaAsesoria:true};
 assert.equal(enviar('guardarEstudiante',{payload:e}).ok,false);
 assert.ok(enviar('guardarEstudiante',{payload:{...e,RUDE:'03'}}).ok);
 assert.ok(enviar('guardarEstudiante',{payload:{...e,RUDE:'03'}}).ok);
 assert.ok(enviar('guardarEstudiante',{payload:{...e,ID_EST:'otros',ID_CURSO:'k2'}}).ok);
 assert.ok(enviar('guardarEstudiante',{payload:{...e,ID_EST:'sinrude',RUDE:''}}).ok);
 assert.equal(s.tabla('Estudiantes').filter(e=>e.ID_EST==='nuevo').length,1);
 assert.equal(s.tabla('Estudiantes').find(e=>e.ID_EST==='nuevo').RUDE,'03');
});
test('servidor: lote de PDF con RUDE duplicado es atómico, incluso dentro del lote',()=>{
 const {s,enviar}=preparar();
 const e={ID_EST:'nuevo',ID_CURSO:'k1',RUDE:'99',APELLIDOS_NOMBRES:'PRUEBA',GENERO:'F',ESTADO:'EFECTIVO'};
 const antes=JSON.stringify(s.tabla('Estudiantes'));
 for(const rude of ['1','99']){
  const r=enviar('guardarEstudiantesLote',{altaAsesoria:true,estudiantes:[e,{...e,ID_EST:'otro',RUDE:rude}]});
  assert.equal(r.ok,false);
  assert.match(r.error,/RUDE repetido/);
  assert.equal(JSON.stringify(s.tabla('Estudiantes')),antes);
 }
 assert.ok(enviar('guardarEstudiantesLote',{altaAsesoria:true,estudiantes:[e,{...e,ID_EST:'otro',RUDE:'100'}]}).ok);
 assert.ok(enviar('guardarEstudiantesLote',{altaAsesoria:true,estudiantes:[e]}).ok);
 assert.equal(s.tabla('Estudiantes').filter(e=>e.ID_EST==='nuevo').length,1);
});
test('HTML de Inicio: filtros, detalle, accesos correctos y escape de nombres',()=>{
 const T=base();T.Estudiantes[0].APELLIDOS_NOMBRES='<script>mal</script>';
 guardarDBLocal(dbDesdeTablas(T));
 mem.set('inicio_filtros_fase5a',JSON.stringify({colegio:'c1',curso:'k1',periodo:'p1'}));
 const eventos={}, cambios=[];
 const cont={innerHTML:'',addEventListener:(tipo,fn)=>eventos[tipo]=fn,querySelectorAll:()=>[]};
 const els={};
 for(const id of ['sabanaSelectColegio','sabanaSelectCurso','sabanaSelectPeriodo','asisSelectColegio','asisSelectCurso','asisSelectPeriodo','asisFechaPase']) els[id]={value:'',dispatchEvent:()=>cambios.push([id,els[id].value])};
 globalThis.document={getElementById:id=>id==='contenidoInicio'?cont:els[id],querySelector:sel=>({click:()=>cambios.push(sel)})};
 renderizarInicio(); configurarInicio();
 assert.match(cont.innerHTML,/Matrículas activas/);
 assert.match(cont.innerHTML,/Comparación por periodo/);
 assert.match(cont.innerHTML,/Promedios por área y periodo/);
 assert.doesNotMatch(cont.innerHTML,/OTRA UNIDAD<\/h2>/);
 assert.ok(!cont.innerHTML.includes('<script>'));
 assert.match(cont.innerHTML,/data-vista="notas" data-col="c1" data-cur="k1" data-per="p1"/);
 eventos.click({target:{closest:()=>({dataset:{vista:'notas',col:'c1',cur:'k1',per:'p1'}})}});
 assert.deepEqual(cambios,['#sidebarMenu [data-tab="vistaNotas"]',['sabanaSelectColegio','c1'],['sabanaSelectCurso','k1'],['sabanaSelectPeriodo','p1']]);
 eventos.change({target:{dataset:{filtroInicio:'colegio'},value:'c2'}});
 assert.match(cont.innerHTML,/OTRA UNIDAD<\/h2>/);
 assert.doesNotMatch(cont.innerHTML,/U.E. PRUEBA<\/h2>/);
 assert.doesNotMatch(cont.innerHTML,/Comparación por periodo/);
 assert.deepEqual(JSON.parse(mem.get('inicio_filtros_fase5a')),{colegio:'c2',curso:'',periodo:''});
});
test('acciones reales de Asesoría: seleccionar existente, cancelar, bloquear RUDE, respetar homónimo',async()=>{
 const {inicializarModuloAsesor}=await import('../js/asesor.js');
 const {obtenerDBLocal,obtenerColaOffline}=await import('../js/storage.js');
 const db=dbDesdeTablas(base());
 guardarDBLocal(db);
 const eventos={}, mensajes=[];
 const els={
   asesorSelectColegio:{value:'c1',addEventListener:()=>{}},
   asesorSelectCurso:{value:'k1',addEventListener:()=>{}},
   btnNuevoCursoAsesor:{addEventListener:(_,fn)=>eventos.curso=fn},
   btnAgregarEstAsesor:{addEventListener:(_,fn)=>eventos.est=fn}
 };
 globalThis.document={getElementById:id=>els[id]||null,querySelector:()=>null,querySelectorAll:()=>[],
   createElement:()=>({setAttribute(){},addEventListener(){},remove(){}}),body:{appendChild:e=>mensajes.push(e.textContent)}};
 const temporizador=globalThis.setTimeout;
 // Sólo se evita esperar el cierre de los avisos visuales.
 globalThis.setTimeout=(fn,ms,...args)=>ms===7000?0:temporizador(fn,ms,...args);
 const respuestas=[];
 globalThis.prompt=()=>respuestas.shift();
 globalThis.confirm=()=>false;
 try {
  inicializarModuloAsesor();
  respuestas.push(' 1ro a ','2');await eventos.curso();
  assert.equal(els.asesorSelectCurso.value,'k2');
  assert.equal(obtenerDBLocal().cursos.length,db.cursos.length);
  assert.equal(obtenerColaOffline().length,0);
  assert.match(mensajes.at(-1),/existente seleccionado/);
  respuestas.push('1RO A',null);await eventos.curso();
  respuestas.push('1RO A','0');await eventos.curso(); // confirmar curso separado = no
  assert.equal(obtenerDBLocal().cursos.length,db.cursos.length);
  els.asesorSelectCurso.value='k1';
  respuestas.push('NUEVO',null);await eventos.est();
  respuestas.push('NUEVO','F',null);await eventos.est();
  respuestas.push('NUEVO','F','3');await eventos.est();
  assert.match(mensajes.at(-1),/RUDE ya/);
  respuestas.push('PEREZ ANA','','99');await eventos.est();
  assert.equal(obtenerDBLocal().estudiantes.length,db.estudiantes.length);
  assert.equal(obtenerColaOffline().length,0);
 } finally { globalThis.setTimeout=temporizador; }
});
