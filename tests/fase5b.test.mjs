import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {tablasBase,dbDesdeTablas} from './helpers/datos.mjs';
import {normalizarPresentacion,obtenerPresentacion,configurarPresentacion,formatoPDFVisual,cerrarVistaAmpliada,alternarVistaAmpliada} from '../js/presentacion.js';
import {calcularDatosCentralizador} from '../js/asesoria-calculo.js';
import {exportarSabanaPDF,exportarCentralizadorAsesorPDF,exportarAsistenciaPDF,exportarBoletinAnualPDF} from '../js/exportadores.js';
import {construirDatosFichaLocal,exportarFichaEstudiantePDF} from '../js/rendimiento.js';
const mem=new Map();
globalThis.localStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)};
test('preferencias visuales: valores inválidos no alteran los defaults',()=>{
 assert.deepEqual(normalizarPresentacion(null),{densidad:'auto',formatoPDF:'habitual'});
 assert.deepEqual(normalizarPresentacion({densidad:'comoda',formatoPDF:'a3',estudiante:'no guardar'}),{densidad:'comoda',formatoPDF:'oficio'});
 assert.deepEqual(normalizarPresentacion({densidad:'x',formatoPDF:'x'}),{densidad:'auto',formatoPDF:'habitual'});
 mem.set('reg2027_presentacion_v1','{');
 assert.deepEqual(obtenerPresentacion(),{densidad:'auto',formatoPDF:'habitual'});
 mem.delete('reg2027_presentacion_v1');
});
function elemento(){
 const clases=new Set(), atributos={}, eventos={};
 return {value:'',textContent:'',clases,atributos,eventos,classList:{add:(...a)=>a.forEach(c=>clases.add(c)),remove:(...a)=>a.forEach(c=>clases.delete(c)),contains:c=>clases.has(c)},
 setAttribute:(k,v)=>atributos[k]=v,addEventListener:(k,fn)=>eventos[k]=fn};
}
test('ampliación y preferencias: ambos módulos, Escape, cambio de vista sin ocultar globalmente el encabezado',()=>{
 const ids=['appDocente','vistaNotas','vistaAsesor','btnToggleExpandirSabana','btnToggleExpandirAsesor','headerPrincipalDocente'];
 const els=Object.fromEntries(ids.map(id=>[id,elemento()]));
 const dens=[elemento(),elemento()], formatos=[elemento(),elemento()], eventos={};
 let dialog=null;
 globalThis.document={getElementById:id=>els[id]||null,querySelectorAll:s=>s==='[data-densidad-visual]'?dens:formatos,
   querySelector:()=>dialog,addEventListener:(k,fn)=>eventos[k]=fn};
 globalThis.window={addEventListener(){},visualViewport:{addEventListener(){}}};
 globalThis.requestAnimationFrame=()=>1;
 configurarPresentacion();
 assert.equal(els.appDocente.atributos['data-densidad'],'auto');
 assert.deepEqual(dens.map(d=>d.value),['auto','auto']);
 dens[0].value='compacta';dens[0].eventos.change();
 assert.equal(els.appDocente.atributos['data-densidad'],'compacta');
 assert.equal(dens[1].value,'compacta');
 formatos[1].value='oficio';formatos[1].eventos.change();
 assert.equal(formatoPDFVisual(),'oficio'); assert.equal(formatos[0].value,'oficio');
 assert.deepEqual(JSON.parse(mem.get('reg2027_presentacion_v1')),{densidad:'compacta',formatoPDF:'oficio'});
 els.btnToggleExpandirSabana.eventos.click();
 assert.ok(els.vistaNotas.clases.has('grilla-ampliada'));
 assert.equal(els.btnToggleExpandirSabana.atributos['aria-pressed'],'true');
 assert.ok(!els.headerPrincipalDocente.clases.has('hidden'));
 cerrarVistaAmpliada(); // llamada de app.js al navegar a otro módulo
 assert.ok(!els.appDocente.clases.has('modo-grilla-ampliada'));
 assert.ok(!els.vistaNotas.clases.has('grilla-ampliada'));
 els.btnToggleExpandirAsesor.eventos.click();
 assert.ok(els.vistaAsesor.clases.has('grilla-ampliada'));
 dialog={};eventos.keydown({key:'Escape'});assert.ok(els.vistaAsesor.clases.has('grilla-ampliada'));
 dialog=null;eventos.keydown({key:'Escape'});assert.ok(!els.vistaAsesor.clases.has('grilla-ampliada'));
 els.vistaAsesor.clases.add('hidden');alternarVistaAmpliada('vistaAsesor');assert.ok(!els.vistaAsesor.clases.has('grilla-ampliada'));
});
test('HTML y cache: IDs únicos, controles existentes conservados y nuevos recursos offline',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(ids.length,new Set(ids).size);
 for(const id of ['btnExportSabanaExcel','btnExportSabanaPdf','btnExportBoletinAnualPdf','btnExportAsisPdf','btnExportAsesorPdf','filePdfSieAsesor','btnToggleExpandirSabana','btnToggleExpandirAsesor','contenedorTablaSabana','contenedorTablaAsesor']) assert.ok(ids.includes(id),id);
 assert.match(html,/href="\.\/css\/presentacion.css"/);
 assert.match(html,/id="contenedorTablaSabana" role="region"/);
 assert.match(html,/id="contenedorTablaAsesor" role="region"/);
 const sw=fs.readFileSync(new URL('../sw.js',import.meta.url),'utf8');
 assert.match(sw,/'\.\/css\/presentacion.css'/);
 assert.match(sw,/'\.\/js\/presentacion.js'/);
 const app=fs.readFileSync(new URL('../js/app.js',import.meta.url),'utf8');
 assert.match(app,/const activarVista = \(target\) => \{\s*cerrarVistaAmpliada\(\)/);
});
const ctx={console,atob,btoa,TextEncoder,TextDecoder,setTimeout,clearTimeout,navigator:{userAgent:'node'}};
ctx.self=ctx;ctx.window=ctx;ctx.globalThis=ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../vendor/jspdf.umd.min.js',import.meta.url),'utf8'),ctx);
vm.runInContext(fs.readFileSync(new URL('../vendor/jspdf.plugin.autotable.min.js',import.meta.url),'utf8'),ctx);
function escenario(){
 const T=tablasBase();
 T.Colegios[0].NOMBRE='UNIDAD EDUCATIVA DE PRUEBA CON UN NOMBRE INSTITUCIONAL EXTENSO PARA COMPROBAR EL AJUSTE COMPLETO DE TEXTOS SIN RECORTE';
 T.Cursos[0].AREA='MATEMÁTICA Y RESOLUCIÓN DE PROBLEMAS PARA LA FORMACIÓN INTEGRAL';
 T.AsesorAreas=Array.from({length:12},(_,i)=>({ID_AREA_ASESOR:'A'+i,ID_CURSO:'k1',NOMBRE:'ÁREA '+i,SIGLA:'A'+i,ORDEN:i+1}));
 T.AsesorNotas=[{ID_EST:'e1',ID_AREA_ASESOR:'A0',T1:79,T2:83,T3:''}];
 for(let i=0;i<85;i++) T.Estudiantes.push({ID_EST:'PRUEBA-'+i,ID_CURSO:'k1',APELLIDOS_NOMBRES:'ESTUDIANTE FICTICIO '+String(i).padStart(3,'0')+' NOMBRE DE EJEMPLO',ESTADO:'EFECTIVO'});
 T.Asistencia=T.Estudiantes.filter(e=>e.ESTADO!=='RETIRADO').map(e=>({ID_EST:e.ID_EST,ID_CURSO:'k1',FECHA:'2027-03-01',ESTADO:'P'}));
 return dbDesdeTablas(T);
}
async function pdf(tipo,formato){
 const db=escenario(), titulos=[], rects=[], llamadas=[], textual=[];
 let doc,opts,bytes,nombre;
 mem.set('reg_pedagogico_nombre_docente','DOCENTE FICTICIO NOMBRE LARGO PARA VALIDAR FIRMA Y ENCABEZADO');
 globalThis.window={jspdf:{jsPDF:function(o){
   doc=new ctx.jspdf.jsPDF(o);
   const auto=doc.autoTable.bind(doc);
   doc.autoTable=p=>{opts=p;return auto(p);};
   doc.save=n=>{nombre=n;bytes=Buffer.from(doc.output('arraybuffer'));};
   const pagina=()=>doc.internal.getCurrentPageInfo().pageNumber;
   const texto=doc.text.bind(doc);
   doc.text=(t,x,y,...a)=>{
      if(typeof t==='string' && /^(REGISTRO CENTRAL DE CALIFICACIONES|REGISTRO CENTRAL DE ASISTENCIA|CENTRALIZADOR DE NOTAS)$/.test(t)) titulos.push(pagina());
      if(typeof t==='string' && Number.isFinite(x) && Number.isFinite(y)) textual.push({pagina:pagina(),t,x,y});
      return texto(t,x,y,...a);
   };
   const rect=doc.roundedRect.bind(doc);
   doc.roundedRect=(x,y,w,h,...a)=>{rects.push({pagina:pagina(),x,y,w,h});return rect(x,y,w,h,...a);};
   return doc;
 }}};
 if(tipo==='sabana')exportarSabanaPDF(db,'c1','k1','p1',{formato});
 else if(tipo==='asesor')exportarCentralizadorAsesorPDF(db,'c1','k1',{colsArea:['t1','t2','t3','pa'],datos:calcularDatosCentralizador(db,'c1','k1'),formato});
 else if(tipo==='asistencia') exportarAsistenciaPDF(db,'c1','k1','p1',{formato});
 else if(tipo==='boletin') exportarBoletinAnualPDF(db,'c1','k1',{formato});
 else await exportarFichaEstudiantePDF(construirDatosFichaLocal(db,'c1','k1','e1'),{formato});
 const w=doc.internal.pageSize.getWidth(),h=doc.internal.pageSize.getHeight(),paginas=doc.internal.getNumberOfPages();
 if(['sabana','asesor','asistencia'].includes(tipo)){
 assert.ok(paginas>=2);
 assert.deepEqual(titulos,Array.from({length:paginas},(_,i)=>i+1),'identificación repetida en todas las páginas');
 assert.equal(opts.margin.top,opts.startY);
 assert.ok(opts.startY>22.8);
 for(const r of rects){
  assert.ok(r.x>=0 && r.x+r.w<=w+0.01 && r.y>=0 && r.y+r.h<=opts.startY+0.01,`rectángulo fuera: ${JSON.stringify(r)}`);
 }
 }
 assert.ok(textual.some(r=>/año de escolaridad/i.test(r.t)), 'año de escolaridad');
 assert.ok(textual.some(r=>/nivel:/i.test(r.t)), 'nivel');
 assert.ok(textual.some(r=>r.t.includes('RECORTE')),'no se pierde el final del nombre largo');
 assert.ok(bytes.length>1000);
 if(process.env.PDF_PRUEBA_F5B)fs.writeFileSync(process.env.PDF_PRUEBA_F5B+'/'+tipo+'-'+formato+'.pdf',bytes);
 return {w,h,paginas,opts,nombre,body:JSON.stringify(opts.body)};
}

for(const tipo of ['sabana','asesor','asistencia','boletin','ficha']){
 test('PDF real: formatos habitual y oficio mantienen datos '+tipo,async()=>{
  const habitual=await pdf(tipo,'habitual'),oficio=await pdf(tipo,'oficio');
  const vertical=['boletin','ficha'].includes(tipo);
  assert.ok(Math.abs(oficio.w-(vertical?215.9:330.2))<0.1 && Math.abs(oficio.h-(vertical?330.2:215.9))<0.1);
  assert.equal(habitual.body,oficio.body);
  assert.match(oficio.nombre,/_Oficio\.pdf$/);
  if(tipo==='sabana') assert.ok(oficio.opts.styles.fontSize>habitual.opts.styles.fontSize);
  if(tipo==='asesor'){
   assert.equal(habitual.w,oficio.w);
   assert.ok(!JSON.stringify(oficio.opts.head).includes('RUDE'));
   assert.equal(oficio.opts.body[0].length,58);
   assert.equal(habitual.opts.styles.fontSize,oficio.opts.styles.fontSize);
  }else assert.ok(vertical?oficio.h>habitual.h:oficio.w>habitual.w);
 });
}
