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
    if (activo) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
}
