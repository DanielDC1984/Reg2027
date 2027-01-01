import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {tablasBase,dbDesdeTablas} from './helpers/datos.mjs';
import {crearServidor} from './helpers/servidor-falso.mjs';
import {calcularDatosCentralizador} from '../js/asesoria-calculo.js';
import {renderizarTodoAsesor} from '../js/asesor.js';
import {exportarCentralizadorAsesorPDF} from '../js/exportadores.js';
import {guardarDBLocal,obtenerDBLocal} from '../js/storage.js';

const disco=new Map();
globalThis.localStorage={getItem:k=>disco.get(k)??null,setItem:(k,v)=>disco.set(k,String(v)),removeItem:k=>disco.delete(k)};
function escenario(n=2){
 const T=tablasBase();
 T.Estudiantes[0].RUDE='987654321012345678';
 T.Estudiantes[0].GENERO='F';
 T.AsesorAreas=Array.from({length:n},(_,i)=>({ID_AREA_ASESOR:'A'+i,ID_CURSO:'k1',NOMBRE:'ÁREA '+i,SIGLA:'A'+i,ORDEN:i+1}));
 T.AsesorNotas=n?[{ID_EST:'e1',ID_AREA_ASESOR:'A0',T1:79,T2:83,T3:''}]:[];
 return dbDesdeTablas(T);
}
function pintar(db){
 guardarDBLocal(db);
 const tabla={innerHTML:''};
 globalThis.document={getElementById:id=>({contenedorTablaAsesor:tabla,asesorSelectColegio:{value:'c1'},asesorSelectCurso:{value:'k1'}}[id]||null),querySelector:()=>null};
 renderizarTodoAsesor();
 return tabla.innerHTML;
}
const columnas=(fila,tag)=>Array.from(fila.matchAll(new RegExp('<'+tag+'(?=\\s|>)([^>]*)>','g'))).reduce((s,m)=>s+Number(m[1].match(/colspan="(\d+)"/)?.[1]||1),0);
const filas=s=>Array.from(s.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g),m=>m[1]);
test('sábana: sin RUDE ni G, encabezados/celdas/promedios alineados, datos intactos',()=>{
 const db=escenario(),html=pintar(db);
 assert.ok(!html.includes('987654321012345678'));
 assert.doesNotMatch(html,/>\s*RUDE\s*</);
 assert.doesNotMatch(html,/>\s*G\s*</);
 assert.match(html,/APELLIDOS Y NOMBRES/);assert.match(html,/value="79"/);
 const [h1,h2,...body]=filas(html);
 assert.equal(columnas(h1,'th'),18);
 assert.equal(columnas(h2,'th'),8);
 assert.ok(body.every(row=>columnas(row,'td')===18));
 assert.match(body.at(-1),/colspan="2"/);
 assert.equal(obtenerDBLocal().estudiantes[0].RUDE,'987654321012345678');
 assert.equal(obtenerDBLocal().estudiantes[0].GENERO,'F');
 assert.deepEqual(obtenerDBLocal().asesorNotas,db.asesorNotas);
});
test('sábana: curso sin áreas o sin estudiantes mantiene las columnas alineadas',()=>{
 let html=pintar(escenario(0));const [h1,h2,...body]=filas(html);
 assert.equal(columnas(h1,'th'),10);
 assert.equal(columnas(h2,'th'),0);assert.ok(body.every(r=>columnas(r,'td')===10));
 const db=escenario(12);db.estudiantes=[];
 html=pintar(db);assert.match(html,/colspan="58"[^>]*>Sin estudiantes/);
});
test('nuevo estudiante efectivo en área iniciada no crea notas almacenadas, pero su promedio computa ceros',()=>{
 const db=escenario(1);
 const antes=calcularDatosCentralizador(db,'c1','k1');
 db.estudiantes.push({ID_EST:'nuevo',ID_CURSO:'k1',APELLIDOS_NOMBRES:'PRUEBA NUEVO',ESTADO:'EFECTIVO'});
 const despues=calcularDatosCentralizador(db,'c1','k1');
 const fila=despues.filas.find(f=>f.estudiante.ID_EST==='nuevo');
 assert.equal(fila.porArea.A0.t1,'');assert.equal(fila.porArea.A0.pa,0);assert.equal(fila.resumenPeriodosEst.t1.rep,1);
 assert.equal(antes.filas.find(f=>f.estudiante.ID_EST==='e1').porArea.A0.pa,despues.filas.find(f=>f.estudiante.ID_EST==='e1').porArea.A0.pa);
 assert.ok(despues.promedioGeneralCurso<antes.promedioGeneralCurso);
 assert.equal(db.asesorNotas.length,1);
});
test('curso y estudiante creados en Asesoría usan las tablas compartidas y el ID del nuevo curso',()=>{
 const s=crearServidor({tablas:tablasBase(),propiedades:{PIN_DOCENTE:'Docente-Prueba-2027'},ahora:'2027-06-15'});
 const token=s.llamar({action:'iniciarSesion',pin:'Docente-Prueba-2027'}).token;
 const enviar=(action,data)=>s.llamar({action,token,...data});
 assert.ok(enviar('guardarCurso',{payload:{ID_CURSO:'kAs',ID_COLEGIO:'c1',CURSO:'6TO A',AREA:'ASESORÍA',DIAS_CLASE:'LUN,MIE,VIE'}}).ok);
 const vacio=calcularDatosCentralizador(enviar('obtenerTodo',{}).db,'c1','kAs');assert.equal(vacio.filas.length,0);assert.equal(vacio.areasTodas.length,0);
 assert.ok(enviar('guardarEstudiante',{payload:{ID_EST:'eAs',ID_CURSO:'kAs',RUDE:'',APELLIDOS_NOMBRES:'PRUEBA NUEVO',GENERO:'M',CI:'',FECHA_NAC:'',ESTADO:'EFECTIVO'}}).ok);
 const db=enviar('obtenerTodo',{}).db;
 assert.ok(db.cursos.some(c=>c.ID_CURSO==='kAs'&&c.AREA==='ASESORÍA'));
 assert.deepEqual(calcularDatosCentralizador(db,'c1','kAs').filas.map(f=>f.estudiante.ID_EST),['eAs']);
 assert.equal(calcularDatosCentralizador(db,'c1','k1').filas.length,4);
 assert.equal(db.asesorNotas.length,0);
});

// jsPDF y AutoTable reales de la app, ejecutados en VM sin DOM. Sólo se sustituye guardar en disco.
const ctx={console,atob,btoa,TextEncoder,TextDecoder,setTimeout,clearTimeout,navigator:{userAgent:'node'}};
ctx.self=ctx;ctx.window=ctx;ctx.globalThis=ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../vendor/jspdf.umd.min.js',import.meta.url),'utf8'),ctx);
vm.runInContext(fs.readFileSync(new URL('../vendor/jspdf.plugin.autotable.min.js',import.meta.url),'utf8'),ctx);
function generarPdf(db,cols){
 let doc,resultado,opciones,etiquetas;
 globalThis.window={jspdf:{jsPDF:function(opts){
   doc=new ctx.jspdf.jsPDF(opts);
   const auto=doc.autoTable.bind(doc);doc.autoTable=o=>{opciones=o;return auto(o);};
   doc.save=()=>{resultado=doc.output('arraybuffer');};
   const texto=doc.text.bind(doc);etiquetas=[];
   doc.text=(t,...a)=>{if(typeof t==='string'&&/^(PROM|REP) /.test(t))etiquetas.push(t);return texto(t,...a);};
   return doc;
 }}};
 exportarCentralizadorAsesorPDF(db,'c1','k1',{colsArea:cols,datos:calcularDatosCentralizador(db,'c1','k1')});
 return {doc,resultado,opciones,etiquetas};
}
for(const cols of [['t1','t2','t3','pa'],['pa'],['t1','t3']]){
 test('PDF real: columnas y resumen alineados '+cols.join(','),()=>{
  const db=escenario(12);const {doc,resultado,opciones,etiquetas}=generarPdf(db,cols);
  assert.ok(resultado.byteLength>1000);
  const tot=2+14*cols.length;
  assert.equal(doc.lastAutoTable.columns.length,tot);
  assert.equal(opciones.head[0][0].content,'N°');assert.equal(opciones.head[0][1].content,'APELLIDOS Y NOMBRES');
  assert.ok(!opciones.head[0].some(c=>/RUDE|^G$/.test(c.content)));
  assert.ok(opciones.body.every(f=>f.length===tot));
  assert.ok(!JSON.stringify(opciones.body).includes('987654321012345678'));
  assert.equal(opciones.body.at(-1)[1].content,'PROMEDIOS POR ÁREA');
  const widths=Object.values(opciones.columnStyles).reduce((s,c)=>s+c.cellWidth,0);
  assert.ok(Math.abs(widths-opciones.tableWidth)<0.001);
  assert.equal(etiquetas.length,2*cols.length);
  assert.deepEqual(etiquetas,cols.flatMap(c=>['PROM '+(c==='pa'?'AN':c[1]+'T'),'REP '+(c==='pa'?'AN':c[1]+'T')]));
  if(process.env.PDF_PRUEBA&&cols.length===4)fs.writeFileSync(process.env.PDF_PRUEBA,Buffer.from(resultado));
 });
}
