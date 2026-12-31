import test from 'node:test';
import assert from 'node:assert/strict';
import {crearServidor} from './helpers/servidor-falso.mjs';
import {tablasBase} from './helpers/datos.mjs';
import {nuevaBoveda, descifrarBoveda, cifrarBoveda} from '../js/boveda.js';

const clave='Docente-Local-2027';
function preparar() {
  const s=crearServidor({tablas:tablasBase(),propiedades:{PIN_DOCENTE:clave},ahora:'2027-06-15'});
  const token=s.llamar({action:'iniciarSesion',pin:clave}).token;
  const doc=(action,data={})=>s.llamar({action,token,...data});
  return {s,doc,token};
}
function familia(s,codigo,ci='1111') {
  return s.llamar({action:'consultarPortalEstudiante',ci,codigoFamilia:codigo});
}
test('contraseña débil en propiedades no habilita la API y una fuerte se migra sin texto plano',()=>{
  const debil=crearServidor({propiedades:{PIN_DOCENTE:'2026'}});
  assert.equal(debil.llamar({action:'iniciarSesion',pin:'2026'}).ok,false);
  assert.equal(crearServidor({propiedades:{PIN_DOCENTE:clave}}).llamar({action:'iniciarSesion',pin:clave,seguridadCliente:1}).ok,false);
  const {s,doc}=preparar();
  assert.ok(s.props.get('CREDENCIAL_DOCENTE_V2'));
  assert.equal(s.props.has('PIN_DOCENTE'),false);
  assert.equal(doc('cambiarPinDocente',{nuevoPin:'Otro-Docente-2027',pinActual:'Incorrecta-2027'}).ok,false);
});
test('portal cerrado inicialmente; CI y código obligatorio, renovación y revocación',()=>{
  const {s,doc}=preparar();
  const c1=doc('generarCodigoFamilia',{idEst:'e1'}).codigo;
  assert.match(c1,/^[A-HJ-NP-Z2-9]{5}$/);
  assert.equal(familia(s,c1).ok,false);
  doc('guardarConfigPortal',{portalActivo:true,mostrarConducta:false});
  assert.equal(familia(s,'').ok,false);
  assert.equal(familia(s,c1,'2222').ok,false);
  assert.ok(familia(s,c1).ok);
  assert.ok(s.tabla('AccesosFamilia')[0].HASH_CODIGO.startsWith('v3:'));
  assert.notEqual(s.tabla('AccesosFamilia')[0].HASH_CODIGO,s.ctx.hashSeguridad(c1));
  assert.ok(s.props.has('SECRETO_FAMILIAS_V3'));
  const c2=doc('generarCodigoFamilia',{idEst:'e1'}).codigo;
  assert.notEqual(c1,c2);
  assert.equal(familia(s,c1).ok,false);
  assert.ok(familia(s,c2).ok);
  doc('revocarCodigoFamilia',{idEst:'e1'});
  assert.equal(familia(s,c2).ok,false);
});
test('QR: se rechaza resumen adulterado; respuesta pública mínima y revocación',()=>{
  const {s,doc}=preparar();
  assert.equal(doc('emitirInforme',{idEst:'e1',snapshot:{p:999}}).ok,false);
  assert.equal(s.tabla('Informes').length,0);
  const est=tablasBase().Estudiantes[0];
  const f=s.ctx.construirFichaServidor(s.ss,est).ficha;
  const snapshot={u:f.colegioNombre,g:f.gestion,e:f.estudiante,i:f.ci,r:f.cursoNombre+' ('+f.areaNombre+')',p:f.promedioAnual,s:f.boletinPeriodos.map(b=>[b.periodo,b.notaFinal,b.enDesarrollo?1:0,b.asistenciaPeriodo.pct+'%'])};
  const r=doc('emitirInforme',{idEst:'e1',snapshot});
  assert.ok(r.ok,r.error);
  assert.match(r.cod,/^CP-(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/);
  const v=s.llamar({action:'verificarInforme',cod:r.cod});
  assert.ok(v.ok);
  assert.deepEqual(Object.keys(v.datos).sort(),['alcance','emitido','estado']);
  assert.equal(s.llamar({action:'consultarInformeDocente',cod:r.cod}).ok,false);
  assert.equal(doc('consultarInformeDocente',{cod:r.cod}).datos.p,f.promedioAnual);
  assert.equal(s.llamar({action:'revocarInforme',cod:r.cod}).ok,false);
  assert.ok(doc('revocarInforme',{cod:r.cod}).ok);
  assert.equal(s.llamar({action:'verificarInforme',cod:r.cod}).revocado,true);
  assert.ok(!('accesosFamilia' in doc('obtenerTodo').db));
});
test('GET no admite consulta familiar ni credenciales',()=>{
  const {s}=preparar();
  const r=JSON.parse(s.ctx.doGet({parameter:{accion:'consultarPortalEstudiante',ci:'1111',fechaNac:'2012-05-10'}}).getContent());
  assert.equal(r.ficha,undefined);
});
test('bóveda AES-GCM: conserva datos y cola, clave incorrecta y alteraciones se rechazan',async()=>{
  const mapa=new Map([['db',JSON.stringify({estudiantes:[{nombre:'Estudiante sintético'}]})],['cola','[{"idOp":"o1"}]']]);
  const {registro,clave:llave}=await nuevaBoveda(mapa,clave);
  assert.equal(registro.version,2);
  assert.equal(registro.iv.byteLength,12);
  assert.ok(!Buffer.from(registro.cifrado).includes(Buffer.from('Estudiante sintético')));
  assert.deepEqual((await descifrarBoveda(registro,clave)).mapa,mapa);
  await assert.rejects(descifrarBoveda(registro,'Clave-Equivocada-2027'));
  const malo={...registro,cifrado:registro.cifrado.slice(0)};
  new Uint8Array(malo.cifrado)[0]^=1;
  await assert.rejects(descifrarBoveda(malo,clave));
  const otro=await cifrarBoveda(mapa,llave,registro.sal);
  assert.notDeepEqual(otro.iv,registro.iv);
});

test('mínimo de 7 caracteres: configuración, inicio y cambio de contraseña',()=>{
  const deSeis='Zx8pQ4', deSiete='Zx8pQ4t', otraDeSiete='mW6sL2a';
  const s=crearServidor({tablas:tablasBase(),propiedades:{PIN_DOCENTE:deSeis}});
  assert.equal(s.llamar({action:'iniciarSesion',pin:deSeis}).ok,false);
  s.props.set('PIN_DOCENTE',deSiete);
  assert.equal(s.ctx.configurarCredencialDocente().ok,true);
  assert.equal(s.props.has('PIN_DOCENTE'),false);
  const login=s.llamar({action:'iniciarSesion',pin:deSiete});
  assert.ok(login.ok);
  assert.equal(s.llamar({action:'cambiarPinDocente',token:login.token,pinActual:deSiete,nuevoPin:deSeis}).ok,false);
  assert.equal(s.llamar({action:'cambiarPinDocente',token:login.token,pinActual:deSiete,nuevoPin:otraDeSiete}).ok,true);
  assert.equal(s.llamar({action:'iniciarSesion',pin:otraDeSiete}).ok,true);
});

test('código anterior de 32 caracteres funciona sin nacimiento hasta su renovación',()=>{
  const legacy='AABBCCDDEEFF00112233445566778899';
  const T=tablasBase();
  const s=crearServidor({tablas:T,propiedades:{PIN_DOCENTE:clave}});
  const token=s.llamar({action:'iniciarSesion',pin:clave}).token;
  s.ctx.upsertFila(s.ss,'AccesosFamilia','ID_EST',{ID_EST:'e1',HASH_CODIGO:s.ctx.hashSeguridad(legacy),ACTUALIZADO:''});
  s.llamar({action:'guardarConfigPortal',token,portalActivo:true});
  assert.ok(familia(s,legacy).ok);
  const c=s.llamar({action:'generarCodigoFamilia',token,idEst:'e1'}).codigo;
  assert.equal(familia(s,legacy).ok,false);
  assert.ok(familia(s,c.toLowerCase()).ok);
});
test('generar códigos únicos y no reconstruir un secreto perdido',()=>{
  const {s,doc}=preparar();
  const c1=doc('generarCodigoFamilia',{idEst:'e1'}).codigo;
  const c2=doc('generarCodigoFamilia',{idEst:'e2'}).codigo;
  assert.notEqual(c1,c2);
  s.props.delete('SECRETO_FAMILIAS_V3');
  assert.equal(doc('generarCodigoFamilia',{idEst:'e1'}).ok,false);
});

test('fallos familiares persisten sin caché y el PDF comparte el límite; la ventana expirada permite consultar',()=>{
  const {s,doc}=preparar();
  doc('guardarConfigPortal',{portalActivo:true});
  const c=doc('generarCodigoFamilia',{idEst:'e1'}).codigo;
  const mal=c==='AAAAA'?'BBBBB':'AAAAA';
  for(let i=0;i<5;i++) {
    assert.equal(s.llamar({action:'emitirInforme',ci:'1111',codigoFamilia:mal}).ok,false);
    s.cache.clear();
  }
  assert.match(familia(s,c).error,/Demasiados intentos/);
  const cuenta=JSON.parse(s.props.get('INTENTOS_FAMILIAS_V3'));
  cuenta.hasta=0;
  s.props.set('INTENTOS_FAMILIAS_V3',JSON.stringify(cuenta));
  assert.ok(familia(s,c).ok);
});
