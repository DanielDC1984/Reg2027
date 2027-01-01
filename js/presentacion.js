import { configurarNivelPDF } from './formato-pdf.js';
import { asegurarCeldaEnGrilla } from './navegacion-grilla.js';
// Preferencias visuales del dispositivo. Nunca guardan datos escolares ni se envían a la nube.
const CLAVE = 'reg2027_presentacion_v1';
const VISTAS = { vistaNotas: 'btnToggleExpandirSabana', vistaAsesor: 'btnToggleExpandirAsesor' };
export function normalizarPresentacion(v) {
  return { densidad: ['auto','compacta','comoda'].includes(v?.densidad) ? v.densidad : 'auto',
    formatoPDF: ['a3','oficio'].includes(v?.formatoPDF) ? 'oficio' : 'habitual' };
}
export function obtenerPresentacion() {
  try { return normalizarPresentacion(JSON.parse(localStorage.getItem(CLAVE) || 'null')); }
  catch { return normalizarPresentacion(null); }
}
let preferencias, configurado = false;
let ampliada = '';
export function formatoPDFVisual() { return (preferencias || obtenerPresentacion()).formatoPDF; }
function aplicarPreferencias() {
  preferencias ||= obtenerPresentacion();
  document.getElementById('appDocente')?.setAttribute('data-densidad', preferencias.densidad);
  document.querySelectorAll('[data-densidad-visual]').forEach(el=>{ el.value = preferencias.densidad; });
  document.querySelectorAll('[data-formato-pdf]').forEach(el=>{ el.value = preferencias.formatoPDF; });
}
function cambiarPreferencia(campo, valor) {
  preferencias = normalizarPresentacion({ ...(preferencias || obtenerPresentacion()), [campo]: valor });
  try { localStorage.setItem(CLAVE, JSON.stringify(preferencias)); } catch { /* funciona en memoria */ }
  aplicarPreferencias();
}

export function cerrarVistaAmpliada() {
  if (!ampliada) return;
  const vista = document.getElementById(ampliada);
  vista?.classList.remove('grilla-ampliada');
  const boton = document.getElementById(VISTAS[ampliada]);
  if (boton) { boton.textContent = '⛶ Expandir'; boton.setAttribute('aria-pressed', 'false'); }
  document.getElementById('appDocente')?.classList.remove('modo-grilla-ampliada');
  ampliada = '';
}
export function alternarVistaAmpliada(id) {
  if (!Object.hasOwn(VISTAS, id)) return;
  if (ampliada === id) return cerrarVistaAmpliada();
  cerrarVistaAmpliada();
  const vista = document.getElementById(id);
  if (!vista || vista.classList.contains('hidden')) return;
  ampliada = id;
  vista.classList.add('grilla-ampliada');
  document.getElementById('appDocente')?.classList.add('modo-grilla-ampliada');
  const boton = document.getElementById(VISTAS[id]);
  if (boton) { boton.textContent = '⛶ Salir de ampliada'; boton.setAttribute('aria-pressed', 'true'); }
}
export function configurarPresentacion() {
  if (configurado) return;
  configurado = true;
  aplicarPreferencias();
  configurarNivelPDF();
  for (const [vista,id] of Object.entries(VISTAS)) {
    const btn = document.getElementById(id);
    btn?.addEventListener('click', ()=>alternarVistaAmpliada(vista));
  }
  document.querySelectorAll('[data-densidad-visual]').forEach(el=>el.addEventListener('change',()=>cambiarPreferencia('densidad',el.value)));
  document.querySelectorAll('[data-formato-pdf]').forEach(el=>el.addEventListener('change',()=>cambiarPreferencia('formatoPDF',el.value)));
  document.addEventListener('keydown', e=>{
    if (e.key === 'Escape' && ampliada && !e.defaultPrevented &&
        !document.querySelector('#sabanaModalBackdrop:not(.hidden), #modalConflictos:not(.hidden), [role="dialog"]:not(.hidden)')) {
      cerrarVistaAmpliada();
    }
  });
  // Altura de las tablas según el espacio REAL disponible (filtros, barra, aviso).
  const contenedores = ['contenedorTablaSabana','contenedorTablaAsesor'];
  const ajustar = ()=>{
    const alto = window.visualViewport?.height || window.innerHeight;
    const app = document.getElementById('appDocente');
    if (app && Number.isFinite(alto) && alto > 0) {
      const valor = Math.floor(alto)+'px';
      if (app.style.getPropertyValue('--alto-viewport') !== valor) app.style.setProperty('--alto-viewport',valor);
    }
    for (const id of contenedores) {
      const el = document.getElementById(id);
      if (!el || !el.getClientRects().length) continue;
      const vista = el.closest('.vista-modulo');
      if (vista?.classList.contains('grilla-ampliada')) continue;
      const barra = document.getElementById('barraInferior');
      const n = barra?.getClientRects().length ? barra.getBoundingClientRect().height : 0;
      // Restar la posición en el documento, no el scroll: evita saltos al desplazarse.
      const top = el.getBoundingClientRect().top + window.scrollY;
      const max = Math.max(240, Math.floor(alto - top - n - 12));
      const valor = max+'px';
      if (el.style.getPropertyValue('--alto-grilla') !== valor) el.style.setProperty('--alto-grilla',valor);
    }
  };
  let frame = 0;
  const programar = ()=>{ if (!frame) frame = requestAnimationFrame(()=>{frame=0;ajustar();}); };
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(programar);
    for (const id of ['appDocente','headerPrincipalDocente','barraInferior','barraFiltrosSabana','barraHerramientasSabana',
      'barraFiltrosAsesor','barraEdicionAsesor','barraHerramientasAsesor','avisoAsesorIncompletos','bannerAlertaPeriodo']) {
      const el = document.getElementById(id); if (el) ro.observe(el);
    }
  }
  window.addEventListener('resize',programar);
  window.visualViewport?.addEventListener('resize',()=>{
    programar();
    const celda = document.activeElement;
    if (celda?.matches('.celda-nota-excel, .celda-nota-asesor')) {
      requestAnimationFrame(()=>asegurarCeldaEnGrilla(celda,celda.closest('.contenedor-grilla')));
    }
  });
  programar();
}
