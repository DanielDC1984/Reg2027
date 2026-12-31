import test from 'node:test';
import assert from 'node:assert/strict';
import {desplazamientoCelda,asegurarCeldaEnGrilla,enfocarCeldaEnGrilla} from '../js/navegacion-grilla.js';
import {resumirEstadoSync} from '../js/estado-sync.js';

const area={top:230,bottom:680,left:320,right:1150};
test('subir bajo encabezado sticky desplaza hacia arriba hasta mostrar toda la celda',()=>{
  assert.deepEqual(desplazamientoCelda(area,{top:200,bottom:226,left:400,right:450}),{dx:0,dy:-32});
});
test('bajar por debajo de la ventana y mover a la izquierda bajo columnas fijas',()=>{
  assert.deepEqual(desplazamientoCelda(area,{top:670,bottom:700,left:270,right:310}),{dx:-52,dy:22});
});
test('celda visible no desplaza el cuaderno',()=>{
  assert.deepEqual(desplazamientoCelda(area,{top:240,bottom:265,left:350,right:410}),{dx:0,dy:0});
});
test('usa altura real del encabezado y columnas fijas y evita scroll automático del navegador',()=>{
  const cont={scrollTop:300,scrollLeft:120,clientTop:1,clientLeft:1,clientHeight:480,clientWidth:800,
    getBoundingClientRect:()=>({top:100,left:50})};
  const tabla={tHead:{getBoundingClientRect:()=>({top:101,bottom:241})}};
  const fija={getBoundingClientRect:()=>({left:51,right:260})};
  const fila={querySelectorAll:()=>[fija]};
  const td={
    closest:s=>s==='table'?tabla:fila,
    getBoundingClientRect:()=>({top:212+(300-cont.scrollTop),bottom:238+(300-cont.scrollTop),left:230+(120-cont.scrollLeft),right:280+(120-cont.scrollLeft)})
  };
  const input={closest:()=>td,focus:o=>assert.deepEqual(o,{preventScroll:true})};
  enfocarCeldaEnGrilla(input,cont);
  assert.equal(cont.scrollTop,269);
  assert.equal(cont.scrollLeft,88);
  asegurarCeldaEnGrilla(input,cont);
  assert.equal(cont.scrollTop,269);
  assert.equal(cont.scrollLeft,88);
});
test('no declara sincronizado si quedaron rechazos sin revisar',()=>{
  const s=resumirEstadoSync({enLinea:true,pendientes:0,rechazos:[{error:'no'},{error:'otro',revisado:'fecha'}]});
  assert.equal(s.tipo,'aviso');assert.equal(s.porRevisar,1);assert.match(s.texto,/1 por revisar/);
  assert.equal(resumirEstadoSync({enLinea:true,pendientes:0,rechazos:[{revisado:'fecha'}]}).texto,'Sincronizado');
  assert.match(resumirEstadoSync({enLinea:false,pendientes:3,rechazos:[{}]}).texto,/Sin conexión.*3 pendientes.*1 por revisar/);
});
