// Resolución de conflictos de notas/asistencia entre dispositivos.
// Un conflicto aparece cuando dos dispositivos cambian la MISMA nota con valores distintos:
// el servidor no sobrescribe y el docente elige cuál conservar.
import { LOTES_VERSIONADOS, claveVersion, enviarConRespaldoOffline } from './api.js';
import {
  obtenerDBLocal, guardarDBLocal, obtenerConflictos, guardarConflictos, obtenerVersiones, guardarVersiones
} from './storage.js';
import { esc } from './utils.js';

const CONFIG_TABLA = Object.fromEntries(
  Object.entries(LOTES_VERSIONADOS).map(([accion, c]) => [c.tabla, { ...c, accion }])
);
const ESTADOS_ASISTENCIA = { P: 'Presente', F: 'Falta', R: 'Retraso', L: 'Licencia' };

const vacio = (v) => v === '' || v === null || v === undefined;
const mismoTexto = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();

// ---------- Texto legible ----------
function textoValores(tabla, v) {
  if (tabla === 'Asistencia') return v.ESTADO ? (ESTADOS_ASISTENCIA[v.ESTADO] || v.ESTADO) : '(sin registro)';
  if (tabla === 'AsesorNotas') {
    const f = (x) => (vacio(x) ? '–' : String(x));
    const partes = [`1: ${f(v.T1)}`, `2: ${f(v.T2)}`, `3: ${f(v.T3)}`];
    if (!vacio(v.T4)) partes.push(`4: ${f(v.T4)}`);
    return `Periodos ${partes.join(' · ')}`;
  }
  return vacio(v.NOTA) ? '(sin nota)' : String(v.NOTA);
}

export function describirConflicto(db, c) {
  const est = (db.estudiantes || []).find(e => mismoTexto(e.ID_EST, c.clave.ID_EST));
  const nombre = est ? est.APELLIDOS_NOMBRES : c.clave.ID_EST;
  let detalle = '';

  if (c.tabla === 'Calificaciones') {
    const act = (db.actividades || []).find(a => mismoTexto(a.ID_ACT, c.clave.ID_ACT));
    detalle = act ? `Actividad: ${act.TITULO}` : 'Nota de actividad';
  } else if (c.tabla === 'Asistencia') {
    detalle = `Asistencia del ${c.clave.FECHA}`;
  } else if (c.tabla === 'AsesorNotas') {
    const area = (db.asesorAreas || []).find(a => mismoTexto(a.ID_AREA_ASESOR, c.clave.ID_AREA_ASESOR));
    detalle = area ? `Asesoría: ${area.NOMBRE}` : 'Notas de asesoría';
  } else {
    let titulo = 'Nota auxiliar';
    (db.auxGrupos || []).forEach(g => {
      try {
        const sub = JSON.parse(g.SUBCRITERIOS_JSON || '[]').find(s => s && mismoTexto(s.id, c.clave.ID_SUB));
        if (sub) titulo = `${g.TITULO} → ${sub.titulo || ''}`;
      } catch { /* JSON dañado */ }
    });
    detalle = titulo;
  }
  return {
    estudiante: nombre,
    detalle,
    textoNube: textoValores(c.tabla, c.servidor),
    textoMio: textoValores(c.tabla, c.cliente)
  };
}

// ---------- Aplicar valores a la base local ----------
export function aplicarValoresLocales(db, cfg, clave, valores, version) {
  const lista = db[cfg.local] = db[cfg.local] || [];
  const idx = lista.findIndex(r => cfg.campos.every(campo => mismoTexto(r[campo], clave[campo])));
  const sinValores = cfg.valores.every(campo => vacio(valores[campo]));

  if (sinValores) {
    if (idx >= 0) lista.splice(idx, 1);
    return;
  }
  if (idx >= 0) {
    cfg.valores.forEach(campo => { lista[idx][campo] = valores[campo]; });
    lista[idx].ACTUALIZADO = version;
  } else {
    const fila = {};
    cfg.campos.forEach(campo => { fila[campo] = clave[campo]; });
    cfg.valores.forEach(campo => { fila[campo] = valores[campo]; });
    fila.ACTUALIZADO = version;
    lista.push(fila);
  }
}

// ---------- Resolver ----------
export async function resolverConflicto(conflicto, decision) {
  const cfg = CONFIG_TABLA[conflicto.tabla];
  if (!cfg) return { ok: false };
  guardarConflictos(obtenerConflictos().filter(x => x.id !== conflicto.id));

  const db = obtenerDBLocal();
  if (decision === 'nube') {
    aplicarValoresLocales(db, cfg, conflicto.clave, conflicto.servidor, conflicto.actualizadoServidor);
    guardarDBLocal(db);
    const versiones = obtenerVersiones();
    const k = claveVersion(cfg, conflicto.clave);
    if (conflicto.actualizadoServidor) versiones[k] = String(conflicto.actualizadoServidor); else delete versiones[k];
    guardarVersiones(versiones);
    return { ok: true };
  }

  // "Conservar la mía": se reenvía mi valor tomando como base la versión actual del servidor.
  aplicarValoresLocales(db, cfg, conflicto.clave, conflicto.cliente, conflicto.actualizadoServidor);
  guardarDBLocal(db);
  const item = { ...conflicto.clave, ...conflicto.cliente, BASE: conflicto.actualizadoServidor };
  return enviarConRespaldoOffline(cfg.accion, { [cfg.lista]: [item] });
}

export async function resolverTodos(decision) {
  for (const c of obtenerConflictos().slice()) {
    await resolverConflicto(c, decision);
  }
}

// ---------- Ventana ----------
export function abrirModalConflictos(alCambiar) {
  if (typeof document === 'undefined' || obtenerConflictos().length === 0) return;
  let overlay = document.getElementById('modalConflictos');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'modalConflictos';
    overlay.className = 'fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-3';
    document.body.appendChild(overlay);
  }

  const cerrar = () => overlay.remove();

  const pintar = () => {
    const lista = obtenerConflictos();
    if (lista.length === 0) {
      cerrar();
      if (alCambiar) alCambiar();
      return;
    }
    const db = obtenerDBLocal();
    overlay.innerHTML = `
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col">
        <div class="p-4 border-b border-slate-200">
          <h3 class="text-sm font-extrabold text-slate-900">⚠️ ${esc(lista.length)} cambio(s) chocaron con otro dispositivo</h3>
          <p class="text-[11px] text-slate-600 mt-1">Estas notas se modificaron en otro lugar mientras usted también las cambiaba. Elija cuál valor conservar; nada se sobrescribió todavía.</p>
        </div>
        <div class="p-3 space-y-2.5 overflow-y-auto">
          ${lista.map((c, i) => {
            const d = describirConflicto(db, c);
            return `
            <div class="border border-slate-200 rounded-xl p-3 space-y-2">
              <div>
                <p class="text-xs font-bold text-slate-900">${esc(d.estudiante)}</p>
                <p class="text-[11px] text-slate-500">${esc(d.detalle)}</p>
              </div>
              <div class="grid grid-cols-2 gap-2 text-[11px]">
                <div class="bg-indigo-50 rounded-lg p-2"><span class="block text-slate-500">Su cambio</span><strong class="text-sm">${esc(d.textoMio)}</strong></div>
                <div class="bg-amber-50 rounded-lg p-2"><span class="block text-slate-500">En la nube</span><strong class="text-sm">${esc(d.textoNube)}</strong></div>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <button type="button" data-res="mia" data-i="${esc(i)}" class="bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold py-2 rounded-lg">Conservar el mío</button>
                <button type="button" data-res="nube" data-i="${esc(i)}" class="bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold py-2 rounded-lg">Usar el de la nube</button>
              </div>
            </div>`;
          }).join('')}
        </div>
        <div class="p-3 border-t border-slate-200 flex flex-wrap gap-2">
          <button type="button" data-todos="mia" class="flex-1 bg-slate-800 text-white text-[11px] font-bold py-2 px-3 rounded-lg">Conservar todos los míos</button>
          <button type="button" data-todos="nube" class="flex-1 bg-slate-800 text-white text-[11px] font-bold py-2 px-3 rounded-lg">Usar todos los de la nube</button>
          <button type="button" data-cerrar class="w-full bg-white border border-slate-300 text-slate-700 text-[11px] font-bold py-2 rounded-lg">Decidir después</button>
        </div>
      </div>`;
  };

  overlay.onclick = async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.hasAttribute('data-cerrar')) return cerrar();
    btn.disabled = true;
    if (btn.dataset.todos) {
      await resolverTodos(btn.dataset.todos);
    } else if (btn.dataset.res) {
      const c = obtenerConflictos()[Number(btn.dataset.i)];
      if (c) await resolverConflicto(c, btn.dataset.res);
    }
    if (alCambiar) alCambiar();
    pintar();
  };

  pintar();
}
