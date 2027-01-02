// Fase 6A: catálogo preparatorio. No crea alumnos, cursos, actividades ni notas.
import { generarId } from './config.js';
import { esc } from './utils.js';

export const MAX_SUBAREAS = 20;
export function colegioUsaSubareas(colegio) {
  return colegio?.MANEJA_SUBAREAS === 'SI';
}
const normalizar = v => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toUpperCase();
export function validarSubareas(lista) {
  if (!Array.isArray(lista) || lista.length === 1 || lista.length > MAX_SUBAREAS)
    return {ok:false,error:'Configure ninguna subárea, o entre 2 y 20.'};
  const ids = new Set(), nombres = new Set(), siglas = new Set(), datos = [];
  for (const sub of lista) {
    if (!sub || typeof sub.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(sub.id) ||
        typeof sub.nombre !== 'string' || typeof sub.sigla !== 'string') return {ok:false,error:'Subárea inválida.'};
    const nombre = sub.nombre.trim().replace(/\s+/g,' ').toUpperCase();
    const sigla = sub.sigla.trim().replace(/\s+/g,' ').toUpperCase();
    if (!nombre || nombre.length > 80 || !sigla || sigla.length > 10 ||
        /^[=+@-]/.test(nombre) || /^[=+@-]/.test(sigla) ||
        /[\u0000-\u001f\u007f]/.test(sub.nombre + sub.sigla)) return {ok:false,error:'Ingrese un nombre (máx. 80) y una sigla (máx. 10), sin caracteres de control ni fórmulas.'};
    if (ids.has(sub.id) || nombres.has(normalizar(nombre)) || siglas.has(normalizar(sigla)))
      return {ok:false,error:'Los nombres y siglas de las subáreas no pueden repetirse.'};
    ids.add(sub.id); nombres.add(normalizar(nombre)); siglas.add(normalizar(sigla));
    datos.push({id:sub.id,nombre,sigla});
  }
  return {ok:true,datos,json:JSON.stringify(datos)};
}
export function leerSubareas(registro) {
  if (registro?.SUBAREAS_JSON == null || registro.SUBAREAS_JSON === '') return [];
  try {
    const v = validarSubareas(JSON.parse(registro.SUBAREAS_JSON));
    return v.ok ? v.datos : null;
  } catch { return null; }
}
export function tieneSubareasColegio(db,idColegio) {
  const cursos = (db.cursos || []).filter(c=>c.ID_COLEGIO===idColegio);
  const ids = new Set(cursos.map(c=>c.ID_CURSO));
  return [...cursos,...(db.asesorAreas || []).filter(a=>ids.has(a.ID_CURSO))]
    .some(r=>{const s=leerSubareas(r); return s===null || s.length>0;});
}
export function etiquetaSubareas(registro) {
  const lista = leerSubareas(registro);
  return lista===null ? 'Revisar subáreas' : lista.length ? lista.length+' subáreas' : 'Subáreas';
}
let editor;
export function cerrarEditorSubareas() {
  if (editor) { const anterior=editor; editor=null; anterior.close(); anterior.remove(); }
}
export function abrirEditorSubareas({titulo,registro,guardar}) {
  cerrarEditorSubareas();
  const lista=leerSubareas(registro);
  if (lista===null) return alert('Configuración de subáreas inválida. Sincronice y revise el respaldo antes de cambiarla.');
  const original=registro.SUBAREAS_JSON || '';
  const dialog=document.createElement('dialog');
  editor=dialog;
  dialog.className='panel-descarga';
  dialog.style.width='min(580px, calc(100% - 24px))';
  dialog.setAttribute('aria-labelledby','tituloEditorSubareas');
  dialog.innerHTML=`<h2 id="tituloEditorSubareas" class="text-sm font-black text-indigo-950">Subáreas — ${esc(titulo)}</h2>
    <p class="text-xs text-slate-600">Agregue al menos dos subáreas, o deje la lista vacía si el área no se subdivide. En esta fase solo se guarda la estructura: las notas, promedios y reportes no cambian.</p>
    <form class="space-y-3 mt-3">
      <div data-lista class="space-y-2"></div>
      <button type="button" data-agregar class="text-xs font-bold text-indigo-700 border border-indigo-200 px-3 py-2 rounded-lg">+ Subárea</button>
      <p data-error class="text-xs text-rose-700" role="alert"></p>
      <div class="flex flex-wrap justify-end gap-2">
        <button type="button" data-cancelar class="px-3 py-2 border rounded-lg text-xs font-bold">Cancelar</button>
        <button type="submit" class="px-3 py-2 bg-indigo-600 text-white rounded-lg text-xs font-bold">Guardar estructura</button>
      </div>
    </form>`;
  const cont=dialog.querySelector('[data-lista]'), error=dialog.querySelector('[data-error]');
  function agregar(sub={id:generarId('SUB'),nombre:'',sigla:''}) {
    if(cont.children.length>=MAX_SUBAREAS) return;
    const fila=document.createElement('div');
    fila.className='flex gap-2 items-end';
    fila.dataset.id=sub.id;
    fila.innerHTML=`<label class="flex-1 min-w-0 text-xs font-semibold">Nombre
      <input data-nombre type="text" maxlength="80" class="mt-1 w-full border border-slate-300 px-2 py-2 rounded-lg text-xs" required></label>
      <label class="w-20 text-xs font-semibold">Sigla
      <input data-sigla type="text" maxlength="10" class="mt-1 w-full border border-slate-300 px-2 py-2 rounded-lg text-xs" required></label>
      <button type="button" data-quitar class="text-rose-700 border border-rose-200 rounded-lg px-2 py-2 text-xs font-bold" aria-label="Quitar subárea">Quitar</button>`;
    fila.querySelector('[data-nombre]').value=sub.nombre;
    fila.querySelector('[data-sigla]').value=sub.sigla;
    fila.querySelector('[data-quitar]').onclick=()=>fila.remove();
    cont.append(fila);
  }
  lista.forEach(agregar);
  dialog.querySelector('[data-agregar]').onclick=()=>agregar();
  dialog.querySelector('[data-cancelar]').onclick=cerrarEditorSubareas;
  dialog.addEventListener('cancel',e=>{e.preventDefault();cerrarEditorSubareas();});
  dialog.querySelector('form').onsubmit=async e=>{
    e.preventDefault();
    const v=validarSubareas([...cont.children].map(f=>({id:f.dataset.id,nombre:f.querySelector('[data-nombre]').value,sigla:f.querySelector('[data-sigla]').value})));
    if(!v.ok){error.textContent=v.error;return;}
    if(lista.length && !v.datos.length && !confirm('¿Quitar todas las subáreas de esta estructura? Las notas actuales no se modificarán.')) return;
    try {
      const mensaje=guardar(v.json,original);
      if(mensaje){error.textContent=mensaje;return;}
      cerrarEditorSubareas();
    } catch {error.textContent='No se pudo guardar la configuración. Revise e intente nuevamente.';}
  };
  document.body.append(dialog);
  dialog.showModal();
}
