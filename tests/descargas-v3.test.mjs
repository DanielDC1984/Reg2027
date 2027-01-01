import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {guardarPDF,guardarExcel,cerrarPanelDescarga} from '../js/descargas.js';
import {exportarSabanaExcel,exportarAsistenciaExcel} from '../js/exportadores.js';
import {dbDesdeTablas,tablasBase} from './helpers/datos.mjs';

const BASE='https://registro.test/Reg2027/';
function elemento(tag){
  return {tag,children:[],eventos:{},attrs:{},isConnected:true,
    appendChild(el){el.remove?.();el.isConnected=true;this.children.push(el);el.parent=this;},
    remove(){this.isConnected=false;if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);},
    setAttribute(k,v){this.attrs[k]=v;},
    removeAttribute(k){delete this.attrs[k];delete this[k];},
    addEventListener(k,v){this.eventos[k]=this.eventos[k]||[];this.eventos[k].push(v);},
    click(){for(const fn of this.eventos.click||[])fn({preventDefault(){}});},
    focus(){},showModal(){this.open=true;},
    get lastElementChild(){return this.children.at(-1);}
  };
}
async function esperar(pred){
  for(let i=0;i<100&&!pred();i++)await new Promise(r=>setTimeout(r,5));
  assert.ok(pred(),'se prepara el enlace local');
}
function entorno(){
  const anterior=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const body=elemento('body'), receptores=new Set(), compartidos=[];
  const controlador={postMessage(m,ports){
    assert.equal(m.tipo,'descarga-identificar-v3');
    ports[0].postMessage({tipo:'descarga-cliente-v3',id:'cliente-prueba',base:BASE+'__descarga_local__/'});
    ports[0].close();
  }};
  const sw={controller:controlador,addEventListener:(t,fn)=>receptores.add(fn),removeEventListener:(t,fn)=>receptores.delete(fn)};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'Android Chrome',serviceWorker:sw,canShare:()=>true,share:async d=>compartidos.push(d)}});
  globalThis.document={body,activeElement:elemento('button'),createElement:elemento};
  globalThis.window={location:{origin:'https://registro.test'}};
  const peticion=(url,origen=controlador)=>{
    const [,token,intento]=new URL(url).pathname.split('/').slice(-3);
    const respuestas=[];
    for(const fn of receptores)fn({source:origen,data:{tipo:'descarga-pedir-v3',token,intento},ports:[{postMessage:d=>respuestas.push(d)}]});
    return respuestas;
  };
  return {body,receptores,peticion,compartidos,limpiar(){cerrarPanelDescarga(true);if(anterior)Object.defineProperty(globalThis,'navigator',anterior);else delete globalThis.navigator;}};
}
test('Android: tres toques diferentes dentro del mismo panel, nombres únicos y alternativa',async()=>{
  const e=entorno();
  try{
    guardarPDF({output:()=>new Blob(['%PDF-1.4'],{type:'application/pdf'})},'Notas.pdf');
    const dialog=e.body.children[0], acciones=dialog.children[3], enlace=acciones.children[0];
    await esperar(()=>acciones.children.some(n=>n.textContent==='Descarga alternativa'));
    const urls=[],nombres=[];
    for(let i=0;i<3;i++){
      enlace.click();assert.match(enlace.href,/__descarga_local__/);
      assert.equal(enlace.download,undefined);
      assert.match(enlace.target,/^descarga_[a-f0-9]{32}$/);
      const respuestas=e.peticion(enlace.href);
      assert.equal(respuestas.length,1);
      assert.equal(await respuestas[0].blob.text(),'%PDF-1.4');
      urls.push(enlace.href);nombres.push(respuestas[0].archivo);
    }
    assert.equal(new Set(urls).size,3);
    assert.equal(new Set(nombres).size,3);
    assert.equal(e.peticion(urls[0]).length,0,'un intento anterior ya no está autorizado');
    assert.equal(e.peticion(urls[2],{}).length,0,'otro origen de mensaje rechazado');
    assert.match(acciones.children.find(n=>n.textContent==='Descarga alternativa').href,/^blob:/);
    cerrarPanelDescarga(true);
    assert.equal(e.receptores.size,0);assert.equal(e.peticion(urls[2]).length,0);
  }finally{e.limpiar();}
});
test('Excel real de Notas y Asistencia: contenido ZIP XLSX, datos esperados, descarga virtual repetida',async()=>{
  const e=entorno(),ctx={console,atob,btoa,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,Blob,setTimeout,clearTimeout,navigator:{userAgent:'Android'}};
  ctx.window=ctx;ctx.self=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../vendor/xlsx.bundle.js',import.meta.url),'utf8'),ctx);
  const X=ctx.XLSX;globalThis.XLSX=X;window.XLSX=X;
  globalThis.localStorage={getItem:()=>''};
  const db=dbDesdeTablas(tablasBase());
  try{
    for(const [fn,prefijo] of [[exportarSabanaExcel,'Registro_Central'],[exportarAsistenciaExcel,'Asistencia']]){
      fn(db,'c1','k1','p1');
      const acciones=e.body.children[0].children[3],enlace=acciones.children[0];
      await esperar(()=>acciones.children.some(n=>n.textContent==='Descarga alternativa'));
      let nombreAnterior='';
      for(let i=0;i<3;i++){
        enlace.click();
        const [d]=e.peticion(enlace.href);
        assert.ok(d);assert.ok(d.archivo.startsWith(prefijo));assert.notEqual(d.archivo,nombreAnterior);nombreAnterior=d.archivo;
        assert.match(d.archivo,/\.xlsx$/);
        assert.equal(d.blob.type,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        const bytes=new Uint8Array(await d.blob.arrayBuffer());
        assert.deepEqual([...bytes.slice(0,4)],[80,75,3,4]);
        const libro=X.read(bytes,{type:'array'});
        assert.ok(libro.SheetNames.length);
        const texto=JSON.stringify(X.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]],{header:1}));
        assert.ok(texto.includes('PEREZ ANA'));
      }
      cerrarPanelDescarga(true);
    }
  }finally{e.limpiar();delete globalThis.XLSX;}
});
