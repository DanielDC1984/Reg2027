// Guardado de archivos en navegadores móviles/PWA. El selector nativo escribe
// directamente en un archivo elegido por el usuario; no usa el gestor de descargas.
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
    p.cancelarGuardado?.();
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
// Chrome Android 132+ expone esta API en contextos seguros. Comprobar la
// capacidad real, no asumir que existe por la versión o el user-agent.
export function admiteGuardadoNativo(ventana=globalThis.window) {
  return typeof ventana?.showSaveFilePicker==='function';
}
function datosTipo(pdf) {
  return pdf
    ? {description:'Documento PDF',accept:{'application/pdf':['.pdf']}}
    : {description:'Libro de Excel',accept:{'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']}};
}
function admiteCompartir(blob,archivo,navegador=globalThis.navigator) {
  try {
    if(typeof navegador?.share!=='function' || typeof navegador?.canShare!=='function') return false;
    return navegador.canShare({files:[new File([blob],archivo,{type:blob.type})]})===true;
  }catch{return false;}
}
export function mostrarPanelDescarga(blob,nombre,{pdf=false}={}) {
  cerrarPanelDescarga();
  const archivo=nombreDescargaMovil(nombre);
  const url=URL.createObjectURL(blob);urls.set(url,null);
  const anterior=document.activeElement;
  const dialog=document.createElement('dialog');
  dialog.className='panel-descarga';
  dialog.setAttribute('aria-label','Archivo listo para guardar');
  dialog.setAttribute('role','dialog');
  agregar(dialog,'h2','Archivo listo','text-base font-extrabold text-slate-900');
  const nombreVisible=agregar(dialog,'p',archivo,'text-xs text-slate-600 nombre-descarga');
  const selector=admiteGuardadoNativo();
  const compartirDisponible=admiteCompartir(blob,archivo);
  const instruccion=selector
    ? 'Elige una carpeta y pulsa Guardar en el selector de tu dispositivo.'
    : compartirDisponible
      ? 'Elige una aplicación de archivos para guardarlo en tu dispositivo.'
      : pdf
        ? 'Abre el PDF y guárdalo desde el visor. Este navegador no ofrece guardado nativo.'
        : 'Este navegador no ofrece guardado nativo ni permite compartir este archivo. Actualiza Chrome o intenta la descarga del navegador.';
  const estado=agregar(dialog,'p',instruccion,'text-xs text-slate-600');
  estado.setAttribute('role','status');
  const acciones=agregar(dialog,'div','','acciones-descarga');
  const panel={dialog,url,anterior};
  let activo=true,ocupado=false,numeroIntento=0,escritor=null,cerrandoEscritor=false;
  let principal=null,botonGuardar=null,botonCompartir=null;
  const siguienteNombre=()=>{
    numeroIntento++;
    return numeroIntento===1?archivo:nombreDescargaMovil(nombre);
  };
  const sigueActivo=()=>activo&&panelActual===panel;
  const ocupar=valor=>{
    ocupado=valor;
    if(botonGuardar)botonGuardar.disabled=valor;
    if(botonCompartir)botonCompartir.disabled=valor;
  };
  const estadoActivo=texto=>{if(sigueActivo())estado.textContent=texto;};
  panel.cancelarGuardado=()=>{
    activo=false;
    // Si se abandona la sesión durante una escritura pendiente, no terminar un
    // archivo que no llegó a confirmarse (una copia ya guardada no se elimina).
    if(escritor&&!cerrandoEscritor){
      try{Promise.resolve(escritor.abort?.()).catch(()=>{});}catch{}
      escritor=null;
    }
  };

  if(selector){
    botonGuardar=agregar(acciones,'button','Guardar en el dispositivo','descarga-primaria');
    botonGuardar.type='button';principal=botonGuardar;
    botonGuardar.addEventListener('click',async()=>{
      if(ocupado||!sigueActivo())return;
      ocupar(true);
      const sugerido=siguienteNombre();
      let escritura=null;
      try{
        estadoActivo('Selecciona dónde guardar el archivo.');
        // Debe invocarse dentro del toque del usuario, antes de cualquier await.
        const handle=await window.showSaveFilePicker({suggestedName:sugerido,types:[datosTipo(pdf)]});
        if(!sigueActivo())return;
        estadoActivo('Guardando archivo…');
        escritura=await handle.createWritable();
        if(!sigueActivo()){
          try{await escritura.abort?.();}catch{}
          return;
        }
        escritor=escritura;
        await escritura.write(blob);
        if(!sigueActivo())return;
        cerrandoEscritor=true;
        await escritura.close();
        escritor=null;
        const real=handle.name||sugerido;
        if(sigueActivo()){
          nombreVisible.textContent=real;
          estado.textContent='Archivo guardado: '+real+'. Puedes guardarlo de nuevo o cerrar el panel.';
        }
      }catch(error){
        if(escritura && escritor===escritura){
          try{await escritura.abort?.();}catch{}
          escritor=null;
        }
        if(error?.name==='AbortError'){
          estadoActivo('Guardado cancelado. Puedes volver a intentarlo.');
        }else{
          const alternativa=compartirDisponible?'Prueba Compartir / guardar.':pdf?'Prueba Abrir PDF.':'Actualiza Chrome o intenta la descarga del navegador.';
          estadoActivo('No se pudo guardar el archivo ('+String(error?.name||'Error')+'). '+alternativa);
        }
      }finally{
        cerrandoEscritor=false;
        ocupar(false);
      }
    });
  }

  if(compartirDisponible){
    botonCompartir=agregar(acciones,'button','Compartir / guardar',principal?'descarga-secundaria':'descarga-primaria');
    botonCompartir.type='button';principal||=botonCompartir;
    botonCompartir.addEventListener('click',async()=>{
      if(ocupado||!sigueActivo())return;
      ocupar(true);
      const sugerido=siguienteNombre();
      try{
        const file=new File([blob],sugerido,{type:blob.type});
        // No afirmar que el destino guardó el archivo: compartir no lo garantiza.
        await navigator.share({files:[file],title:sugerido});
        estadoActivo('Archivo entregado a la opción seleccionada. Verifica que se haya guardado.');
      }catch(e){
        estadoActivo(e?.name==='AbortError'?'Compartir cancelado.':'No se pudo compartir. '+(selector?'Prueba Guardar en el dispositivo.':pdf?'Prueba Abrir PDF.':'Prueba la descarga del navegador.'));
      }finally{ocupar(false);}
    });
  }

  if(pdf){
    const abrir=agregar(acciones,'a','Abrir PDF',principal?'descarga-secundaria':'descarga-primaria');
    abrir.href=url;abrir.target='_blank';abrir.rel='noopener';principal||=abrir;
  }
  // Solo se conserva la vieja vía cuando no hay selector ni destino de
  // compartir. Con guardado nativo disponible no ofrecer dos botones fallidos.
  if(!selector&&!compartirDisponible){
    const enlace=agregar(acciones,'a','Descarga del navegador',principal?'descarga-secundaria':'descarga-primaria');
    enlace.href=url;enlace.download=archivo;principal||=enlace;
    enlace.addEventListener('click',()=>{estadoActivo('Descarga solicitada. Verifica en Descargas. Si no funciona, actualiza Chrome para guardar desde el selector de archivos.');});
  }
  const cerrar=agregar(acciones,'button','Cerrar','descarga-secundaria');cerrar.type='button';
  cerrar.addEventListener('click',()=>cerrarPanelDescarga());
  dialog.addEventListener('cancel',e=>{e.preventDefault();cerrarPanelDescarga();});
  document.body.appendChild(dialog);panelActual=panel;
  if(typeof dialog.showModal==='function')dialog.showModal();
  else dialog.setAttribute('open','');
  principal?.focus?.({preventScroll:true});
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
