// Regresión del problema de descargas repetidas de v3: v4 no utiliza
// ni enlaces de descarga directa ni una ruta virtual si hay un selector nativo.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {guardarPDF,guardarExcel,cerrarPanelDescarga,admiteGuardadoNativo} from '../js/descargas.js';
import {exportarSabanaExcel,exportarAsistenciaExcel} from '../js/exportadores.js';
import {dbDesdeTablas,tablasBase} from './helpers/datos.mjs';
function elemento(tag){
  return {tag,children:[],eventos:{},attrs:{},isConnected:true,
    appendChild(el){el.remove?.();el.isConnected=true;this.children.push(el);el.parent=this;},
    remove(){this.isConnected=false;if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);},
    setAttribute(k,v){this.attrs[k]=v;},
    addEventListener(k,v){this.eventos[k]=this.eventos[k]||[];this.eventos[k].push(v);},
    async click(){if(!this.disabled)for(const fn of this.eventos.click||[])await fn({preventDefault(){}});},
    focus(){},showModal(){this.open=true;}
  };
}
function entorno({picker=true,compartir=true}={}){
  const anterior=Object.getOwnPropertyDescriptor(globalThis,'navigator'),body=elemento('body'),archivos=[],opciones=[],compartidos=[];
  let invocaciones=0;
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'Android Chrome/132',canShare:()=>compartir,share:async d=>compartidos.push(d)}});
  globalThis.document={body,activeElement:elemento('button'),createElement:elemento};
  globalThis.window={location:{origin:'https://registro.test'}};
  if(picker)window.showSaveFilePicker=options=>{
    invocaciones++; opciones.push(options);
    return Promise.resolve({name:options.suggestedName,async createWritable(){
      let blob;return {async write(b){blob=b;},async close(){archivos.push({nombre:options.suggestedName,blob});},async abort(){}};
    }});
  };
  return {body,archivos,opciones,compartidos,get invocaciones(){return invocaciones;},limpiar(){cerrarPanelDescarga(true);if(anterior)Object.defineProperty(globalThis,'navigator',anterior);else delete globalThis.navigator;delete globalThis.window;}};
}
function panel(e){
  const d=e.body.children[0];
  return {d,estado:d.children[2],acciones:d.children[3].children,boton:d.children[3].children[0]};
}
const pdf={output:()=>new Blob(['%PDF-1.4'],{type:'application/pdf'})};
test('Android Chrome con selector: tres guardados PDF, nombres únicos, datos intactos',async()=>{
  const e=entorno();
  try{
    assert.ok(admiteGuardadoNativo());
    guardarPDF(pdf,'Notas.pdf');
    const {boton,estado,acciones}=panel(e);
    assert.equal(boton.textContent,'Guardar en el dispositivo');
    assert.ok(!acciones.some(n=>n.download));
    assert.ok(acciones.some(n=>n.textContent==='Abrir PDF'));
    assert.ok(acciones.some(n=>n.textContent==='Compartir / guardar'));
    for(let i=0;i<3;i++){
      const prom=boton.click();
      assert.equal(e.invocaciones,i+1,'el selector se llama antes del primer await');
      await prom;
      assert.match(estado.textContent,/Archivo guardado:/);
      assert.equal(await e.archivos[i].blob.text(),'%PDF-1.4');
    }
    assert.equal(new Set(e.archivos.map(a=>a.nombre)).size,3);
    assert.deepEqual(e.opciones[0].types[0].accept,{'application/pdf':['.pdf']});
  }finally{e.limpiar();}
});
test('Excel real de Notas y Asistencia: tres guardados nativos, se reabre cada XLSX',async()=>{
  const e=entorno(),ctx={console,atob,btoa,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,Blob,setTimeout,clearTimeout,navigator:{userAgent:'Android'}};
  ctx.window=ctx;ctx.self=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../vendor/xlsx.bundle.js',import.meta.url),'utf8'),ctx);
  const X=ctx.XLSX;globalThis.XLSX=X;window.XLSX=X;
  globalThis.localStorage={getItem:()=>''};
  const db=dbDesdeTablas(tablasBase());
  try{
    for(const [fn,prefijo] of [[exportarSabanaExcel,'Registro_Central'],[exportarAsistenciaExcel,'Asistencia']]){
      fn(db,'c1','k1','p1');
      const {boton}=panel(e);
      assert.equal(boton.textContent,'Guardar en el dispositivo');
      let anterior='';
      for(let i=0;i<3;i++){
        await boton.click();
        const d=e.archivos.at(-1);
        assert.ok(d.nombre.startsWith(prefijo));assert.notEqual(d.nombre,anterior);anterior=d.nombre;
        assert.match(d.nombre,/\.xlsx$/);
        assert.deepEqual(e.opciones.at(-1).types[0].accept,{'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']});
        const bytes=new Uint8Array(await d.blob.arrayBuffer());assert.deepEqual([...bytes.slice(0,4)],[80,75,3,4]);
        const libro=X.read(bytes,{type:'array'});
        const texto=JSON.stringify(X.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]],{header:1}));
        assert.ok(texto.includes('PEREZ ANA'));
      }
      cerrarPanelDescarga(true);
    }
  }finally{e.limpiar();delete globalThis.XLSX;}
});
test('Cancelar, errores de escritura y reintentar: nunca se confirma un archivo no guardado',async()=>{
  const e=entorno();
  try{
    const original=window.showSaveFilePicker;
    guardarPDF(pdf,'Notas.pdf');
    const {boton,estado}=panel(e);
    window.showSaveFilePicker=()=>Promise.reject(new DOMException('cancelado','AbortError'));
    await boton.click();assert.match(estado.textContent,/Guardado cancelado/);assert.equal(boton.disabled,false);
    let abortado=false;
    window.showSaveFilePicker=async()=>({name:'x.pdf',async createWritable(){return {async write(){throw new DOMException('sin espacio','QuotaExceededError');},async close(){assert.fail('no confirmar');},async abort(){abortado=true;}};}});
    await boton.click();assert.match(estado.textContent,/No se pudo guardar.*QuotaExceededError/);assert.ok(abortado);assert.equal(boton.disabled,false);
    window.showSaveFilePicker=original;await boton.click();assert.match(estado.textContent,/Archivo guardado:/);
  }finally{e.limpiar();}
});
test('Bloqueo de sesión mientras el selector está abierto: no se escribe el archivo',async()=>{
  const e=entorno();
  try{
    let resolver;
    window.showSaveFilePicker=()=>new Promise(resolve=>{resolver=resolve;});
    guardarPDF(pdf,'Notas.pdf');const {boton}=panel(e);
    const prom=boton.click();
    cerrarPanelDescarga(true);
    resolver({name:'notas.pdf',async createWritable(){assert.fail('la sesión ya no permite guardar');}});
    await prom;assert.equal(e.body.children.length,0);
  }finally{e.limpiar();}
});
test('Sin selector: compartir es principal para PDF y XLSX; no anuncia guardado',async()=>{
  const e=entorno({picker:false});
  try{
    assert.equal(admiteGuardadoNativo(),false);
    guardarPDF(pdf,'Notas.pdf');
    let p=panel(e);
    assert.equal(p.boton.textContent,'Compartir / guardar');assert.ok(!p.acciones.some(n=>n.download));
    await p.boton.click();assert.match(p.estado.textContent,/Verifica que se haya guardado/);
    assert.equal(e.compartidos[0].files[0].type,'application/pdf');
    guardarExcel({write:()=>new Uint8Array([80,75,3,4])},{},'Notas.xlsx');
    p=panel(e);assert.equal(p.boton.textContent,'Compartir / guardar');
    await p.boton.click();await p.boton.click();
    assert.equal(e.compartidos[1].files[0].type,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.notEqual(e.compartidos[1].files[0].name,e.compartidos[2].files[0].name);
  }finally{e.limpiar();}
});
test('Navegador sin selector ni compartir: conserva descarga de compatibilidad',async()=>{
  const e=entorno({picker:false,compartir:false});
  try{
    guardarExcel({write:()=>new Uint8Array([80,75,3,4])},{},'Notas.xlsx');
    const {boton,estado}=panel(e);
    assert.equal(boton.textContent,'Descarga del navegador');assert.match(boton.href,/^blob:/);
    assert.match(boton.download,/\.xlsx$/);await boton.click();
    assert.match(estado.textContent,/Descarga solicitada/);
  }finally{e.limpiar();}
});
