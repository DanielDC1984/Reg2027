import test from 'node:test';
import assert from 'node:assert/strict';
import {papelPDF,sufijoPapelPDF,leerNivelPDF,obtenerNivelPDF,configurarNivelPDF,expandirAnioEscolaridad} from '../js/formato-pdf.js';
import {requiereDescargaManual,nombreDescargaMovil,guardarPDF,guardarExcel,cerrarPanelDescarga} from '../js/descargas.js';
test('oficio exacto y migración de A3, nunca confundir con legal de 14 pulgadas',()=>{
  assert.deepEqual(papelPDF('oficio'),[215.9,330.2]);
  assert.deepEqual(papelPDF('a3'),[215.9,330.2]);
  assert.deepEqual(papelPDF('habitual',true),[215.9,330.2]);
  assert.equal(papelPDF('habitual'),'letter');
  assert.equal(sufijoPapelPDF('oficio'),'_Oficio');
  assert.equal(expandirAnioEscolaridad('1RO A'),'PRIMERO - A');
  assert.equal(expandirAnioEscolaridad('6TO B'),'SEXTO - B');
});
test('nivel predeterminado, selección local, nivel explícito y omisión',()=>{
  const m=new Map(), eventos={}, el={addEventListener:(e,fn)=>eventos[e]=fn};
  globalThis.localStorage={getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)};
  globalThis.document={getElementById:()=>el};
  assert.equal(leerNivelPDF(),'secundaria');
  assert.equal(obtenerNivelPDF(),'SECUNDARIA COMUNITARIA PRODUCTIVA');
  configurarNivelPDF();
  el.value='primaria';eventos.change();
  assert.equal(obtenerNivelPDF(),'PRIMARIA COMUNITARIA VOCACIONAL');
  assert.equal(obtenerNivelPDF('inicial'),'INICIAL EN FAMILIA COMUNITARIA');
  el.value='omitir';eventos.change();assert.equal(obtenerNivelPDF(),'');
  assert.ok(m.has('reg2027_nivel_pdf'));
});
test('descargas explícitas en Android, escritorio asíncrono e iPad',()=>{
  assert.equal(requiereDescargaManual({userAgent:'Android Chrome'},{}),true);
  assert.equal(requiereDescargaManual({userAgent:'Desktop Chrome',userActivation:{isActive:true}},{}),false);
  assert.equal(requiereDescargaManual({userAgent:'Desktop Chrome',userActivation:{isActive:false}},{}),true);
  assert.equal(requiereDescargaManual({userAgent:'Safari',platform:'MacIntel',maxTouchPoints:5},{}),true);
  const n=nombreDescargaMovil('Notas/1.pdf',123,1);
  assert.notEqual(n,nombreDescargaMovil('Notas/1.pdf',123,2));
  assert.match(n,/^Notas_1_\d+_1\.pdf$/);
});
function nodo(tag){
  return {tag,children:[],eventos:{},attributes:{},isConnected:true,
    appendChild(el){this.children.push(el);el.parent=this;},remove(){this.isConnected=false;if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);},
    setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,v){this.eventos[k]=v;},focus(){},showModal(){this.open=true;}};
}
test('Android sin selector nativo: compartir PDF y Excel, enlaces nuevos y cierre seguro',async()=>{
  const body=nodo('body'),prev=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  let compartido;
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'Android Chrome',canShare:()=>true,share:async data=>{compartido=data;}}});
  globalThis.document={body,activeElement:nodo('button'),createElement:nodo};
  globalThis.window={};
  const doc={output:t=>{assert.equal(t,'blob');return new Blob(['%PDF-1.3'],{type:'application/pdf'});},save:()=>assert.fail('no descarga automática')};
  try{
    const uno=guardarPDF(doc,'Notas.pdf');
    const dialog=body.children[0],links=dialog.children[3].children;
    assert.equal(links[0].textContent,'Compartir / guardar');
    assert.ok(!links.some(n=>n.download));
    assert.equal(links[1].href,uno.url);
    assert.equal(links[1].target,'_blank');
    await links[0].eventos.click();
    assert.equal(compartido.files[0].name,uno.archivo);
    links[2].eventos.click();
    assert.equal(body.children.length,0);
    const dos=guardarPDF(doc,'Notas.pdf');
    assert.notEqual(dos.archivo,uno.archivo);assert.notEqual(dos.url,uno.url);
    assert.equal(body.children.length,1);
    assert.match(await (await fetch(dos.url)).text(),/%PDF/);
    const tres=guardarExcel({write:()=>new Uint8Array([80,75]),writeFile:()=>assert.fail('no descarga automática')},{},'Registro.xlsx');
    assert.match(tres.archivo,/\.xlsx$/);assert.equal(body.children.length,1);
    await body.children[0].children[3].children[0].eventos.click();
    assert.equal(compartido.files[0].type,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.equal((await fetch(tres.url)).headers.get('content-type'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    cerrarPanelDescarga(true);
    assert.equal(body.children.length,0);
    await assert.rejects(fetch(uno.url));await assert.rejects(fetch(dos.url));await assert.rejects(fetch(tres.url));
  }finally{cerrarPanelDescarga(true);if(prev)Object.defineProperty(globalThis,'navigator',prev);else delete globalThis.navigator;}
});
