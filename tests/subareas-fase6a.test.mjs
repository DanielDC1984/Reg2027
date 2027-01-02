import test from 'node:test';
import assert from 'node:assert/strict';
import {crearServidor} from './helpers/servidor-falso.mjs';
import {tablasBase,dbDesdeTablas} from './helpers/datos.mjs';
import {colegioUsaSubareas,leerSubareas,validarSubareas,tieneSubareasColegio} from '../js/subareas.js';
import {calcularDatosCentralizador} from '../js/asesoria-calculo.js';

const lista=[{id:'SUB_1',nombre:'GEOMETRÍA',sigla:'GEO'},{id:'SUB_2',nombre:'ÁLGEBRA',sigla:'ALG'}];
const json=JSON.stringify(lista);
function base(){
  const T=tablasBase();
  T.Colegios.push({ID_COLEGIO:'c2',NOMBRE:'OTRA UE',GESTION:'2027',TIPO_PERIODO:'Trimestral'});
  T.Cursos.push({...T.Cursos[0],ID_CURSO:'k2',ID_COLEGIO:'c2'});
  T.AsesorAreas=[{ID_AREA_ASESOR:'ar1',ID_CURSO:'k1',NOMBRE:'MATEMÁTICA',SIGLA:'MAT',ORDEN:1}];
  T.AsesorNotas=[{ID_EST:'e1',ID_AREA_ASESOR:'ar1',T1:80,T2:90,T3:''}];
  return T;
}
function servidor(){
  const T=base(), PIN='Docente-Prueba-2027';
  const s=crearServidor({tablas:T,propiedades:{PIN_DOCENTE:PIN},ahora:'2027-06-15'});
  const token=s.llamar({action:'iniciarSesion',pin:PIN}).token;
  const enviar=(action,payload)=>s.llamar({action,token,payload});
  return {T,s,enviar,token};
}
test('los colegios históricos y los nuevos sin opción explícita no tienen subáreas',()=>{
  for(const c of [{},{MANEJA_SUBAREAS:''},{MANEJA_SUBAREAS:'NO'},null]) assert.equal(colegioUsaSubareas(c),false);
  assert.equal(colegioUsaSubareas({MANEJA_SUBAREAS:'SI'}),true);
  assert.deepEqual(leerSubareas({}),[]);
  assert.equal(leerSubareas({SUBAREAS_JSON:'dañado'}),null);
});
test('valida entre 2 y 20, identidad estable, nombres y siglas únicos, cero permitido',()=>{
  assert.deepEqual(validarSubareas(lista).datos,lista);
  assert.ok(validarSubareas([]).ok);
  for(const l of [[lista[0]],[...lista,{...lista[0],id:'SUB_3',nombre:'geometria',sigla:'GE'}],
  [...lista,{...lista[1],id:'SUB_3',nombre:'OTRA',sigla:'alg'}],
  [...lista,{...lista[1],nombre:'OTRA',sigla:'OT'}],
  [{...lista[0],nombre:'=FORMULA()'},lista[1]],
  [{...lista[0],sigla:'G\nEO'},lista[1]],
  Array.from({length:21},(_,i)=>({id:'S'+i,nombre:'N'+i,sigla:'A'+i}))]) assert.equal(validarSubareas(l).ok,false);
});
test('servidor: no permite configurar subáreas en colegios deshabilitados ni cruzar colegios',()=>{
  const {T,s,enviar}=servidor();
  assert.equal(enviar('guardarColegio',{...T.Colegios[0],MANEJA_SUBAREAS:'QUIZÁS'}).ok,false);
  assert.equal(enviar('guardarCurso',{...T.Cursos[0],SUBAREAS_JSON:json}).ok,false);
  assert.equal(enviar('guardarAsesorArea',{...T.AsesorAreas[0],SUBAREAS_JSON:json}).ok,false);
  assert.equal(enviar('guardarColegio',{...T.Colegios[0],MANEJA_SUBAREAS:'SI'}).ok,true);
  assert.equal(enviar('guardarCurso',{...T.Cursos[1],SUBAREAS_JSON:json}).ok,false);
  assert.equal(enviar('guardarCurso',{...T.Cursos[0],SUBAREAS_JSON:json}).ok,true);
  assert.equal(enviar('guardarAsesorArea',{...T.AsesorAreas[0],SUBAREAS_JSON:json}).ok,true);
  assert.equal(s.tabla('Cursos')[0].SUBAREAS_JSON,json);
  assert.equal(s.tabla('AsesorAreas')[0].SUBAREAS_JSON,json);
  assert.equal(s.tabla('Colegios')[1].MANEJA_SUBAREAS,'');
});
test('servidor: rechaza catálogos inválidos; conserva la estructura en ediciones antiguas',()=>{
  const {T,s,enviar}=servidor();
  assert.ok(enviar('guardarColegio',{...T.Colegios[0],MANEJA_SUBAREAS:'SI'}).ok);
  assert.ok(enviar('guardarCurso',{...T.Cursos[0],SUBAREAS_JSON:json}).ok);
  assert.ok(enviar('guardarAsesorArea',{...T.AsesorAreas[0],SUBAREAS_JSON:json}).ok);
  for(const inval of ['mal','{}',JSON.stringify([lista[0]]),JSON.stringify([lista[0],{...lista[1],sigla:'geo'}])])
    assert.equal(enviar('guardarCurso',{...T.Cursos[0],SUBAREAS_JSON:inval}).ok,false);
  assert.ok(enviar('guardarColegio',{...T.Colegios[0],NOMBRE:'EDITADO'}).ok);
  assert.ok(enviar('guardarCurso',{...T.Cursos[0],DIAS_CLASE:'MAR'}).ok);
  assert.ok(enviar('guardarAsesorArea',{...T.AsesorAreas[0],ORDEN:3}).ok);
  assert.equal(s.tabla('Colegios')[0].MANEJA_SUBAREAS,'SI');
  assert.equal(s.tabla('Cursos')[0].SUBAREAS_JSON,json);
  assert.equal(s.tabla('AsesorAreas')[0].SUBAREAS_JSON,json);
  assert.equal(enviar('guardarColegio',{...T.Colegios[0],MANEJA_SUBAREAS:'NO'}).ok,false);
  assert.ok(enviar('guardarCurso',{...T.Cursos[0],SUBAREAS_JSON:'[]'}).ok);
  assert.equal(enviar('guardarColegio',{...T.Colegios[0],MANEJA_SUBAREAS:'NO'}).ok,false);
  assert.ok(enviar('guardarAsesorArea',{...T.AsesorAreas[0],SUBAREAS_JSON:'[]'}).ok);
  assert.ok(enviar('guardarColegio',{...T.Colegios[0],MANEJA_SUBAREAS:'NO'}).ok);
});
test('configurar no cambia la nómina, actividades, notas, asistencia ni promedios de asesoría',()=>{
  const {T,s,enviar}=servidor();
  const antes=Object.fromEntries(['Estudiantes','Actividades','Calificaciones','Asistencia','AsesorNotas'].map(k=>[k,s.tabla(k)]));
  const db=dbDesdeTablas(T), calculo=calcularDatosCentralizador(db,'c1','k1');
  assert.ok(enviar('guardarColegio',{...T.Colegios[0],MANEJA_SUBAREAS:'SI'}).ok);
  assert.ok(enviar('guardarCurso',{...T.Cursos[0],SUBAREAS_JSON:json}).ok);
  assert.ok(enviar('guardarAsesorArea',{...T.AsesorAreas[0],SUBAREAS_JSON:json}).ok);
  for(const [k,filas] of Object.entries(antes)) assert.deepEqual(s.tabla(k),filas);
  db.colegios[0].MANEJA_SUBAREAS='SI'; db.cursos[0].SUBAREAS_JSON=json; db.asesorAreas[0].SUBAREAS_JSON=json;
  assert.equal(tieneSubareasColegio(db,'c1'),true);
  assert.equal(tieneSubareasColegio(db,'c2'),false);
  const despues=calcularDatosCentralizador(db,'c1','k1');
  assert.equal(despues.promedioGeneralCurso,calculo.promedioGeneralCurso);
  assert.equal(despues.areasTodas.length,calculo.areasTodas.length);
});
test('respaldo acepta datos históricos y estructuras habilitadas, rechaza estructuras inconsistentes',()=>{
  const {T,s}=servidor();
  const db=dbDesdeTablas(T);
  assert.ok(s.ctx.validarRespaldo(db).ok);
  db.cursos[0].SUBAREAS_JSON=json;
  assert.equal(s.ctx.validarRespaldo(db).ok,false);
  db.colegios[0].MANEJA_SUBAREAS='SI';
  assert.ok(s.ctx.validarRespaldo(db).ok);
  db.asesorAreas[0].SUBAREAS_JSON='mal';
  assert.equal(s.ctx.validarRespaldo(db).ok,false);
});
test('hojas anteriores: agrega solo la columna faltante, mantiene registros y sincroniza el catálogo',()=>{
  const {T,s,enviar,token}=servidor();
  for(const nombre of ['1_COLEGIOS','4_CURSOS','13_ASESOR_AREAS']){
    const hoja=s.hojas.find(h=>h.nombre===nombre);
    // Simula una hoja real que todavía tiene los encabezados de la fase 5B.
    hoja.m.forEach(f=>f.pop());
  }
  assert.ok(enviar('guardarColegio',{...T.Colegios[0],MANEJA_SUBAREAS:'SI'}).ok);
  assert.ok(enviar('guardarCurso',{...T.Cursos[0],SUBAREAS_JSON:json}).ok);
  assert.ok(enviar('guardarAsesorArea',{...T.AsesorAreas[0],SUBAREAS_JSON:json}).ok);
  assert.equal(s.hojas.find(h=>h.nombre==='1_COLEGIOS').m[0].at(-1),'MANEJA_SUBAREAS');
  assert.equal(s.hojas.find(h=>h.nombre==='4_CURSOS').m[0].at(-1),'SUBAREAS_JSON');
  assert.equal(s.hojas.find(h=>h.nombre==='13_ASESOR_AREAS').m[0].at(-1),'SUBAREAS_JSON');
  const sync=s.llamar({action:'obtenerTodo',token});
  assert.ok(sync.ok,JSON.stringify(sync));
  assert.equal(sync.db.colegios[0].MANEJA_SUBAREAS,'SI');
  assert.equal(sync.db.cursos[0].SUBAREAS_JSON,json);
  assert.equal(sync.db.asesorAreas[0].SUBAREAS_JSON,json);
  assert.equal(colegioUsaSubareas(sync.db.colegios[1]),false);
  assert.equal(sync.db.cursos[1].AREA,T.Cursos[1].AREA);
});
