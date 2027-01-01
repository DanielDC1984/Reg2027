import { iniciarMedicionSync } from './diagnostico-sync.js';
import { CONFIG } from './config.js';
import { particionarDB, huellasPartes, aplicarDelta, esDBCompleta } from './sync-incremental.js';
import {
  guardarDBLocal,
  obtenerDBLocal,
  obtenerColaOffline,
  guardarColaOffline,
  encolarOperacion,
  obtenerToken,
  cerrarSesionDocente,
  obtenerVersiones,
  guardarVersiones,
  obtenerConflictos,
  guardarConflictos, obtenerErroresCola, guardarErroresCola, esperarGuardado, marcaCambiosDBLocal
} from './storage.js';

// Acciones públicas: NO se les adjunta el token de sesión docente.
const ACCIONES_PUBLICAS = new Set(['consultarPortalEstudiante', 'verificarInforme', 'iniciarSesion']);

let procesandoCola = false;
let generacionEnvio=0;

// ---------------------------------------------------------------------------
// Control de conflictos entre dispositivos
// Cada nota/asistencia tiene una versión (ACTUALIZADO). Al guardar se envía BASE = la versión que este
// dispositivo vio al editar; si otro dispositivo la cambió antes, el servidor devuelve un conflicto
// en lugar de sobrescribir, y el docente decide (ver conflictos.js).
// ---------------------------------------------------------------------------
export const LOTES_VERSIONADOS = {
  guardarCalificacionesLote: { lista: 'notas', tabla: 'Calificaciones', local: 'calificaciones', campos: ['ID_EST', 'ID_ACT'], valores: ['NOTA'] },
  guardarAuxNotasLote: { lista: 'notas', tabla: 'AuxNotas', local: 'auxNotas', campos: ['ID_EST', 'ID_SUB'], valores: ['NOTA'] },
  guardarAsistenciaLote: { lista: 'registros', tabla: 'Asistencia', local: 'asistencia', campos: ['ID_EST', 'ID_CURSO', 'FECHA'], valores: ['ESTADO'] },
  guardarAsesorNotasLote: { lista: 'notas', tabla: 'AsesorNotas', local: 'asesorNotas', campos: ['ID_EST', 'ID_AREA_ASESOR'], valores: ['T1', 'T2', 'T3', 'T4'] }
};
const CONFIG_POR_TABLA = Object.fromEntries(Object.entries(LOTES_VERSIONADOS).map(([accion, c]) => [c.tabla, { ...c, accion }]));

const textoClave = (campos, obj) => campos.map(c => String(obj[c] ?? '').trim()).join('__');
export const claveVersion = (cfg, obj) => `${cfg.tabla}|${textoClave(cfg.campos, obj)}`;

function adjuntarBase(action, extraData) {
  const cfg = LOTES_VERSIONADOS[action];
  if (!cfg || !Array.isArray(extraData?.[cfg.lista])) return extraData;
  const versiones = obtenerVersiones();
  return {
    ...extraData,
    [cfg.lista]: extraData[cfg.lista].map(it => (it.BASE !== undefined ? it : { ...it, BASE: versiones[claveVersion(cfg, it)] ?? '' }))
  };
}

export function reconstruirVersiones(datos, borradas = {}, revision = '') {
  const mapa = { ...borradas };
  if(revision) mapa.__revisionDatos=String(revision);
  Object.values(LOTES_VERSIONADOS).forEach(cfg => {
    (datos?.[cfg.local] || []).forEach(fila => {
      const v = String(fila.ACTUALIZADO ?? '').trim();
      if (v) mapa[claveVersion(cfg, fila)] = v;
      else delete mapa[claveVersion(cfg, fila)];
    });
  });
  const anterior=obtenerVersiones();
  const iguales=Object.keys(anterior).length===Object.keys(mapa).length && Object.keys(mapa).every(k=>anterior[k]===mapa[k]);
  if(!iguales) guardarVersiones(mapa);
  return !iguales;
}

// Procesa la respuesta de un guardado por lote: actualiza versiones y registra conflictos.
function procesarRespuestaVersionada(action, resp, propias) {
  const cfg = LOTES_VERSIONADOS[action];
  if (!cfg || !resp || !resp.ok) return;

  const enConflicto = new Set((resp.conflictos || []).map(c => `${cfg.tabla}|${textoClave(cfg.campos, c.clave)}`));
  const versiones = obtenerVersiones();
  Object.entries(resp.versiones || {}).forEach(([k, v]) => {
    const clave = `${cfg.tabla}|${k}`;
    if (enConflicto.has(clave)) return;   // mientras no se resuelva, la base sigue siendo la vieja
    if (v === '') delete versiones[clave]; else versiones[clave] = String(v);
    if (propias) propias[clave] = String(v);
  });
  guardarVersiones(versiones);

  if (resp.conflictos && resp.conflictos.length) {
    const lista = obtenerConflictos();
    resp.conflictos.forEach(c => {
      const id = `${c.tabla}|${textoClave(CONFIG_POR_TABLA[c.tabla].campos, c.clave)}`;
      const sin = lista.filter(x => x.id !== id);   // si ya había uno de la misma nota, se reemplaza por el más reciente
      sin.push({ ...c, id, detectado: new Date().toISOString() });
      lista.length = 0;
      lista.push(...sin);
    });
    guardarConflictos(lista);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('conflictos-notas'));
  }
}

// Los envíos se serializan: cada uno toma la versión que dejó el anterior (evita falsos conflictos).
let cadenaEnvios = Promise.resolve();
function serializar(fn) {
  const p = cadenaEnvios.then(fn, fn);
  cadenaEnvios = p.catch(() => {});
  return p;
}

// 'local' = ingreso sin internet: todavía no hay sesión en la nube.
const tokenNube = () => {
  const t = obtenerToken();
  return t === 'local' ? '' : t;
};

export function haySesionNube() {
  return Boolean(tokenNube());
}

// opciones.sinCerrarSesion: si el servidor dice que la sesión venció, NO se cierra la sesión local ni se muestra
// la pantalla de PIN; quien llama decide qué hacer (p. ej. generar un PDF sin QR).
export async function llamarServidor(action, extraData = {}, opciones = {}) {
  const payload = { action, revisionDatos: obtenerVersiones().__revisionDatos || '', ...extraData, seguridadCliente: 2 };
  if (!ACCIONES_PUBLICAS.has(action)) payload.token = tokenNube();

  const medir=opciones.medicion;
  const inicio=globalThis.performance?.now?.()??Date.now();
  if(medir) medir.solicitud();
  const res = await fetch(CONFIG.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    keepalive: action === 'cerrarSesion',
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(60000) : undefined
  });
  let data,tamano=null;
  if(medir&&typeof res.text==='function'){
    const texto=await res.text();
    tamano=new TextEncoder().encode(texto).byteLength;
    data=JSON.parse(texto);
  }else{
    data=await res.json();
    if(medir) tamano=new TextEncoder().encode(JSON.stringify(data)).byteLength;
  }
  if(medir) medir.recibir({tamano,duracion:Math.max(0,(globalThis.performance?.now?.()??Date.now())-inicio),servidor:data?.medicionSync});
  if (data && data.sesionInvalida && !opciones.sinCerrarSesion) {
    // El servidor ya no reconoce la sesión: se cierra y la app pide el PIN de nuevo.
    cerrarSesionDocente();
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('sesion-expirada'));
  }
  return data;
}

export function iniciarSesionServidor(pin) {
  return llamarServidor('iniciarSesion', { pin });
}

function notificarEstadoSync(motivo) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('estado-sincronizacion',{detail:{motivo}}));
}
function encolarConAviso(operacion,motivo) {
  encolarOperacion(operacion);
  notificarEstadoSync(motivo);
}
export function esErrorTemporal(resp) {
  return Boolean(resp && (resp.transitorio || resp.recuperacionPendiente || esErrorDePin(resp) || /error interno del servidor/i.test(String(resp.error||''))));
}
function esErrorDePin(resp) {
  if (resp && resp.sesionInvalida) return true;
  return Boolean(resp && resp.error && /PIN|intentos|ocupado|sesi[oó]n/i.test(String(resp.error)));
}

export function sincronizarTodoDesdeNube(opciones={}) {
  return serializar(async()=>{
    const medicion=iniciarMedicionSync();
    let resp;
    try {
      resp=await sincronizarInterno({...opciones,medicion});
      return resp;
    } finally {
      medicion.terminar(resp);
    }
  });
}
async function sincronizarInterno({forzarCompleta=false,protegerEdicion=false,medicion}={}) {
  if (!navigator.onLine) return {ok:false,offline:true};
  if (!tokenNube()) return {ok:false,sinSesion:true,error:'Sin sesión. Ingrese su PIN.'};
  const generacion=generacionEnvio, token=tokenNube();
  await procesarColaInterna();
  if (!tokenNube()||tokenNube()!==token) return {ok:false,sinSesion:true,error:'Sesión vencida.'};
  const marca=marcaCambiosDBLocal();
  const base=obtenerDBLocal();
  const revision=String(obtenerVersiones().__revisionDatos||'');
  let solicitud=null, partes=null, huellas=null;
  if(!forzarCompleta && base.colegios.length && esDBCompleta(base)) {
    try {
      partes=particionarDB(base);
      huellas=await huellasPartes(partes);
      solicitud={version:1,revision,huellas};
    } catch { /* navegador antiguo o cálculo fallido: descarga completa segura */ }
  }

  const pedir=(delta)=>llamarServidor('obtenerTodo',{medicionSync:true,...(delta?{syncDelta:delta}:{})},{medicion});
  let resp=await pedir(solicitud);
  if(!resp.ok) return resp;
  let datos, cambios=null;
  if(resp.modoSync==='incremental') {
    try {
      if(!solicitud) throw new Error('No se solicitó un delta');
      const delta=await aplicarDelta(resp,base,partes,huellas,revision);
      datos=delta.db;cambios=delta.cambios;
    } catch {
      // Una respuesta parcial incompleta, incompatible o corrupta nunca pisa la base.
      resp=await pedir(null);
      if(!resp.ok) return resp;
      if(resp.modoSync==='incremental') return {ok:false,error:'No se pudo confirmar la base completa. Intente sincronizar de nuevo.'};
    }
  }
  if(!datos) datos=resp.db||resp.datos; // compatible con el backend Fase 2
  if(!esDBCompleta(datos)) return {ok:false,error:'El servidor no devolvió una base completa válida. Se conservó la copia local.'};

  const pendientes=obtenerColaOffline().length;
  const editando=protegerEdicion && typeof document!=='undefined' && document.activeElement?.matches?.('input.celda-nota-excel,input.celda-nota-asesor,input:not([type=button]):not([type=submit]),textarea,[contenteditable=true]');
  if(editando || pendientes || generacion!==generacionEnvio || marca!==marcaCambiosDBLocal() || tokenNube()!==token) {
    // Puede haber ediciones hechas mientras viajaba la respuesta, todavía sin cola.
    return {...resp,pendientes,diferida:true,sinCambios:false};
  }
  const cambioDB=cambios===null ? JSON.stringify(base)!==JSON.stringify(datos) : cambios>0;
  if(cambioDB) guardarDBLocal(datos);
  const cambioVersiones=reconstruirVersiones(datos,resp.versionesBorradas,resp.revisionDatos);
  return {...resp,db:datos,bloquesActualizados:cambios,sinCambios:!cambioDB&&!cambioVersiones};
}

export function enviarConRespaldoOffline(action, extraDataOriginal = {}) {
  generacionEnvio++;
  const revisionDatos=obtenerVersiones().__revisionDatos || '';
  const datos=JSON.parse(JSON.stringify({ revisionDatos, ...extraDataOriginal }));
  return serializar(() => enviarInterno(action, datos));
}

async function enviarInterno(action, extraDataOriginal) {
  // La base (versión vista) se fija AHORA, al momento de editar, aunque el envío quede en cola.
  const extraData = adjuntarBase(action, { revisionDatos: obtenerVersiones().__revisionDatos || '', ...extraDataOriginal });

  if (!navigator.onLine || !tokenNube()) {
    encolarConAviso({ action, extraData });
    return { ok: true, encolado: true };
  }

  // Mantener el orden: si hay operaciones viejas pendientes, se intentan primero.
  if (obtenerColaOffline().length > 0) {
    await procesarColaInterna();
    if (obtenerColaOffline().length > 0) {
      encolarConAviso({ action, extraData });
      return { ok: true, encolado: true };
    }
  }

  try {
    const resp = await llamarServidor(action, extraData);
    if (!resp.ok && (!resp.error || esErrorTemporal(resp))) {
      encolarConAviso({ action, extraData },resp.error || 'Error temporal del servidor');
      return { ok: true, encolado: true, aviso: resp.error || '' };
    }
    if (!resp.ok) {
      await archivarRechazos([{ action, extraData, error: resp.error, fecha: new Date().toISOString() }]);
    } else procesarRespuestaVersionada(action, resp);
    notificarEstadoSync();
    return resp;
  } catch {
    encolarConAviso({ action, extraData });
    return { ok: true, encolado: true };
  }
}

// Agrupar sólo operaciones consecutivas de la MISMA tabla/revisión y celdas distintas.
// Un lote inválido se reintenta por separado para identificar el rechazo real.
function grupoCola(cola, inicio) {
  const primero=cola[inicio], cfg=LOTES_VERSIONADOS[primero.action];
  if(!cfg) return [primero];
  const grupo=[], vistas=new Set();
  const revision=String(primero.extraData?.revisionDatos||'');
  let total=0;
  for(let i=inicio;i<cola.length;i++){
    const op=cola[i], extra=op.extraData||{}, filas=extra[cfg.lista];
    if(op.action!==primero.action || String(extra.revisionDatos||'')!==revision||!Array.isArray(filas)||!filas.length||total+filas.length>100) break;
    // No combinar opciones desconocidas ni registros con claves ambiguas.
    if(Object.keys(extra).some(k=>k!=='revisionDatos'&&k!==cfg.lista)) break;
    if(filas.some(f=>!f||typeof f!=='object'||Array.isArray(f)||cfg.campos.some(c=>String(f[c]??'').trim()===''))) break;
    const claves=filas.map(f=>claveVersion(cfg,f));
    if(new Set(claves).size!==claves.length||claves.some(k=>vistas.has(k))) break;
    claves.forEach(k=>vistas.add(k));total+=filas.length;grupo.push(op);
  }
  return grupo.length?grupo:[primero];
}

export function procesarColaPendiente() {
  return serializar(procesarColaInterna);
}
async function procesarColaInterna() {
  if (procesandoCola || !navigator.onLine || !tokenNube()) return 0;
  const cola = obtenerColaOffline();
  if (!cola.length) return 0;

  procesandoCola = true;
  const resueltos = new Set();
  const conError = [];
  const propias = {};   // versiones que dejaron MIS propias operaciones en esta pasada
  let sincronizados = 0, motivoPendiente = '';

  try {
    const enviarUno=async item=>{
      const resp=await llamarServidor(item.action,rebasar(item,propias));
      if(resp.ok) {
        procesarRespuestaVersionada(item.action,resp,propias);
        resueltos.add(item.idOp);sincronizados++;
      } else if(!resp.error||esErrorTemporal(resp)) {
        motivoPendiente=resp.error||'Error temporal del servidor';return false;
      } else {
        const rechazo={...item,error:resp.error||'desconocido',fecha:new Date().toISOString()};
        await archivarRechazos([rechazo],false);
        conError.push(rechazo);resueltos.add(item.idOp);
      }
      return true;
    };

    for(let i=0;i<cola.length;){
      const grupo=grupoCola(cola,i);
      try {
        if(grupo.length===1){
          if(!await enviarUno(grupo[0])) break;
        } else {
          const cfg=LOTES_VERSIONADOS[grupo[0].action];
          const extras=grupo.map(op=>rebasar(op,propias));
          const resp=await llamarServidor(grupo[0].action,{
            revisionDatos:extras[0].revisionDatos||'',
            [cfg.lista]:extras.flatMap(x=>x[cfg.lista])
          });
          if(resp.ok) {
            procesarRespuestaVersionada(grupo[0].action,resp,propias);
            grupo.forEach(op=>resueltos.add(op.idOp));sincronizados+=grupo.length;
          } else if(!resp.error||esErrorTemporal(resp)) {
            motivoPendiente=resp.error||'Error temporal del servidor';break;
          } else {
            // La validación de Fase 2 es previa e íntegra: separar para salvar
            // las operaciones válidas y conservar el error exacto de cada inválida.
            let continuar=true;
            for(const op of grupo) if(!await enviarUno(op)){continuar=false;break;}
            if(!continuar) break;
          }
        }
        i+=grupo.length;
      } catch {
        motivoPendiente='No se pudo confirmar la conexión con el servidor.';break;
      }
    }
  } finally {
    // Releer la cola actual: pudieron encolarse operaciones nuevas mientras se procesaba.
    const actual = obtenerColaOffline().filter(op => !resueltos.has(op.idOp));
    guardarColaOffline(actual);
    if (conError.length) {
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('operaciones-rechazadas', {detail:{cantidad:conError.length}}));
    }
    procesandoCola = false;
    notificarEstadoSync(motivoPendiente);
  }
  return sincronizados;
}

// Si dos cambios en cola tocan la misma nota, el segundo parte de la versión que dejó el primero
// (porque lo único que cambió fue mi propio cambio anterior), así no se marca un falso conflicto.
function rebasar(item, propias) {
  const cfg = LOTES_VERSIONADOS[item.action];
  const extraData = { revisionDatos: '', ...item.extraData }; // las colas heredadas pertenecen a la revisión anterior
  if (!cfg || !Array.isArray(extraData[cfg.lista])) return extraData;
  return {
    ...extraData,
    [cfg.lista]: extraData[cfg.lista].map(it => {
      const k = claveVersion(cfg, it);
      return (it.BASE !== undefined && propias[k] !== undefined) ? { ...it, BASE: propias[k] } : it;
    })
  };
}

// Los cambios rechazados se conservan antes de retirarlos de la cola.
async function archivarRechazos(registros, avisar = true) {
  const previos = obtenerErroresCola();
  const nuevos = registros.filter(r => !r.idOp || !previos.some(p => p.idOp === r.idOp));
  guardarErroresCola([...previos, ...nuevos]);
  if (!(await esperarGuardado())) throw new Error('No se pudo guardar el registro de rechazos. Se conservará la cola.');
  if (avisar && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('operaciones-rechazadas', {detail:{cantidad:registros.length}}));
}

export async function esperarEnvios() {
  await cadenaEnvios;
  // Un reenvío de cola iniciado por el evento online puede estar activo.
  while (procesandoCola) await new Promise(r=>setTimeout(r, 100));
  return esperarGuardado();
}
