import {
  obtenerDBLocal,
  obtenerColaOffline,
  obtenerPinGuardado,
  guardarPin,
  cerrarSesionDocente
} from './storage.js';
import { sincronizarTodoDesdeNube, procesarColaPendiente, llamarServidor } from './api.js';
import { inicializarModuloAdmin, renderizarTodoAdmin } from './admin.js';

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
  const hoy = new Date().toISOString().split('T')[0];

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
    banner.innerHTML = `<span>⚠️ ¡Cierre próximo! ${colegio ? colegio.NOMBRE + ' — ' : ''}${periodoActivo.NOMBRE} termina el ${periodoActivo.FECHA_FIN}</span><span class="bg-white text-rose-700 px-2 py-0.5 rounded-md font-black">Faltan ${diffDias} día(s)</span>`;
  } else {
    banner.className = 'bg-indigo-900 text-indigo-100 px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-between';
    banner.innerHTML = `<span>📅 Periodo en curso: <strong>${periodoActivo.NOMBRE}</strong> (${colegio ? colegio.NOMBRE : ''})</span><span class="bg-indigo-700 text-white px-2 py-0.5 rounded-md font-bold">Cierra en ${diffDias} días</span>`;
  }
}

function configurarMenuLateral() {
  const sidebar = document.getElementById('sidebarMenu');
  const backdrop = document.getElementById('sidebarBackdrop');
  const btnAbrir = document.getElementById('btnMenuHamburguesa');
  const btnCerrar = document.getElementById('btnCerrarSidebar');
  const botones = document.querySelectorAll('[data-tab]');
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

  botones.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      botones.forEach(b => {
        b.classList.remove('bg-indigo-600', 'text-white', 'shadow-sm');
        b.classList.add('text-slate-700', 'hover:bg-slate-100');
      });
      btn.classList.remove('text-slate-700', 'hover:bg-slate-100');
      btn.classList.add('bg-indigo-600', 'text-white', 'shadow-sm');

      vistas.forEach(v => v.classList.add('hidden'));
      document.getElementById(target).classList.remove('hidden');
      tituloModulo.textContent = btn.dataset.titulo || 'Cuaderno Pedagógico';
      cerrarMenu();
    });
  });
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
  // Cambiar pestañas en el Login (Docente vs Familias)
  const tabDoc = document.getElementById('tabLoginDocente');
  const tabFam = document.getElementById('tabLoginFamilias');
  const panelDoc = document.getElementById('panelLoginDocente');
  const panelFam = document.getElementById('panelLoginFamilias');

  tabDoc.addEventListener('click', () => {
    tabDoc.className = 'flex-1 py-2 text-xs font-extrabold rounded-xl bg-indigo-600 text-white';
    tabFam.className = 'flex-1 py-2 text-xs font-bold rounded-xl text-slate-600 hover:bg-slate-100';
    panelDoc.classList.remove('hidden');
    panelFam.classList.add('hidden');
  });

  tabFam.addEventListener('click', () => {
    tabFam.className = 'flex-1 py-2 text-xs font-extrabold rounded-xl bg-emerald-600 text-white';
    tabDoc.className = 'flex-1 py-2 text-xs font-bold rounded-xl text-slate-600 hover:bg-slate-100';
    panelFam.classList.remove('hidden');
    panelDoc.classList.add('hidden');
  });

  // Ojito mostrar/ocultar PIN
  const inputPin = document.getElementById('loginPinDocente');
  document.getElementById('btnTogglePin').addEventListener('click', () => {
    inputPin.type = inputPin.type === 'password' ? 'text' : 'password';
  });

  // Ingreso Docente
  document.getElementById('formLoginDocente').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = inputPin.value.trim();
    const msg = document.getElementById('msgLoginDocente');
    const btn = document.getElementById('btnEntrarDocente');

    if (!pin) return;
    msg.classList.add('hidden');
    guardarPin(pin);

    // Si no hay internet pero ya existe base local previa, permite entrar en modo offline
    const dbLocal = obtenerDBLocal();
    if (!navigator.onLine) {
      if (dbLocal.colegios.length > 0) {
        mostrarPantallaDocente();
        renderizarTodoAdmin();
        actualizarBannerPeriodo();
        actualizarEstadoRed();
        return;
      }
      msg.textContent = 'Sin conexión y sin datos locales previos. Conéctese a internet la primera vez.';
      msg.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Verificando...';
    const resp = await sincronizarTodoDesdeNube();
    btn.disabled = false;
    btn.textContent = 'Ingresar al Sistema';

    if (!resp.ok) {
      cerrarSesionDocente();
      msg.textContent = resp.error || 'PIN incorrecto o error de conexión.';
      msg.classList.remove('hidden');
      return;
    }

    mostrarPantallaDocente();
    renderizarTodoAdmin();
    actualizarBannerPeriodo();
    actualizarEstadoRed();
  });

  // Consulta rápida Familias desde Login (se completará con el boletín en Etapa 3)
  document.getElementById('formLoginFamilias').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ci = document.getElementById('famCi').value.trim();
    const fechaNac = document.getElementById('famFechaNac').value;
    const resBox = document.getElementById('resultadoConsultaFamilia');
    const btn = document.getElementById('btnConsultarFamilia');

    btn.disabled = true;
    btn.textContent = 'Buscando...';
    resBox.classList.remove('hidden');
    resBox.innerHTML = '<p class="text-xs text-slate-500 text-center">Consultando datos del estudiante...</p>';

    try {
      const resp = await llamarServidor('consultarPortalEstudiante', { ci, fechaNac });
      if (!resp.ok) {
        resBox.innerHTML = `<p class="text-xs text-rose-600 font-bold text-center">${resp.error}</p>`;
      } else {
        resBox.innerHTML = `
          <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs space-y-1">
            <p class="font-extrabold text-emerald-950">✅ Estudiante verificado:</p>
            <p class="font-bold text-slate-800">${resp.estudiante.APELLIDOS_NOMBRES}</p>
            <p class="text-[11px] text-slate-500">El boletín completo de notas, asistencia y comportamiento se habilitará aquí en la Etapa 3.</p>
          </div>
        `;
      }
    } catch {
      resBox.innerHTML = '<p class="text-xs text-rose-600 font-bold text-center">Se requiere conexión a internet para consultar.</p>';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Consultar Boletín';
    }
  });

  // Cerrar Sesión Docente
  document.getElementById('btnCerrarSesion').addEventListener('click', () => {
    cerrarSesionDocente();
    document.getElementById('loginPinDocente').value = '';
    mostrarPantallaLogin();
  });
}

async function arrancar() {
  configurarLogin();
  configurarMenuLateral();

  inicializarModuloAdmin(() => {
    actualizarBannerPeriodo();
    actualizarEstadoRed();
  });

  document.getElementById('btnSincronizarManual').addEventListener('click', async () => {
    const btn = document.getElementById('btnSincronizarManual');
    btn.textContent = '⏳...';
    const resp = await sincronizarTodoDesdeNube();
    btn.textContent = '🔄 Sincronizar';
    if (!resp.ok && resp.error) {
      alert(resp.error);
    } else {
      renderizarTodoAdmin();
      actualizarBannerPeriodo();
      actualizarEstadoRed();
    }
  });

  window.addEventListener('online', async () => {
    await procesarColaPendiente();
    actualizarEstadoRed();
  });
  window.addEventListener('offline', actualizarEstadoRed);

  // Si ya hay sesión guardada en el dispositivo, entra directo sin pedir PIN de nuevo
  const pinGuardado = obtenerPinGuardado();
  if (pinGuardado) {
    mostrarPantallaDocente();
    renderizarTodoAdmin();
    actualizarBannerPeriodo();
    actualizarEstadoRed();

    if (navigator.onLine) {
      await sincronizarTodoDesdeNube();
      renderizarTodoAdmin();
      actualizarBannerPeriodo();
      actualizarEstadoRed();
    }
  } else {
    mostrarPantallaLogin();
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(console.error);
  }
}

arrancar();
