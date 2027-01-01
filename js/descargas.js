// Facilita descargas en navegadores móviles/PWA: un enlace real, activado por un
// toque explícito, después de generar el archivo. El Blob nunca se sube a internet.
let panelActual=null;
const urls=new Map();
let consecutivo=0;
export function requiereDescargaManual(navegador=globalThis.navigator, ventana=globalThis.window) {
  const ua=String(navegador?.userAgent || '');
  const movil=/Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
    (String(navegador?.platform || '')==='MacIntel' && Number(navegador?.maxTouchPoints)>1) ||
    (Number(navegador?.maxTouchPoints)>0 && ventana?.matchMedia?.('(pointer: coarse) and (max-width: 1024px)')?.matches);
  return Boolean(movil || navegador?.userActivation?.isActive === false);
}
export function nombreDescargaMovil(nombre, instante=Date.now(), secuencia=++consecutivo) {
  const limpio=String(nombre || 'Informe').replace(/[\\/\u0000-\u001f<>:"|?*]/g,'_');
  const i=limpio.lastIndexOf('.');
  const base=i>0?limpio.slice(0,i):limpio;
  const ext=i>0?limpio.slice(i):'';
  // Un nombre diferente para cada exportación: no exige sobrescribir la anterior.
  const fecha=new Date(instante).toISOString().replace(/[-:TZ.]/g,'').slice(0,17);
  return `${base}_${fecha}_${secuencia}${ext}`;
}
function revocar(url) {
  const timer=urls.get(url);
  if(timer) clearTimeout(timer);
  if(urls.has(url)) { URL.revokeObjectURL(url); urls.delete(url); }
}
function liberarDespues(url) {
  if(!urls.has(url)) return;
  // No revocar enseguida: algunos gestores leen el archivo después de iniciar la descarga.
  const previo=urls.get(url);if(previo) clearTimeout(previo);
  urls.set(url,setTimeout(()=>revocar(url),60000));
}
export function cerrarPanelDescarga(inmediato=false) {
  const p=panelActual;panelActual=null;
  if(p) {
    p.limpiarRuta?.();
    p.dialog.remove();
    if(inmediato) revocar(p.url); else liberarDespues(p.url);
    if(!inmediato && p.anterior?.isConnected) p.anterior.focus?.({preventScroll:true});
  }
  if(inmediato) for(const url of [...urls.keys()]) revocar(url);
}
function agregar(parent,tag,texto,clase) {
  const el=document.createElement(tag);
  if(texto) el.textContent=texto;
  if(clase) el.className=clase;
  parent.appendChild(el);
  return el;
}
// Chromium/Android puede aceptar un blob: la primera vez y bloquear las
// siguientes. Intentamos una navegación HTTP local con Content-Disposition,
// gestionada por el mismo service worker; mantenemos la vía blob y compartir.
function tokenPrivado() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
}
function activarRutaLocal(panel,blob,archivo,enlace,acciones,estado,nombreVisible) {
  const sw=globalThis.navigator?.serviceWorker;
  const controlador=sw?.controller;
  if(!controlador || typeof MessageChannel==='undefined' || !globalThis.crypto?.getRandomValues) return;
  let canal, timer, ruta=null, intentoActual=null, iframe=null, cancelado=false, preparando=true;
  let timerSolicitud=null, numeroIntento=0, archivoIntento=archivo;
  const token=tokenPrivado();
  const intentos=new Set();
  const recibir=ev=>{
    if(ev.source!==sw.controller || ev.data?.tipo!=='descarga-pedir-v3' || !ev.ports?.[0]) return;
    if(panelActual!==panel || ev.data.token!==token || !intentos.has(ev.data.intento)) return;
    // Una solicitud no autoriza a descargar informes nuevos ni de otra pestaña.
    try { ev.ports[0].postMessage({blob,archivo:archivoIntento}); }catch{return;}
    if(ev.data.intento===intentoActual) {
      clearTimeout(timerSolicitud);
      estado.textContent='El gestor solicitó el archivo. Revise Descargas. Si no aparece, use Compartir / guardar o la descarga alternativa.';
    }
  };
  sw.addEventListener('message',recibir);
  panel.limpiarRuta=()=>{
    cancelado=true;clearTimeout(timer);clearTimeout(timerSolicitud);
    canal?.port1.close();sw.removeEventListener('message',recibir);
    intentos.clear();iframe?.remove();
  };
  // Confirmar que la versión nueva del SW tiene la ruta antes de ofrecerla.
  enlace.setAttribute('aria-disabled','true');
  estado.textContent='Preparando descarga local…';
  const listo=()=>{
    preparando=false;
    enlace.removeAttribute('aria-disabled');
    if(!ruta && !cancelado) estado.textContent='Descarga directa disponible. Si Android no la guarda, use Compartir / guardar.';
  };
  try {
    canal=new MessageChannel();
    timer=setTimeout(()=>{canal.port1.close();listo();},1800);
    canal.port1.onmessage=ev=>{
      clearTimeout(timer);canal.port1.close();
      if(cancelado || panelActual!==panel) return;
      if(ev.data?.tipo!=='descarga-cliente-v3' || !/^[A-Za-z0-9_-]{1,200}$/.test(ev.data.id)){listo();return;}
      try {
        const base=new URL(ev.data.base);
        if(base.origin!==window.location.origin || !base.pathname.endsWith('/__descarga_local__/')){listo();return;}
        ruta=new URL(ev.data.id+'/'+token+'/',base);
        const alternativo=agregar(acciones,'a','Descarga alternativa','descarga-secundaria');
        alternativo.href=panel.url;alternativo.download=archivo;
        alternativo.addEventListener('click',()=>{estado.textContent='Descarga alternativa solicitada. Revise Descargas.';});
        // Mantener Cerrar al final (si el DOM lo permite).
        if(acciones.lastElementChild===alternativo && panel.botonCerrar) acciones.appendChild(panel.botonCerrar);
        estado.textContent='Toque Descargar archivo. Si Android no lo guarda, use Compartir / guardar o la descarga alternativa.';
      }catch { /* El enlace original sigue activo. */ }
      listo();
    };
    controlador.postMessage({tipo:'descarga-identificar-v3'},[canal.port2]);
  }catch { clearTimeout(timer);canal?.port1.close();listo(); }
  enlace.addEventListener('click',ev=>{
    if(preparando){ev.preventDefault();estado.textContent='Preparando descarga local; espere un momento.';return;}
    if(!ruta || cancelado || sw.controller!==controlador) {
      enlace.href=panel.url;enlace.download=archivo;enlace.removeAttribute('target');
      return;
    }
    // Cada toque inicia una navegación distinta, con activación real del usuario.
    // No usar atributo download con la URL HTTP: dejar que el SW indique attachment.
    intentoActual=tokenPrivado();intentos.clear();intentos.add(intentoActual);
    // Si se repite el botón dentro del mismo panel, tampoco sobrescribir el nombre.
    numeroIntento++;
    archivoIntento=numeroIntento===1?archivo:archivo.replace(/(\.[^.]+)$/,'_intento'+numeroIntento+'$1');
    nombreVisible.textContent=archivoIntento;
    iframe?.remove();
    iframe=document.createElement('iframe');
    iframe.name='descarga_'+intentoActual;
    iframe.hidden=true;iframe.title='Descarga local';iframe.referrerPolicy='no-referrer';
    iframe.setAttribute('aria-hidden','true');
    panel.dialog.appendChild(iframe);
    enlace.target=iframe.name;
    enlace.href=new URL(intentoActual,ruta).href;
    enlace.removeAttribute('download');
    estado.textContent='Solicitando archivo al gestor de descargas…';
    clearTimeout(timerSolicitud);
    timerSolicitud=setTimeout(()=>{
      if(!cancelado)estado.textContent='No se confirmó que el gestor solicitara el archivo. Pruebe Compartir / guardar o Descarga alternativa.';
    },5000);
  });
}

export function mostrarPanelDescarga(blob,nombre,{pdf=false}={}) {
  cerrarPanelDescarga();
  const archivo=nombreDescargaMovil(nombre);
  const url=URL.createObjectURL(blob);urls.set(url,null);
  const anterior=document.activeElement;
  const dialog=document.createElement('dialog');
  dialog.className='panel-descarga';
  dialog.setAttribute('aria-label','Archivo listo para descargar');
  dialog.setAttribute('role','dialog');
  agregar(dialog,'h2','Archivo listo','text-base font-extrabold text-slate-900');
  const nombreVisible=agregar(dialog,'p',archivo,'text-xs text-slate-600 nombre-descarga');
  const estado=agregar(dialog,'p',pdf?'Toque Descargar. Si el navegador no guarda el archivo, use Abrir PDF o Compartir si están disponibles.':'Toque Descargar. Si el navegador no guarda el archivo, use Compartir si está disponible.','text-xs text-slate-600');
  estado.setAttribute('role','status');
  const acciones=agregar(dialog,'div','','acciones-descarga');
  const enlace=agregar(acciones,'a','Descargar archivo','descarga-primaria');
  enlace.href=url;enlace.download=archivo;
  enlace.addEventListener('click',()=>{estado.textContent='Descarga solicitada. Revise Descargas; puede volver a tocar el botón o usar otra opción.';});
  if(pdf){
    const abrir=agregar(acciones,'a','Abrir PDF','descarga-secundaria');
    abrir.href=url;abrir.target='_blank';abrir.rel='noopener';
  }
  try {
    const file=new File([blob],archivo,{type:blob.type});
    if(navigator.share && navigator.canShare?.({files:[file]})){
      const compartir=agregar(acciones,'button','Compartir / guardar','descarga-secundaria');compartir.type='button';
      compartir.addEventListener('click',async()=>{
        try {await navigator.share({files:[file],title:archivo});}
        catch(e){if(e?.name!=='AbortError')estado.textContent='No se pudo compartir. Puede tocar Descargar archivo.';}
      });
    }
  } catch { /* el navegador no admite compartir archivos */ }
  const cerrar=agregar(acciones,'button','Cerrar','descarga-secundaria');cerrar.type='button';
  cerrar.addEventListener('click',()=>cerrarPanelDescarga());
  dialog.addEventListener('cancel',e=>{e.preventDefault();cerrarPanelDescarga();});
  document.body.appendChild(dialog);panelActual={dialog,url,anterior,botonCerrar:cerrar};
  activarRutaLocal(panelActual,blob,archivo,enlace,acciones,estado,nombreVisible);
  if(typeof dialog.showModal==='function')dialog.showModal();
  else dialog.setAttribute('open','');
  enlace.focus?.({preventScroll:true});
  return {archivo,url};
}
export function guardarPDF(doc,nombre) {
  if(requiereDescargaManual() && globalThis.document?.body && typeof doc.output==='function') {
    return mostrarPanelDescarga(doc.output('blob'),nombre,{pdf:true});
  }
  return doc.save(nombre);
}
export function guardarExcel(XLSX,wb,nombre) {
  if(requiereDescargaManual() && globalThis.document?.body && typeof XLSX.write==='function') {
    const bytes=XLSX.write(wb,{bookType:'xlsx',type:'array',cellStyles:true});
    return mostrarPanelDescarga(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),nombre);
  }
  return XLSX.writeFile(wb,nombre);
}
