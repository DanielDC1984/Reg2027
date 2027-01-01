// Ayudas de interfaz: tarjetas plegables y navegación inferior del celular.

/**
 * Convierte cada tarjeta (div con fondo blanco que contiene un <h2>) de un contenedor en una sección
 * plegable: se ve solo el título y se despliega al tocarlo. No cambia IDs ni mueve datos.
 */
export function hacerPlegablesLasTarjetas(contenedor, { abiertas = [] } = {}) {
  if (!contenedor) return [];
  const resultado = [];

  contenedor.querySelectorAll('h2').forEach(h2 => {
    const tarjeta = h2.closest('div.bg-white');
    if (!tarjeta || tarjeta.dataset.plegable === '1') return;

    let cabecera = h2;
    while (cabecera.parentElement && cabecera.parentElement !== tarjeta) cabecera = cabecera.parentElement;
    if (cabecera.parentElement !== tarjeta) return;

    const cuerpo = document.createElement('div');
    const separacion = Array.from(tarjeta.classList).filter(c => c.startsWith('space-y-'));
    cuerpo.className = separacion.join(' ');
    Array.from(tarjeta.children).forEach(hijo => { if (hijo !== cabecera) cuerpo.appendChild(hijo); });
    tarjeta.appendChild(cuerpo);
    tarjeta.dataset.plegable = '1';

    const flecha = document.createElement('span');
    flecha.className = 'ml-2 text-slate-400 text-xs select-none';
    flecha.setAttribute('aria-hidden', 'true');
    cabecera.appendChild(flecha);
    cabecera.classList.add('cursor-pointer');
    cabecera.setAttribute('role', 'button');
    cabecera.setAttribute('tabindex', '0');

    const abrir = (si) => {
      cuerpo.classList.toggle('hidden', !si);
      flecha.textContent = si ? '▾' : '▸';
      cabecera.setAttribute('aria-expanded', String(si));
    };
    abrir(abiertas.some(t => h2.textContent.trim().startsWith(t)));

    const alternar = () => abrir(cuerpo.classList.contains('hidden'));
    cabecera.addEventListener('click', alternar);
    cabecera.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); }
    });
    resultado.push({ tarjeta, abrir });
  });
  return resultado;
}

/** Marca como activo el botón de la barra inferior que corresponde a la vista mostrada. */
export function marcarBarraInferior(objetivo) {
  document.querySelectorAll('[data-tab-inf]').forEach(b => {
    const activo = b.dataset.tabInf === objetivo;
    b.classList.toggle('text-indigo-700', activo);
    b.classList.toggle('bg-indigo-50', activo);
    b.classList.toggle('text-slate-500', !activo);
    if (activo) {
      b.setAttribute('aria-current', 'page');
      // En teléfonos estrechos, desplazar solamente la barra horizontal, no la página.
      const barra = b.parentElement;
      if (barra && barra.clientWidth && barra.scrollWidth > barra.clientWidth) {
        const r = b.getBoundingClientRect(), caja = barra.getBoundingClientRect();
        if (r.left < caja.left) barra.scrollLeft += r.left - caja.left;
        else if (r.right > caja.right) barra.scrollLeft += r.right - caja.right;
      }
    } else b.removeAttribute('aria-current');
  });
}

/** Aviso discreto: hay una versión nueva de la app. No recarga sola para no interrumpir el trabajo. */
export function mostrarAvisoActualizacion() {
  if (typeof document === 'undefined' || document.getElementById('avisoActualizacion')) return;
  const aviso = document.createElement('div');
  aviso.id = 'avisoActualizacion';
  aviso.setAttribute('role', 'status');
  aviso.className = 'fixed bottom-20 lg:bottom-4 inset-x-3 sm:left-auto sm:right-4 sm:max-w-sm z-40 bg-indigo-900 text-white rounded-2xl shadow-xl p-3 flex items-center gap-3';
  aviso.innerHTML = `
    <span class="text-xs font-bold flex-1">🔄 Hay una versión nueva de la app.</span>
    <button type="button" data-actualizar class="bg-white text-indigo-900 text-xs font-extrabold px-3 py-1.5 rounded-lg">Actualizar</button>
    <button type="button" data-cerrar-aviso aria-label="Cerrar" class="text-indigo-200 text-sm px-1">✕</button>`;
  aviso.addEventListener('click', (e) => {
    if (e.target.closest('[data-actualizar]')) location.reload();
    if (e.target.closest('[data-cerrar-aviso]')) aviso.remove();
  });
  document.body.appendChild(aviso);
}

/** Mensaje breve que se cierra solo (no bloquea el trabajo como un alert). */
export function mostrarMensajeBreve(texto, ms = 7000) {
  if (typeof document === 'undefined') return;
  const aviso = document.createElement('div');
  aviso.setAttribute('role', 'status');
  aviso.className = 'fixed bottom-20 lg:bottom-4 inset-x-3 sm:left-auto sm:right-4 sm:max-w-sm z-40 bg-slate-900 text-white rounded-2xl shadow-xl p-3 text-xs font-bold';
  aviso.textContent = texto;
  aviso.addEventListener('click', () => aviso.remove());
  document.body.appendChild(aviso);
  setTimeout(() => aviso.remove(), ms);
}
