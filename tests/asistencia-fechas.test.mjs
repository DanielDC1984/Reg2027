import test from 'node:test';
import assert from 'node:assert/strict';
import {hoyAsistenciaBolivia, permiteAsistencia, siguienteAsistencia, obtenerFechasSemanaCurso} from '../js/asistencia-fechas.js';
import {crearServidor} from './helpers/servidor-falso.mjs';
import {tablasBase, dbDesdeTablas} from './helpers/datos.mjs';
const ANTES='2027-01-01T03:59:59Z', DESPUES='2027-01-01T04:00:00Z';
const clave='Docente-Prueba-2027';
const reg=(fecha,estado,id='e1',base='')=>({ID_EST:id,ID_CURSO:'k1',FECHA:fecha,ESTADO:estado,BASE:base});
function preparar(ahora=ANTES, historica=[]){
  const T=tablasBase();T.Asistencia=historica;
  const s=crearServidor({tablas:T,propiedades:{PIN_DOCENTE:clave},ahora});
  const token=s.llamar({action:'iniciarSesion',pin:clave}).token;
  const enviar=(action,data)=>s.llamar({action,token,...data});
  return {s,T,enviar,guardar:(...registros)=>enviar('guardarAsistenciaLote',{registros})};
}
test('cliente y servidor cambian de día a medianoche de Bolivia y no a medianoche UTC',()=>{
  for(const [instante,esperada] of [[ANTES,'2026-12-31'],[DESPUES,'2027-01-01']]){
    assert.equal(hoyAsistenciaBolivia(new Date(instante)),esperada);
    assert.equal(preparar(instante).s.ctx.hoyAsistenciaBolivia(),esperada);
  }
});
test('semana civil que cruza el año: lunes 28, miércoles 30 y viernes 1',()=>{
  const fechas=obtenerFechasSemanaCurso('LUN,MIE,JUE,VIE',0,new Date(ANTES));
  assert.deepEqual(fechas.map(x=>x.fecha),['2026-12-28','2026-12-30','2026-12-31','2027-01-01']);
  assert.equal(obtenerFechasSemanaCurso('LUN',1,new Date(ANTES))[0].fecha,'2027-01-04');
  assert.equal(obtenerFechasSemanaCurso('LUN',-1,new Date(ANTES))[0].fecha,'2026-12-21');
});
test('cliente: permite hoy y pasado, bloquea todos los estados futuros excepto borrar',()=>{
  const ahora=new Date(ANTES);
  for(const estado of ['P','F','R','L']){
    assert.ok(permiteAsistencia('2026-12-30',estado,ahora));
    assert.ok(permiteAsistencia('2026-12-31',estado,ahora));
    assert.equal(permiteAsistencia('2027-01-01',estado,ahora),false);
  }
  assert.ok(permiteAsistencia('2027-01-01','',ahora));
  assert.equal(permiteAsistencia('2027-02-30','P',ahora),false);
  assert.equal(permiteAsistencia('','P',ahora),false);
  assert.equal(siguienteAsistencia('2027-01-01','',ahora),null);
  assert.equal(siguienteAsistencia('2027-01-01','F',ahora),'');
  assert.equal(siguienteAsistencia('2026-12-31','P',ahora),'F');
});
test('servidor: permite hoy y pasado, rechaza cualquier estado futuro aun sin cliente actualizado',()=>{
  const {s,guardar}=preparar();
  assert.ok(guardar(reg('2026-12-30','P'),reg('2026-12-31','F')).ok);
  for(const estado of ['P','F','R','L']){
    const r=guardar(reg('2027-01-01',estado));
    assert.equal(r.ok,false);assert.match(r.error,/fecha futura/);
  }
  assert.equal(s.tabla('Asistencia').length,2);
  assert.ok(preparar(DESPUES).guardar(reg('2027-01-01','P')).ok);
});
test('un lote mixto con una fecha futura no escribe ni siquiera la fecha válida',()=>{
  const {s,guardar}=preparar();
  const r=guardar(reg('2026-12-31','P'),reg('2027-01-01','P','e2'));
  assert.equal(r.ok,false);assert.match(r.error,/Fila 2/);assert.equal(s.tabla('Asistencia').length,0);
  const masivo=guardar(reg('2027-01-01','P'),reg('2027-01-01','P','e2'));
  assert.equal(masivo.ok,false);assert.equal(s.tabla('Asistencia').length,0);
});
test('asistencia futura preexistente se conserva, se puede borrar pero no modificar; la versión protege el borrado',()=>{
  const fecha='2027-01-01', base='1798745717542';
  const {s,guardar}=preparar(ANTES,[{...reg(fecha,'P'),ACTUALIZADO:base}]);
  assert.equal(guardar(reg(fecha,'F','e1',base)).ok,false);
  assert.equal(s.tabla('Asistencia')[0].ESTADO,'P');
  const conflicto=guardar(reg(fecha,'','e1',''));
  assert.equal(conflicto.conflictos.length,1);
  const r=guardar(reg(fecha,'','e1',base));
  assert.ok(r.ok,r.error);assert.equal(r.conflictos.length,0);
  assert.equal(s.tabla('Asistencia').length,0);
  assert.ok(r.versiones['e1__k1__'+fecha]);
  assert.equal(guardar(reg(fecha,'P','e1',r.versiones['e1__k1__'+fecha])).ok,false);
});
test('respaldo con asistencia futura se rechaza antes de alterar datos o generar copia; no se descarta silenciosamente',()=>{
  const {s,T,enviar}=preparar();
  const db=dbDesdeTablas(T);
  db.asistencia=[reg('2027-01-01','P')];
  const r=enviar('restaurarRespaldo',{db});
  assert.equal(r.ok,false);assert.match(r.error,/fecha futura/);
  assert.equal(s.tabla('Asistencia').length,0);assert.equal(s.drive.copias.length,0);
  db.asistencia=[reg('2026-12-31','P')];
  assert.ok(enviar('restaurarRespaldo',{db}).ok);
});
test('interfaz: ambos módulos muestran el bloqueo, explican el día futuro y dejan un control de borrado',async()=>{
  const disco=new Map();
  globalThis.localStorage={getItem:k=>disco.get(k)??null,setItem:(k,v)=>disco.set(k,String(v)),removeItem:k=>disco.delete(k)};
  const {guardarDBLocal}=await import('../js/storage.js');
  const {renderizarVistaAsistencia}=await import('../js/asistencia.js');
  const {renderizarGrillaSabana}=await import('../js/sabana.js');
  const T=tablasBase();T.Cursos[0].DIAS_CLASE='LUN,MIE,JUE,VIE';T.Asistencia=[reg('2027-01-01','P')];
  guardarDBLocal(dbDesdeTablas(T));
  const nodos=new Map(), valores={asisSelectColegio:'c1',asisSelectCurso:'k1',asisSelectPeriodo:'p1',asisFechaPase:'2027-01-01',sabanaSelectColegio:'c1',sabanaSelectCurso:'k1',sabanaSelectPeriodo:'p1'};
  const el=id=>{if(!nodos.has(id)) nodos.set(id,{value:valores[id]??'',innerHTML:'',textContent:'',classList:{toggle(){}}});return nodos.get(id);};
  const realDate=Date;globalThis.document={getElementById:el};
  globalThis.Date=class extends realDate {constructor(...a){super(...(a.length?a:[ANTES]));} static now(){return new realDate(ANTES).getTime();}};
  try{
    renderizarVistaAsistencia();
    assert.equal(el('btnTodosPresentes').disabled,true);
    assert.match(el('avisoFechaAsistencia').textContent,/Fecha futura/);
    assert.match(el('tbodyPaseAsistencia').innerHTML,/data-pase-val="P" disabled/);
    assert.match(el('tbodyPaseAsistencia').innerHTML,/data-pase-est="e1" data-pase-val="" /);
    el('asisFechaPase').value='2026-12-31';renderizarVistaAsistencia();
    assert.equal(el('btnTodosPresentes').disabled,false);
    assert.match(el('avisoFechaAsistencia').textContent,/Hoy/);
    renderizarGrillaSabana();
    const html=el('contenedorTablaSabana').innerHTML;
    assert.match(html,/data-asis-todos-fecha="2027-01-01" disabled/);
    assert.match(html,/31\/12 · HOY/);assert.match(html,/01\/01 · FUTURO/);
    assert.match(html,/data-asis-est="e1" data-asis-fecha="2027-01-01" data-asis-borrar-futura="1"/);
    assert.match(html,/data-asis-est="e2" data-asis-fecha="2027-01-01"\s+disabled/);
  }finally{globalThis.Date=realDate;delete globalThis.document;}
});
