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
  agregar(dialog,'p',archivo,'text-xs text-slate-600 nombre-descarga');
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
  document.body.appendChild(dialog);panelActual={dialog,url,anterior};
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
