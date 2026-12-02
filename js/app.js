import { obtenerDBLocal, obtenerColaOffline, obtenerPinGuardado, guardarPin } from './storage.js';
import { sincronizarTodoDesdeNube, procesarColaPendiente } from './api.js';
import { inicializarModuloAdmin, renderizarTodoAdmin } from './admin.js';

function actualizarEstadoRed() {
  const badge = document.getElementById('badgeConexion');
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
  const db = obtenerDBLocal();
  const hoy = new Date().toISOString().split('T')[0];

  // Buscar periodo activo o próximo a vencer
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

function configurarNavegacion() {
  const botones = document.querySelectorAll('[data-tab]');
  const vistas = document.querySelectorAll('.vista-modulo');

  botones.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      botones.forEach(b => b.classList.remove('bg-indigo-600', 'text-white'));
      botones.forEach(b => b.classList.add('bg-white', 'text-slate-700'));
      btn.classList.remove('bg-white', 'text-slate-700');
      btn.classList.add('bg-indigo-600', 'text-white');

      vistas.forEach(v => v.classList.add('hidden'));
      document.getElementById(target).classList.remove('hidden');
    });
  });
}

async function arrancar() {
  const pinInput = document.getElementById('txtPinAcceso');
  pinInput.value = obtenerPinGuardado();

  document.getElementById('btnSincronizarManual').addEventListener('click', async () => {
    guardarPin(pinInput.value.trim());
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

  configurarNavegacion();
  inicializarModuloAdmin(() => {
    actualizarBannerPeriodo();
    actualizarEstadoRed();
  });

  actualizarBannerPeriodo();
  actualizarEstadoRed();

  window.addEventListener('online', async () => {
    await procesarColaPendiente();
    actualizarEstadoRed();
  });
  window.addEventListener('offline', actualizarEstadoRed);

  if (obtenerPinGuardado() && navigator.onLine) {
    await sincronizarTodoDesdeNube();
    renderizarTodoAdmin();
    actualizarBannerPeriodo();
    actualizarEstadoRed();
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(console.error);
  }
}

arrancar();
