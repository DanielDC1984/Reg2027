// Simulador mínimo de transacciones IndexedDB para comprobar la integración del cifrado.
// No sustituye al navegador ni a los tests existentes con fake-indexeddb.
import test from 'node:test';
import assert from 'node:assert/strict';
import {BOVEDA_ID} from '../js/boveda.js';
import {dbDesdeTablas,tablasBase} from './helpers/datos.mjs';
const disco=new Map(), ls=new Map();
let fallo=false;
globalThis.localStorage={getItem:k=>ls.get(k)??null,setItem:(k,v)=>ls.set(k,String(v)),removeItem:k=>ls.delete(k)};
globalThis.indexedDB={open(){
  const req={};
  setTimeout(()=>{
    req.result={close(){},transaction(_store,modo){
      const tx={}; const copia=new Map([...disco].map(([k,v])=>[k,structuredClone(v)]));
      tx.objectStore=()=>({
        getAllKeys(){return {result:[...copia.keys()]}},
        getAll(){return {result:[...copia.values()].map(v=>structuredClone(v))}},
        put(v,k){copia.set(k,structuredClone(v))},
        delete(k){copia.delete(k)}
      });
      setTimeout(()=>{
        if(modo==='readwrite'){
          if(fallo){tx.error=new Error('fallo simulado');tx.onabort?.();return}
          disco.clear();for(const [k,v] of copia)disco.set(k,v);
        }
        tx.oncomplete?.();
      },0);
      return tx;
    }};
    req.onsuccess?.();
  },0);
  return req;
}};
const A=await import('../js/storage.js');
const CLAVE='Boveda-Prueba-27', NUEVA='Boveda-Nueva-27';
async function limpiar(){await A.__reiniciarAlmacenamientoParaPruebas();disco.clear();ls.clear();fallo=false;A.prepararAlmacenamientoSeguro()}
test('migración atómica: IndexedDB heredada, cola y rescate; desbloqueo local sin contraseña en disco',async()=>{
  await limpiar();
  const db=dbDesdeTablas(tablasBase());
  disco.set('reg_pedagogico_db_v1',JSON.stringify(db));
  ls.set('reg_pedagogico_cola_v1',JSON.stringify([{idOp:'1',action:'guardarColegio'}]));
  ls.set('reg_pedagogico_db_v1',JSON.stringify({...db,estudiantes:[]}));
  ls.set('reg_pedagogico_token_v1','antiguo');
  assert.equal(A.obtenerDBLocal().estudiantes.length,0);
  assert.equal(ls.has('reg_pedagogico_db_v1'),true);
  const r=await A.abrirAlmacenamientoSeguro(CLAVE,{permitirMigracion:true});
  assert.equal(r.rescates,1);
  assert.equal(A.obtenerDBLocal().estudiantes.length,5);
  assert.equal(A.obtenerColaOffline().length,1);
  assert.deepEqual([...disco.keys()],[BOVEDA_ID]);
  assert.ok(!ls.has('reg_pedagogico_db_v1')&&!ls.has('reg_pedagogico_cola_v1'));
  A.guardarToken('token-de-prueba');
  assert.equal(ls.get('reg_pedagogico_token_v1'),undefined);
  A.encolarOperacion({action:'guardarEstudiante',extraData:{}});
  assert.equal(await A.esperarGuardado(),true);
  assert.equal(await A.bloquearAlmacenamientoSeguro(),true);
  assert.equal(A.obtenerToken(),'');
  assert.equal(A.obtenerDBLocal().estudiantes.length,0);
  assert.ok(!Buffer.from(disco.get(BOVEDA_ID).cifrado).includes(Buffer.from('PEREZ ANA')));
  await assert.rejects(A.abrirAlmacenamientoSeguro('clave-equivocada'));
  await A.abrirAlmacenamientoSeguro(CLAVE);
  assert.equal(A.obtenerColaOffline().length,2);
  await A.rotarClaveLocal(NUEVA);
  await A.bloquearAlmacenamientoSeguro();
  await assert.rejects(A.abrirAlmacenamientoSeguro(CLAVE));
  await A.abrirAlmacenamientoSeguro(NUEVA);
  assert.equal(A.obtenerColaOffline().length,2);
  assert.equal(A.obtenerDBLocal().estudiantes.length,5);
  await A.bloquearAlmacenamientoSeguro();
});
test('si falla la migración, no borra el origen ni crea una bóveda incompleta',async()=>{
  await limpiar();
  const db=JSON.stringify(dbDesdeTablas(tablasBase()));
  disco.set('reg_pedagogico_db_v1',db);
  ls.set('reg_pedagogico_cola_v1','[{"idOp":"1"}]');
  fallo=true;
  await assert.rejects(A.abrirAlmacenamientoSeguro(CLAVE,{permitirMigracion:true}));
  assert.equal(disco.get('reg_pedagogico_db_v1'),db);
  assert.ok(ls.has('reg_pedagogico_cola_v1'));
  assert.ok(!disco.has(BOVEDA_ID));
  fallo=false;
  await A.abrirAlmacenamientoSeguro(CLAVE,{permitirMigracion:true});
  assert.equal(A.obtenerColaOffline().length,1);
  await A.bloquearAlmacenamientoSeguro();
});
test('primera apertura sin internet no migra datos en claro',async()=>{
  await limpiar();ls.set('reg_pedagogico_db_v1','{"estudiantes":[]}');
  await assert.rejects(A.abrirAlmacenamientoSeguro(CLAVE),/Primera activación/);
  assert.equal(ls.has('reg_pedagogico_db_v1'),true);
});
