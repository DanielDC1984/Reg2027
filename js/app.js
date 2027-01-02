import { cerrarEditorSubareas } from './subareas.js';
import { cerrarPanelDescarga } from './descargas.js';
import { configurarPresentacion, cerrarVistaAmpliada, formatoPDFVisual } from './presentacion.js';
import { crearGestorVistas } from './gestor-vistas.js';
import { resumirEstadoSync } from './estado-sync.js';
import {
  obtenerDBLocal,
  obtenerColaOffline,
  obtenerConflictos,
  obtenerErroresCola,
  prepararAlmacenamientoSeguro, abrirAlmacenamientoSeguro, rotarClaveLocal, bloquearAlmacenamientoSeguro, almacenamientoSeguroAbierto, cambiosLocalesPendientesDeGuardar, obtenerRescatesLocales,
  obtenerToken,
  guardarToken,
  cerrarSesionDocente
} from './storage.js';
import { esc, hoyLocal } from './utils.js';
import { marcarBarraInferior, mostrarAvisoActualizacion } from './interfaz.js';
import { renderizarInicio, configurarInicio } from './inicio.js';
import { sincronizarTodoDesdeNube, procesarColaPendiente, llamarServidor, iniciarSesionServidor, esperarEnvios } from './api.js';
import { abrirModalConflictos } from './conflictos.js';
import { inicializarModuloAdmin, renderizarTodoAdmin } from './admin.js';
import { inicializarModuloSabana, refrescarFiltrosSabana } from './sabana.js';
import { inicializarModuloAsistencia, refrescarFiltrosAsistencia } from './asistencia.js';
import { inicializarModuloComportamiento, refrescarFiltrosComportamiento } from './comportamiento.js';
import { inicializarModuloAsesor, refrescarFiltrosAsesor } from './asesor.js';
import {
  inicializarModuloRendimiento,
  refrescarFiltrosRendimiento,
  generarHtmlBoletinIndividual,
  exportarFichaEstudiantePDF
} from './rendimiento.js';

function obtenerTokenVerificacionUrl() {
  const hash = window.location.hash || '';
  if (hash.includes('verificar=')) {
    const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
    const tHash = hashParams.get('verificar');
    if (tHash) return tHash;
  }
  const searchParams = new URLSearchParams(window.location.search || '');
  return searchParams.get('verificar');
}

function renderQRInvalido(cardQR, mensaje) {
  cardQR.innerHTML = `
    <div class="bg-rose-700 text-white p-6 text-center">
      <div class="text-3xl mb-1">⚠️</div>
      <h1 class="text-base font-black">Código de Verificación Inválido</h1>
      <p class="text-xs text-rose-100 mt-1">${esc(mensaje)}</p>
    </div>
    <div class="p-5 text-center">
      <a href="${esc(window.location.pathname)}" class="inline-block bg-slate-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl">Ir al Inicio</a>
    </div>
  `;
}

function renderQRValido(cardQR, codigo, raw) {
  cardQR.innerHTML = `
    <div class="bg-emerald-700 text-white p-5 text-center">
      <h1 class="text-base font-black">REGISTRO DE EMISIÓN VIGENTE</h1>
      <p class="text-xs mt-2">Código: <strong>${esc(codigo)}</strong></p>
    </div>
    <div class="p-5 space-y-3 text-sm">
      <p>Emitido el: <strong>${esc(raw.emitido || 'Fecha no disponible')}</strong></p>
      <p class="text-xs text-slate-600">El código corresponde a un informe registrado y no revocado. Por privacidad no se muestran datos personales ni calificaciones. Esta consulta no verifica por sí sola que el archivo PDF no haya sido modificado.</p>
      <a href="${esc(window.location.pathname)}" class="inline-block bg-indigo-600 text-white text-xs font-bold px-5 py-2.5 rounded-xl">Ir al portal</a>
    </div>`;
}

function verificarParametroQR() {
  const token = obtenerTokenVerificacionUrl();
  if (!token) return false;

  const pantallaQR = document.getElementById('pantallaVerificacionQR');
  const cardQR = document.getElementById('cardVerificacionQR');
  document.getElementById('pantallaLogin').classList.add('hidden');
  document.getElementById('appDocente').classList.add('hidden');
  pantallaQR.classList.remove('hidden');

  const codigo = String(token).trim().toUpperCase();
  if (!/^CP-(?:[0-9A-F]{4}-){2}[0-9A-F]{4}$/.test(codigo) && !/^CP-(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/.test(codigo)) {
    renderQRInvalido(cardQR, 'El enlace escaneado no es un código válido (los informes antiguos con QR no son verificables; solicite uno nuevo).');
    return true;
  }

  cardQR.innerHTML = '<p class="p-8 text-center text-xs text-slate-500">Verificando autenticidad…</p>';
  llamarServidor('verificarInforme', { cod: codigo })
    .then(resp => {
      if (resp && resp.ok && resp.datos) renderQRValido(cardQR, codigo, resp.datos);
      else renderQRInvalido(cardQR, (resp && resp.error) || 'El código no corresponde a ningún informe emitido.');
    })
    .catch(() => renderQRInvalido(cardQR, 'No se pudo verificar. Se requiere conexión a internet.'));
  return true;
}

let motivoPendienteSync = '';
function actualizarEstadoRed(ev) {
  const badge = document.getElementById('badgeConexion');
  if (!badge) return;
  if (ev?.detail?.motivo !== undefined) motivoPendienteSync = ev.detail.motivo || '';
  const rechazos = obtenerErroresCola();
  const estado = resumirEstadoSync({
    enLinea: navigator.onLine, sesionLocal: obtenerToken() === 'local',
    pendientes: obtenerColaOffline().length, rechazos
  });
  const base = 'border text-[11px] font-bold px-2.5 py-1 rounded-full';
  badge.className = base + (estado.tipo === 'aviso'
    ? ' bg-amber-500/20 text-amber-200 border-amber-400/40'
    : estado.tipo === 'pendiente' ? ' bg-sky-500/20 text-sky-200 border-sky-400/40'
    : ' bg-emerald-500/20 text-emerald-200 border-emerald-400/40');
  badge.textContent = (estado.tipo === 'aviso' ? '⚠ ' : estado.tipo === 'pendiente' ? '↻ ' : '● ') + estado.texto;
  if (!estado.cola) motivoPendienteSync = '';
  badge.disabled = !estado.porRevisar;
  badge.title = estado.porRevisar ? 'Ver operaciones rechazadas y su motivo en Respaldos'
    : estado.cola ? (motivoPendienteSync || 'Cambios pendientes de sincronizar') : '';
  if (estado.porRevisar) badge.classList.add('cursor-pointer');
}

export function actualizarBannerPeriodo() {
  const banner = document.getElementById('bannerAlertaPeriodo');
  if (!banner) return;
  const db = obtenerDBLocal();
  const hoy = hoyLocal();

  const periodoActivo = db.periodos.find(p => p.FECHA_INICIO <= hoy && p.FECHA_FIN >= hoy);
  if (!periodoActivo) {
    banner.classList.add('hidden');
    return;
  }

  const colegio = db.colegios.find(c => c.ID_COLEGIO === periodoActivo.ID_COLEGIO);
  const fin = new Date(periodoActivo.FECHA_FIN + 'T23:59:59');
  const diffDias = Math.ceil((fin - new Date()) / (1000 * 60 * 60 * 24));

  banner.classList.remove('hidden');
  if (diffDias <= 7) {
    banner.className = 'bg-rose-600 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-between shadow-sm';
    banner.innerHTML = `<span>⚠️ ¡Cierre próximo! ${esc(colegio ? colegio.NOMBRE + ' — ' : '')}${esc(periodoActivo.NOMBRE)} termina el ${esc(periodoActivo.FECHA_FIN)}</span><span class="bg-white text-rose-700 px-2 py-0.5 rounded-md font-black">Faltan ${diffDias} día(s)</span>`;
  } else {
    banner.className = 'bg-indigo-900 text-indigo-100 px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-between';
    banner.innerHTML = `<span>📅 Periodo en curso: <strong>${esc(periodoActivo.NOMBRE)}</strong> (${esc(colegio ? colegio.NOMBRE : '')})</span><span class="bg-indigo-700 text-white px-2 py-0.5 rounded-md font-bold">Cierra en ${diffDias} días</span>`;
  }
}

function revisarConflictosPendientes() {
  if (obtenerConflictos().length > 0) abrirModalConflictos(refrescarTodasLasVistas);
}

// No reconstruir módulos ocultos. Al entrar, se calculan con la base local vigente.
const gestorVistas=crearGestorVistas({
  vistaInicio:{iniciar:()=>{configurarInicio({abrirConflictos:()=>abrirModalConflictos(refrescarTodasLasVistas)});renderizarInicio();},refrescar:renderizarInicio},
  vistaAdmin:{iniciar:()=>inicializarModuloAdmin(refrescarTodasLasVistas),refrescar:renderizarTodoAdmin},
  vistaNotas:{iniciar:inicializarModuloSabana,refrescar:refrescarFiltrosSabana},
  vistaAsistencia:{iniciar:inicializarModuloAsistencia,refrescar:refrescarFiltrosAsistencia},
  vistaComportamiento:{iniciar:inicializarModuloComportamiento,refrescar:refrescarFiltrosComportamiento},
  vistaRendimiento:{iniciar:inicializarModuloRendimiento,refrescar:refrescarFiltrosRendimiento},
  vistaAsesor:{iniciar:inicializarModuloAsesor,refrescar:refrescarFiltrosAsesor}
});
function refrescarTodasLasVistas() {
  gestorVistas.mostrar(document.querySelector('.vista-modulo:not(.hidden)')?.id);
  actualizarBannerPeriodo();
  actualizarEstadoRed();
}

function configurarMenuLateral() {
  const sidebar = document.getElementById('sidebarMenu');
  const backdrop = document.getElementById('sidebarBackdrop');
  const btnAbrir = document.getElementById('btnMenuHamburguesa');
  const btnCerrar = document.getElementById('btnCerrarSidebar');
  const botones = document.querySelectorAll('#sidebarMenu [data-tab]');
  const botonesInferiores = document.querySelectorAll('[data-tab-inf]');
  const vistas = document.querySelectorAll('.vista-modulo');
  const tituloModulo = document.getElementById('tituloModuloActivo');

  const abrirMenu = () => {
    sidebar.classList.remove('-translate-x-full');
    backdrop.classList.remove('hidden');
  };

  const cerrarMenu = () => {
    sidebar.classList.add('-translate-x-full');
    backdrop.classList.add('hidden');
  };

  btnAbrir.addEventListener('click', abrirMenu);
  btnCerrar.addEventListener('click', cerrarMenu);
  backdrop.addEventListener('click', cerrarMenu);

  // Una sola función muestra el módulo, sin importar desde dónde se toque (menú o barra inferior).
  const activarVista = (target) => {
    cerrarVistaAmpliada();
    const btn = Array.from(botones).find(b => b.dataset.tab === target);
    botones.forEach(b => {
      b.classList.remove('bg-indigo-600', 'text-white', 'shadow-sm');
      b.classList.add('text-slate-700', 'hover:bg-slate-100');
    });
    if (btn) {
      btn.classList.remove('text-slate-700', 'hover:bg-slate-100');
      btn.classList.add('bg-indigo-600', 'text-white', 'shadow-sm');
      tituloModulo.textContent = btn.dataset.titulo || 'Cuaderno Pedagógico';
    }
    marcarBarraInferior(target);

    vistas.forEach(v => v.classList.add('hidden'));
    document.getElementById(target).classList.remove('hidden');
    window.scrollTo({ top: 0 });

    gestorVistas.mostrar(target);
    cerrarMenu();
  };

  botones.forEach(btn => btn.addEventListener('click', () => activarVista(btn.dataset.tab)));
  botonesInferiores.forEach(btn => btn.addEventListener('click', () => activarVista(btn.dataset.tabInf)));
  document.getElementById('badgeConexion')?.addEventListener('click', () => {
    if (!obtenerErroresCola().some(r => !r.revisado)) return;
    activarVista('vistaAdmin');
    const panel=document.getElementById('panelOperacionesRechazadas');
    const cabecera=panel?.closest('[data-plegable]')?.querySelector('[aria-expanded]');
    if(cabecera?.getAttribute('aria-expanded')==='false') cabecera.click();
    panel?.scrollIntoView({block:'center',behavior:'smooth'});
  });
}

let bloqueando = false;
let ultimoUso = Date.now();
const INACTIVIDAD_MS = 15 * 60 * 1000;

async function bloquearSesion(motivo = '') {
  if (bloqueando || !almacenamientoSeguroAbierto()) return;
  bloqueando = true;
  cerrarPanelDescarga(true);
  cerrarEditorSubareas();
  document.getElementById('appDocente').classList.add('hidden');
  try {
    if (!await esperarEnvios()) {
      alert('No se pudo guardar la bóveda. No cierre la aplicación.');
      document.getElementById('appDocente').classList.remove('hidden'); bloqueando=false; return;
    }
    const token = obtenerToken();
    if (token && token !== 'local' && navigator.onLine) llamarServidor('cerrarSesion', {}, {sinCerrarSesion:true}).catch(()=>{});
    if (!await bloquearAlmacenamientoSeguro()) {
      alert('No se pudo guardar la bóveda. No cierre la aplicación; descargue un respaldo o vuelva a sincronizar.');
      document.getElementById('appDocente').classList.remove('hidden');
      bloqueando = false;
      return;
    }
    // Al recargar se descartan también las referencias a datos de los módulos y el DOM docente.
    if (motivo) sessionStorage.setItem('reg_motivo_bloqueo', motivo);
    window.location.reload();
  } catch {
    bloqueando = false;
    document.getElementById('appDocente').classList.remove('hidden');
    alert('No se pudo confirmar el guardado. No cierre la aplicación.');
  }
}

function mostrarPantallaDocente() {
  document.getElementById('pantallaLogin').classList.add('hidden');
  document.getElementById('appDocente').classList.remove('hidden');
}

function mostrarPantallaLogin() {
  document.getElementById('appDocente').classList.add('hidden');
  document.getElementById('pantallaLogin').classList.remove('hidden');
}

function configurarLogin() {
  const tabDoc = document.getElementById('tabLoginDocente');
  const tabFam = document.getElementById('tabLoginFamilias');
  const panelDoc = document.getElementById('panelLoginDocente');
  const panelFam = document.getElementById('panelLoginFamilias');
  const cardLogin = document.getElementById('cardContenedorLogin');

  tabDoc.addEventListener('click', () => {
    document.getElementById('formLoginFamilias').reset();
    document.getElementById('resultadoConsultaFamilia').replaceChildren();
    tabDoc.className = 'flex-1 py-2 text-xs font-extrabold rounded-xl bg-indigo-600 text-white';
    tabFam.className = 'flex-1 py-2 text-xs font-bold rounded-xl text-slate-600 hover:bg-slate-100';
    panelDoc.classList.remove('hidden');
    panelFam.classList.add('hidden');
    cardLogin.classList.remove('max-w-4xl');
    cardLogin.classList.add('max-w-md');
  });

  tabFam.addEventListener('click', () => {
    tabFam.className = 'flex-1 py-2 text-xs font-extrabold rounded-xl bg-emerald-600 text-white';
    tabDoc.className = 'flex-1 py-2 text-xs font-bold rounded-xl text-slate-600 hover:bg-slate-100';
    panelFam.classList.remove('hidden');
    panelDoc.classList.add('hidden');
  });

  const inputPin = document.getElementById('loginPinDocente');
  document.getElementById('btnTogglePin').addEventListener('click', () => {
    inputPin.type = inputPin.type === 'password' ? 'text' : 'password';
  });

  document.getElementById('formLoginDocente').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = inputPin.value.trim();
    const anterior = document.getElementById('claveLocalAnterior');
    const panelAnterior = document.getElementById('panelClaveLocalAnterior');
    const msg = document.getElementById('msgLoginDocente');
    const btn = document.getElementById('btnEntrarDocente');
    if (!pin || btn.disabled) return;
    const mostrarError = texto => { msg.textContent = texto; msg.classList.remove('hidden'); };
    msg.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Verificando...';
    try {
      let sesion;
      if (navigator.onLine) {
        sesion = await iniciarSesionServidor(pin);
        if (!sesion.ok) return mostrarError(sesion.error || 'Acceso denegado.');
        if (sesion.seguridadVersion !== 2) return mostrarError('Actualice primero el backend de Apps Script a Fase 1.');
      } else {
        const contador = JSON.parse(localStorage.getItem('reg_fallos_local_v2') || '{}');
        if (contador.hasta > Date.now() && contador.n >= 5) return mostrarError('Demasiados intentos. Espere 15 minutos.');
      }
      try {
        await abrirAlmacenamientoSeguro(pin, { permitirMigracion: Boolean(sesion) });
      } catch (err) {
        if (!sesion) {
          const prev = JSON.parse(localStorage.getItem('reg_fallos_local_v2') || '{}');
          localStorage.setItem('reg_fallos_local_v2', JSON.stringify({ n:(prev.hasta > Date.now() ? prev.n || 0 : 0)+1, hasta:Date.now()+900000 }));
          return mostrarError('No se pudo abrir la bóveda. Compruebe su contraseña y, si aún no la configuró, conéctese a internet.');
        }
        if (!anterior.value) {
          panelAnterior.classList.remove('hidden');
          return mostrarError('No se pudo abrir la copia local. Si cambió la contraseña en otro dispositivo, ingrese también la anterior. No borre los datos.');
        }
        // La clave anterior solo abre la bóveda y nunca viaja al servidor.
        await abrirAlmacenamientoSeguro(anterior.value);
        try { await rotarClaveLocal(pin); } catch (err) { await bloquearAlmacenamientoSeguro(); throw err; }
      }
      localStorage.removeItem('reg_fallos_local_v2');
      inputPin.value = ''; anterior.value = ''; panelAnterior.classList.add('hidden');
      guardarToken(sesion ? sesion.token : 'local');
      if (sesion) {
        let resp;
        try { resp = await sincronizarTodoDesdeNube(); } catch { resp = { ok:false }; }
        if (!resp.ok && !bloqueando) {
          if (!obtenerToken()) return;
          guardarToken('local');
          alert('No se pudo sincronizar. Se abrirá la copia local protegida; vuelva a ingresar cuando tenga conexión.');
        }
      }
      if (bloqueando) return;
      inicializarInterfazDocente();
      mostrarPantallaDocente();
      if (Object.keys(obtenerRescatesLocales()).length) alert('Se encontraron copias locales anteriores diferentes. Se conservaron cifradas. En Administración → Respaldos puede descargar las copias de rescate para revisarlas.');
      refrescarTodasLasVistas();
      ultimoUso = Date.now();
      revisarConflictosPendientes();
    } catch (err) {
      if (almacenamientoSeguroAbierto() && !bloqueando) await bloquearAlmacenamientoSeguro();
      mostrarError(err.message || 'Error de conexión o almacenamiento; no se eliminó la copia local.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Ingresar al Sistema';
    }
  });

  window.addEventListener('sesion-expirada', () => {
    bloquearSesion('Sesión vencida. Ingrese nuevamente su contraseña para sincronizar.');
  });

  document.getElementById('formLoginFamilias').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ci = document.getElementById('famCi').value.trim();
    const codigoFamilia = document.getElementById('famCodigo').value.trim();
    const resBox = document.getElementById('resultadoConsultaFamilia');
    const btn = document.getElementById('btnConsultarFamilia');

    btn.disabled = true;
    btn.textContent = 'Consultando...';
    resBox.classList.remove('hidden');
    resBox.innerHTML = '<p class="text-xs text-slate-500 text-center py-4">Cargando boletín individual...</p>';

    try {
      const resp = await llamarServidor('consultarPortalEstudiante', { ci, codigoFamilia });
      if (panelFam.classList.contains('hidden')) return;
      if (!resp.ok) {
        cardLogin.classList.remove('max-w-4xl');
        cardLogin.classList.add('max-w-md');
        resBox.innerHTML = `<p class="text-xs text-rose-600 font-bold text-center bg-rose-50 p-3 rounded-xl border border-rose-200">${esc(resp.error)}</p>`;
      } else {
        cardLogin.classList.remove('max-w-md');
        cardLogin.classList.add('max-w-4xl');
        resBox.innerHTML = `
          <div class="flex flex-wrap items-center justify-end gap-2 mb-3">
            <label class="preferencia-inline">Formato PDF
              <select id="formatoPdfFamilia" aria-label="Formato de PDF familiar"><option value="habitual">Habitual (carta)</option><option value="oficio">Oficio (8,5 × 13 pulg.)</option></select>
            </label>
            <button type="button" id="btnDescargarPdfFamilia"
              class="bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold px-4 py-2 rounded-xl shadow-sm transition flex items-center gap-1.5">
              <span>📕</span> <span>Descargar Ficha PDF</span>
            </button>
          </div>
          ${generarHtmlBoletinIndividual(resp.ficha)}
        `;
        const papelFamilia=document.getElementById('formatoPdfFamilia');
        if(papelFamilia) papelFamilia.value=formatoPDFVisual();
        document.getElementById('btnDescargarPdfFamilia')?.addEventListener('click', () => {
          exportarFichaEstudiantePDF(resp.ficha, { ci, codigoFamilia, formato: papelFamilia?.value });
        });
      }
    } catch {
      resBox.innerHTML = '<p class="text-xs text-rose-600 font-bold text-center">Se requiere conexión a internet para consultar.</p>';
    } finally {
      document.getElementById('famCodigo').value = '';
      btn.disabled = false;
      btn.textContent = 'Consultar Boletín';
    }
  });

  document.getElementById('btnCerrarSesion').addEventListener('click', () => bloquearSesion());
}

async function arrancar() {
  if ('serviceWorker' in navigator) {
    const teniaControl = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.register('./sw.js').then((registro) => {
      // Busca una versión nueva al abrir, cada media hora y al volver a la pestaña.
      const buscar = () => registro.update().catch(() => {});
      buscar();
      setInterval(buscar, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) buscar(); });
    }).catch(console.error);
    navigator.serviceWorker.addEventListener('message', (ev) => {
      if (ev.data && ev.data.tipo === 'hay-actualizacion') mostrarAvisoActualizacion();
    });
    // Un service worker nuevo tomó el control (y ya existía uno antes): hay versión nueva.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (teniaControl) mostrarAvisoActualizacion();
    });
  }

  window.addEventListener('hashchange', verificarParametroQR);
  if (verificarParametroQR()) return;

  prepararAlmacenamientoSeguro();
  window.addEventListener('beforeunload', e => { if (cambiosLocalesPendientesDeGuardar()) { e.preventDefault(); e.returnValue=''; } });
  window.addEventListener('almacenamiento-error', (ev) => {
    alert('No se pudo guardar localmente: ' + ((ev.detail && ev.detail.mensaje) || 'sin espacio') + '. No cierre la app; sincronice o descargue un respaldo.');
  });
  configurarLogin();
  const motivo = sessionStorage.getItem('reg_motivo_bloqueo');
  if (motivo) {
    const msg = document.getElementById('msgLoginDocente');
    msg.textContent = motivo; msg.classList.remove('hidden');
    sessionStorage.removeItem('reg_motivo_bloqueo');
  }
  const comprobarInactividad = () => {
    if (almacenamientoSeguroAbierto() && !bloqueando && Date.now()-ultimoUso >= INACTIVIDAD_MS)
      bloquearSesion('Bloqueo automático por inactividad. Ingrese su contraseña.');
  };
  for (const evento of ['pointerdown','keydown','touchstart']) {
    window.addEventListener(evento, () => { comprobarInactividad(); ultimoUso = Date.now(); }, { passive:true });
  }
  document.addEventListener('visibilitychange', comprobarInactividad);
  setInterval(comprobarInactividad, 15000);
}

function inicializarInterfazDocente() {
  configurarMenuLateral();
  configurarPresentacion();
  document.getElementById('btnSincronizarManual').addEventListener('click', async () => {
    const btn = document.getElementById('btnSincronizarManual');
    btn.textContent = '⏳...';
    btn.disabled=true;
    if (obtenerToken() === 'local') { bloquearSesion('Ingrese nuevamente la contraseña para sincronizar.'); return; }
    const resp = await sincronizarTodoDesdeNube({protegerEdicion:true}).catch(()=>({ok:false,error:'Error de conexión.'}));
    btn.disabled=false;
    btn.textContent = resp.diferida ? '↻ Reintentar' : '🔄 Sincronizar';
    btn.title = resp.diferida ? 'Hay cambios nuevos o pendientes; se conservó la copia local. Sincronice de nuevo.' : resp.sinCambios ? 'Datos al día; no fue necesario actualizar la base.' : 'Sincronizar con Google Sheets';
    if (!resp.ok && resp.error) {
      alert(resp.error);
    } else {
      if (!resp.diferida && !resp.sinCambios) refrescarTodasLasVistas();
      else actualizarEstadoRed();
      revisarConflictosPendientes();
    }
  });

  // Otro dispositivo cambió algo que este también cambió: se pide decidir cuál valor conservar.
  // Solo actualizar el indicador: no interrumpir la edición ni mover el foco.
  window.addEventListener('operaciones-rechazadas', actualizarEstadoRed);
  window.addEventListener('estado-sincronizacion', actualizarEstadoRed);
  window.addEventListener('conflictos-notas', () => {
    setTimeout(() => abrirModalConflictos(refrescarTodasLasVistas), 0);
  });

  window.addEventListener('online', async () => {
    if (obtenerToken() === 'local') {
      bloquearSesion('Volvió la conexión. Ingrese la contraseña para sincronizar sus cambios.');
      return;
    }
    await procesarColaPendiente();
    actualizarEstadoRed();
  });
  window.addEventListener('offline', actualizarEstadoRed);


}

arrancar();
