import {
  obtenerDBLocal,
  obtenerColaOffline,
  obtenerConflictos,
  iniciarAlmacenamiento,
  obtenerToken,
  guardarToken,
  cerrarSesionDocente
} from './storage.js';
import { guardarVerificadorPin, verificarPinLocal, hayVerificadorPin } from './seguridad.js';
import { esc, hoyLocal } from './utils.js';
import { marcarBarraInferior, mostrarAvisoActualizacion } from './interfaz.js';
import { renderizarInicio, configurarInicio } from './inicio.js';
import { sincronizarTodoDesdeNube, procesarColaPendiente, llamarServidor, iniciarSesionServidor } from './api.js';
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
  const datos = {
    ue: raw.u, gest: raw.g, est: raw.e, ci: raw.i, cur: raw.r, doc: raw.d,
    prom: raw.p, emit: raw.m,
    pers: Array.isArray(raw.s) ? raw.s.map(item => ({ p: item[0], n: item[1], d: item[2], asis: item[3] || '' })) : []
  };

  const filasPeriodos = datos.pers.map(p => `
    <div class="flex items-center justify-between py-2 px-3 bg-slate-50 rounded-xl border border-slate-200">
      <div>
        <div class="flex items-center gap-1.5">
          <span class="font-bold text-slate-800">${esc(p.p)}</span>
          ${p.d ? '<span class="bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.2 rounded text-[9px] font-black">EN DESARROLLO</span>' : ''}
        </div>
        ${p.asis ? `<span class="text-[10px] text-slate-500 font-semibold">Asistencia: ${esc(p.asis)}</span>` : ''}
      </div>
      <span class="font-black text-sm ${Number(p.n) >= 51 ? 'text-emerald-700' : 'text-rose-600'}">${esc(Number(p.n) || 0)} pts</span>
    </div>
  `).join('');

  cardQR.innerHTML = `
    <div class="bg-emerald-700 text-white p-5 text-center">
      <div class="w-12 h-12 mx-auto mb-2 rounded-2xl bg-white/20 flex items-center justify-center text-2xl">✅</div>
      <h1 class="text-base font-black tracking-tight">INFORME PEDAGÓGICO VERIFICADO</h1>
      <p class="text-[11px] text-emerald-100 mt-0.5">Código de Autenticidad: <strong>${esc(codigo)}</strong></p>
    </div>

    <div class="p-5 space-y-3 text-xs">
      <div class="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-1">
        <p class="text-[10px] font-extrabold text-indigo-700 uppercase">${esc(datos.ue)} (${esc(datos.gest)})</p>
        <h2 class="text-sm font-black text-slate-900">${esc(datos.est)}</h2>
        <p class="text-slate-600 font-semibold">CI: ${esc(datos.ci || 'S/N')} • Curso: ${esc(datos.cur)}</p>
        <p class="text-slate-500 text-[11px]">Docente: <strong>${esc(datos.doc)}</strong></p>
      </div>

      <div class="space-y-1.5">
        <p class="text-[11px] font-extrabold uppercase text-slate-700">Calificaciones y Asistencia Registradas:</p>
        ${filasPeriodos}
        <div class="flex items-center justify-between py-2 px-3 bg-indigo-950 text-white rounded-xl">
          <span class="font-bold">PROMEDIO ANUAL</span>
          <span class="text-sm font-black">${esc(Number(datos.prom) || 0)} pts</span>
        </div>
      </div>

      <div class="text-center text-[11px] text-slate-500 pt-1">
        Emitido el: <strong>${esc(datos.emit)}</strong>
      </div>

      <div class="pt-2 text-center">
        <a href="${esc(window.location.pathname)}" class="inline-block bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-5 py-2.5 rounded-xl">
          Ir al Portal del Cuaderno Pedagógico
        </a>
      </div>
    </div>
  `;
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
  if (!/^CP-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(codigo)) {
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

function actualizarEstadoRed() {
  const badge = document.getElementById('badgeConexion');
  if (!badge) return;
  const cola = obtenerColaOffline().length;

  if (!navigator.onLine) {
    badge.className = 'bg-amber-500/20 text-amber-200 border border-amber-400/40 text-[11px] font-bold px-2.5 py-1 rounded-full';
    badge.textContent = `🔴 Offline (${cola} pend.)`;
  } else if (cola > 0) {
    badge.className = 'bg-sky-500/20 text-sky-200 border border-sky-400/40 text-[11px] font-bold px-2.5 py-1 rounded-full';
    badge.textContent = `🔄 Sincronizando (${cola})...`;
  } else {
    badge.className = 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 text-[11px] font-bold px-2.5 py-1 rounded-full';
    badge.textContent = '🟢 Sincronizado';
  }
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

function refrescarTodasLasVistas() {
  renderizarInicio();
  renderizarTodoAdmin();
  refrescarFiltrosSabana();
  refrescarFiltrosAsistencia();
  refrescarFiltrosComportamiento();
  refrescarFiltrosRendimiento();
  refrescarFiltrosAsesor();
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

    if (target === 'vistaInicio') renderizarInicio();
    if (target === 'vistaNotas') refrescarFiltrosSabana();
    if (target === 'vistaAsistencia') refrescarFiltrosAsistencia();
    if (target === 'vistaComportamiento') refrescarFiltrosComportamiento();
    if (target === 'vistaRendimiento') refrescarFiltrosRendimiento();
    if (target === 'vistaAsesor') refrescarFiltrosAsesor();
    cerrarMenu();
  };

  botones.forEach(btn => btn.addEventListener('click', () => activarVista(btn.dataset.tab)));
  botonesInferiores.forEach(btn => btn.addEventListener('click', () => activarVista(btn.dataset.tabInf)));
}

function avisarPinPorDefecto(resp) {
  if (!resp || !resp.pinPorDefecto || sessionStorage.getItem('aviso_pin_defecto')) return;
  sessionStorage.setItem('aviso_pin_defecto', '1');
  alert('⚠️ Está usando el PIN por defecto. Cámbielo ahora en Administración → Cambiar PIN.');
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
    const msg = document.getElementById('msgLoginDocente');
    const btn = document.getElementById('btnEntrarDocente');

    if (!pin) return;
    msg.classList.add('hidden');

    const mostrarError = (texto) => {
      msg.textContent = texto;
      msg.classList.remove('hidden');
    };

    const dbLocal = obtenerDBLocal();
    if (!navigator.onLine) {
      // Sin internet: se verifica el PIN contra el verificador local (nunca se guarda el PIN).
      if (dbLocal.colegios.length === 0) {
        return mostrarError('Sin conexión y sin datos locales previos. Conéctese a internet la primera vez.');
      }
      if (!hayVerificadorPin()) {
        return mostrarError('Conéctese a internet una vez para activar el ingreso sin conexión.');
      }
      if (!(await verificarPinLocal(pin))) {
        return mostrarError('PIN incorrecto.');
      }
      guardarToken('local'); // sesión local; los cambios se encolan hasta iniciar sesión en línea
      mostrarPantallaDocente();
      refrescarTodasLasVistas();
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Verificando...';
    let respSesion;
    try {
      respSesion = await iniciarSesionServidor(pin);
    } catch {
      respSesion = { ok: false, error: 'Error de conexión. Intente nuevamente.' };
    }
    if (!respSesion.ok) {
      btn.disabled = false;
      btn.textContent = 'Ingresar al Sistema';
      return mostrarError(respSesion.error || 'PIN incorrecto o error de conexión.');
    }

    guardarToken(respSesion.token);
    await guardarVerificadorPin(pin);
    const resp = await sincronizarTodoDesdeNube();
    btn.disabled = false;
    btn.textContent = 'Ingresar al Sistema';

    if (!resp.ok) {
      cerrarSesionDocente();
      return mostrarError(resp.error || 'No se pudo sincronizar. Intente nuevamente.');
    }

    mostrarPantallaDocente();
    refrescarTodasLasVistas();
    avisarPinPorDefecto({ ...resp, pinPorDefecto: resp.pinPorDefecto || respSesion.pinPorDefecto });
    revisarConflictosPendientes();
  });

  // El servidor dejó de reconocer la sesión (venció o se cambió el PIN): pedir el PIN de nuevo.
  window.addEventListener('sesion-expirada', () => {
    mostrarPantallaLogin();
    const msg = document.getElementById('msgLoginDocente');
    if (msg) {
      msg.textContent = 'Ingrese su PIN para volver a sincronizar con la nube (sus datos locales están a salvo).';
      msg.classList.remove('hidden');
    }
  });

  document.getElementById('formLoginFamilias').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ci = document.getElementById('famCi').value.trim();
    const fechaNac = document.getElementById('famFechaNac').value;
    const resBox = document.getElementById('resultadoConsultaFamilia');
    const btn = document.getElementById('btnConsultarFamilia');

    btn.disabled = true;
    btn.textContent = 'Consultando...';
    resBox.classList.remove('hidden');
    resBox.innerHTML = '<p class="text-xs text-slate-500 text-center py-4">Cargando boletín individual...</p>';

    try {
      const resp = await llamarServidor('consultarPortalEstudiante', { ci, fechaNac });
      if (!resp.ok) {
        cardLogin.classList.remove('max-w-4xl');
        cardLogin.classList.add('max-w-md');
        resBox.innerHTML = `<p class="text-xs text-rose-600 font-bold text-center bg-rose-50 p-3 rounded-xl border border-rose-200">${esc(resp.error)}</p>`;
      } else {
        cardLogin.classList.remove('max-w-md');
        cardLogin.classList.add('max-w-4xl');
        resBox.innerHTML = `
          <div class="flex justify-end mb-3">
            <button type="button" id="btnDescargarPdfFamilia"
              class="bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold px-4 py-2 rounded-xl shadow-sm transition flex items-center gap-1.5">
              <span>📕</span> <span>Descargar Ficha PDF</span>
            </button>
          </div>
          ${generarHtmlBoletinIndividual(resp.ficha)}
        `;
        document.getElementById('btnDescargarPdfFamilia')?.addEventListener('click', () => {
          exportarFichaEstudiantePDF(resp.ficha, { ci, fechaNac });
        });
      }
    } catch {
      resBox.innerHTML = '<p class="text-xs text-rose-600 font-bold text-center">Se requiere conexión a internet para consultar.</p>';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Consultar Boletín';
    }
  });

  document.getElementById('btnCerrarSesion').addEventListener('click', () => {
    if (navigator.onLine && obtenerToken() && obtenerToken() !== 'local') {
      llamarServidor('cerrarSesion').catch(() => {}); // invalida el token en el servidor
    }
    cerrarSesionDocente();
    document.getElementById('loginPinDocente').value = '';
    mostrarPantallaLogin();
  });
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

  // Los datos locales viven en IndexedDB: se cargan antes de dibujar cualquier pantalla.
  await iniciarAlmacenamiento();
  window.addEventListener('almacenamiento-error', (ev) => {
    alert('⚠️ No se pudo guardar en este dispositivo (' + ((ev.detail && ev.detail.mensaje) || 'sin espacio') + '). ' +
      'Sincronice y descargue un respaldo ahora para no perder cambios.');
  });
  // Otra pestaña guardó cambios: esta se actualiza.
  window.addEventListener('almacenamiento-actualizado', () => {
    if (obtenerToken()) refrescarTodasLasVistas();
  });

  configurarLogin();
  configurarMenuLateral();
  configurarInicio({ abrirConflictos: () => abrirModalConflictos(refrescarTodasLasVistas) });

  inicializarModuloAdmin(refrescarTodasLasVistas);
  inicializarModuloSabana();
  inicializarModuloAsistencia();
  inicializarModuloComportamiento();
  inicializarModuloRendimiento();
  inicializarModuloAsesor();

  document.getElementById('btnSincronizarManual').addEventListener('click', async () => {
    const btn = document.getElementById('btnSincronizarManual');
    btn.textContent = '⏳...';
    const resp = await sincronizarTodoDesdeNube();
    btn.textContent = '🔄 Sincronizar';
    if (!resp.ok && resp.error) {
      alert(resp.error);
    } else {
      refrescarTodasLasVistas();
      revisarConflictosPendientes();
    }
  });

  // Otro dispositivo cambió algo que este también cambió: se pide decidir cuál valor conservar.
  window.addEventListener('conflictos-notas', () => {
    setTimeout(() => abrirModalConflictos(refrescarTodasLasVistas), 0);
  });

  window.addEventListener('online', async () => {
    if (obtenerToken() === 'local') {
      window.dispatchEvent(new CustomEvent('sesion-expirada'));
      return;
    }
    await procesarColaPendiente();
    actualizarEstadoRed();
  });
  window.addEventListener('offline', actualizarEstadoRed);

  if (obtenerToken()) {
    mostrarPantallaDocente();
    refrescarTodasLasVistas();
    if (navigator.onLine) {
      const respInicial = await sincronizarTodoDesdeNube();
      if (respInicial.sinSesion) {
        window.dispatchEvent(new CustomEvent('sesion-expirada'));
        return;
      }
      refrescarTodasLasVistas();
      avisarPinPorDefecto(respInicial);
      revisarConflictosPendientes();
    }
  } else {
    mostrarPantallaLogin();
  }
}

arrancar();
