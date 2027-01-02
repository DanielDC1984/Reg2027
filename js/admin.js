import { colegioUsaSubareas, tieneSubareasColegio, etiquetaSubareas, abrirEditorSubareas } from './subareas.js';
import { textoDiagnosticoSync } from './diagnostico-sync.js';
import { DIAS_SEMANA, generarId, esModoPonderado, normalizarModoEvaluacion } from './config.js';
import { obtenerDBLocal, guardarDBLocal, guardarToken, obtenerColaOffline, guardarColaOffline, guardarConflictos, obtenerConflictos, obtenerErroresCola, guardarErroresCola, obtenerEstadoAlmacenamiento, rotarClaveLocal, obtenerRescatesLocales } from './storage.js';
import { enviarConRespaldoOffline, llamarServidor, sincronizarTodoDesdeNube, esperarEnvios, haySesionNube } from './api.js';
import { analizarRespaldo } from './respaldo.js';
import { describirCascada, aplicarCascadaLocal } from './cascada.js';
import { esc, anioSugerido } from './utils.js';
import { hacerPlegablesLasTarjetas } from './interfaz.js';
import { subirLogo, quitarLogo, obtenerLogo } from './logo.js';
import { VERSION_APP } from './version.js';

let onCambioGlobal = null;
const KEY_DOCENTE = 'reg_pedagogico_nombre_docente';
const DOCENTE_DEFECTO = 'DANIEL MAURICIO DELGADO CAMARGO';

const MAPA_GRADOS_SIE = {
  PRIMERO: '1RO',
  SEGUNDO: '2DO',
  TERCERO: '3RO',
  CUARTO: '4TO',
  QUINTO: '5TO',
  SEXTO: '6TO'
};

export function inicializarModuloAdmin(callbackActualizar) {
  onCambioGlobal = callbackActualizar;
  cargarNombreDocenteAdmin();
  renderizarChecksDias();
  asignarEventosAdmin();
  renderizarTodoAdmin();
  prepararInterfazAdmin();
  configurarLogo();
  configurarPortalFamilias();
  configurarAccesosFamilia();
  configurarRescates();
  configurarRechazos();
}

// Administración: tarjetas plegables (solo el título hasta tocarlas) y año de gestión sugerido.
function prepararInterfazAdmin() {
  const seccion = document.getElementById('vistaAdmin');
  const tarjetas = hacerPlegablesLasTarjetas(seccion, { abiertas: ['5.1'] });

  if (seccion && tarjetas.length && !document.getElementById('btnPlegarTodoAdmin')) {
    const barra = document.createElement('div');
    barra.className = 'flex justify-end gap-2';
    barra.innerHTML = `
      <button type="button" id="btnExpandirTodoAdmin" class="text-xs font-bold text-indigo-700 hover:underline px-2 py-1">Expandir todo</button>
      <button type="button" id="btnPlegarTodoAdmin" class="text-xs font-bold text-slate-500 hover:underline px-2 py-1">Plegar todo</button>`;
    seccion.insertBefore(barra, seccion.firstChild);
    barra.querySelector('#btnExpandirTodoAdmin').addEventListener('click', () => tarjetas.forEach(t => t.abrir(true)));
    barra.querySelector('#btnPlegarTodoAdmin').addEventListener('click', () => tarjetas.forEach(t => t.abrir(false)));
  }

  const gestion = document.getElementById('txtGestionColegio');
  if (gestion) {
    gestion.defaultValue = String(anioSugerido());
    gestion.value = gestion.defaultValue;
  }
}

function cargarNombreDocenteAdmin() {
  const input = document.getElementById('txtNombreDocenteAdmin');
  if (!input) return;
  input.value = localStorage.getItem(KEY_DOCENTE) || DOCENTE_DEFECTO;
}

function renderizarChecksDias() {
  const cont = document.getElementById('contenedorDiasCurso');
  cont.innerHTML = DIAS_SEMANA.map(d => `
    <label class="inline-flex items-center gap-1.5 bg-slate-100 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer select-none border border-slate-200">
      <input type="checkbox" name="chkDiaCurso" value="${d.id}" class="accent-indigo-600 rounded">
      <span>${d.label}</span>
    </label>
  `).join('');
}

export function renderizarTodoAdmin() {
  cargarNombreDocenteAdmin();
  const db = obtenerDBLocal();
  const selCol = document.getElementById('adminSelectColegio');
  const colActual = selCol.value;

  selCol.innerHTML = db.colegios.length
    ? db.colegios.map(c => `<option value="${esc(c.ID_COLEGIO)}">${esc(c.NOMBRE)} (${esc(c.GESTION)}) - ${esc(c.TIPO_PERIODO)}</option>`).join('')
    : '<option value="">-- Cree primero una Unidad Educativa --</option>';

  if (colActual && db.colegios.some(c => c.ID_COLEGIO === colActual)) {
    selCol.value = colActual;
  }

  const idColegioActivo = selCol.value;
  renderizarListaColegios(db);
  renderizarPeriodos(db, idColegioActivo);
  renderizarDimensiones(db, idColegioActivo);
  renderizarCursosYEstudiantes(db, idColegioActivo);
  renderizarSelectorAccesos(db);
}

function renderizarListaColegios(db) {
  const cont = document.getElementById('listaColegiosAdmin');
  if (!db.colegios.length) {
    cont.innerHTML = '<p class="text-xs text-slate-400 italic">No hay unidades educativas registradas.</p>';
    return;
  }
  cont.innerHTML = db.colegios.map(c => `
    <div class="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs">
      <div>
        <strong class="text-slate-900">${esc(c.NOMBRE)}</strong>
        <span class="ml-2 px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded-md font-bold">${esc(c.GESTION)}</span>
        <span class="ml-1 text-slate-500">• Régimen ${esc(c.TIPO_PERIODO)}</span>
        <span class="ml-1 text-slate-500">• ${colegioUsaSubareas(c) ? 'Con subáreas' : 'Sin subáreas'}</span>
      </div>
      <div class="flex gap-1">
        <button data-edit-col="${esc(c.ID_COLEGIO)}" class="text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded font-bold">Editar</button>
        <button data-del-col="${esc(c.ID_COLEGIO)}" class="text-rose-600 hover:bg-rose-50 px-2 py-1 rounded font-bold">Eliminar</button>
      </div>
    </div>
  `).join('');
}

function renderizarPeriodos(db, idColegio) {
  const cont = document.getElementById('listaPeriodosAdmin');
  const lista = db.periodos.filter(p => p.ID_COLEGIO === idColegio);
  if (!lista.length) {
    cont.innerHTML = '<p class="text-xs text-slate-400 italic">Sin periodos configurados para este colegio.</p>';
    return;
  }
  cont.innerHTML = lista.map(p => `
    <div class="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs">
      <div>
        <strong class="text-slate-800">${esc(p.NOMBRE)}</strong>
        <span class="text-slate-500 ml-2">${esc(p.FECHA_INICIO)} al ${esc(p.FECHA_FIN)}</span>
      </div>
      <div class="flex gap-1">
        <button data-edit-per="${esc(p.ID_PERIODO)}" class="text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded font-bold">Editar</button>
        <button data-del-per="${esc(p.ID_PERIODO)}" class="text-rose-600 hover:bg-rose-50 px-2 py-1 rounded font-bold">✕</button>
      </div>
    </div>
  `).join('');
}

function renderizarDimensiones(db, idColegio) {
  const cont = document.getElementById('listaDimensionesAdmin');
  const lista = db.dimensiones
    .filter(d => d.ID_COLEGIO === idColegio)
    .sort((a, b) => Number(a.ORDEN) - Number(b.ORDEN));

  let totalRegular = 0;
  lista.forEach(d => {
    if (d.ES_EXTRACURRICULAR !== 'SI') totalRegular += Number(d.PUNTAJE_MAX || 0);
  });

  document.getElementById('lblSumaDimensiones').textContent = `Total regulares: ${totalRegular} pts`;

  if (!lista.length) {
    cont.innerHTML = '<p class="text-xs text-slate-400 italic">Agregue dimensiones (ej. Ser 10, Saber 45, Hacer 45 o Extracurricular).</p>';
    return;
  }

  cont.innerHTML = lista.map(d => {
    const modoTexto = !normalizarModoEvaluacion(d.MODO_EVALUACION) ? 'Modo inválido' : esModoPonderado(d.MODO_EVALUACION) ? 'Sobre 100 (%)' : 'Directo';
    return `
      <div class="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="bg-slate-200 text-slate-700 font-bold px-1.5 py-0.5 rounded">#${esc(d.ORDEN)}</span>
          <strong class="text-slate-900">${esc(d.NOMBRE)}</strong>
          <span class="font-black text-indigo-700">${esc(d.PUNTAJE_MAX)} pts</span>
          <span class="text-[10px] bg-slate-200/80 text-slate-700 px-1.5 py-0.5 rounded font-semibold">${modoTexto}</span>
          ${d.ES_EXTRACURRICULAR === 'SI'
            ? '<span class="bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full text-[10px] font-bold">Extracurricular (+Suma)</span>'
            : ''}
        </div>
        <div class="flex gap-1">
          <button data-edit-dim="${esc(d.ID_DIM)}" class="text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded font-bold">Editar</button>
          <button data-del-dim="${esc(d.ID_DIM)}" class="text-rose-600 hover:bg-rose-50 px-2 py-1 rounded font-bold">✕</button>
        </div>
      </div>
    `;
  }).join('');
}

function renderizarCursosYEstudiantes(db, idColegio) {
  const listaCursos = db.cursos.filter(c => c.ID_COLEGIO === idColegio);
  const contCursos = document.getElementById('listaCursosAdmin');
  const selCursoEst = document.getElementById('selectCursoEstudiantes');
  const cursoSelActual = selCursoEst.value;

  contCursos.innerHTML = listaCursos.length
    ? listaCursos.map(c => `
      <div class="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs">
        <div>
          <strong class="text-slate-900">${esc(c.CURSO)}</strong> — <span class="text-indigo-700 font-semibold">${esc(c.AREA)}</span>
          <span class="ml-2 text-[11px] bg-slate-200 px-2 py-0.5 rounded font-mono">${esc(c.DIAS_CLASE)}</span>
        </div>
        <div class="flex gap-1">
          ${colegioUsaSubareas(db.colegios.find(col=>col.ID_COLEGIO===idColegio)) ? `<button type="button" data-subareas-curso="${esc(c.ID_CURSO)}" class="text-teal-700 hover:bg-teal-50 px-2 py-1 rounded font-bold">${etiquetaSubareas(c)}</button>` : ''}
          <button data-edit-cur="${esc(c.ID_CURSO)}" class="text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded font-bold">Editar</button>
          <button data-del-cur="${esc(c.ID_CURSO)}" class="text-rose-600 hover:bg-rose-50 px-2 py-1 rounded font-bold">✕</button>
        </div>
      </div>
    `).join('')
    : '<p class="text-xs text-slate-400 italic">No hay cursos registrados en este colegio.</p>';

  selCursoEst.innerHTML = listaCursos.length
    ? listaCursos.map(c => `<option value="${esc(c.ID_CURSO)}">${esc(c.CURSO)} (${esc(c.AREA)})</option>`).join('')
    : '<option value="">-- Se creará automáticamente al subir PDF SIE --</option>';

  if (cursoSelActual && listaCursos.some(c => c.ID_CURSO === cursoSelActual)) {
    selCursoEst.value = cursoSelActual;
  }

  renderizarTablaEstudiantes(db, selCursoEst.value);
}

function renderizarTablaEstudiantes(db, idCurso) {
  const tbody = document.getElementById('tbodyEstudiantesAdmin');
  const ests = db.estudiantes
    .filter(e => e.ID_CURSO === idCurso)
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  const activos = ests.filter(e => String(e.ESTADO || 'EFECTIVO').toUpperCase() !== 'RETIRADO').length;
  const retirados = ests.length - activos;
  document.getElementById('lblTotalEstudiantesCurso').textContent = retirados > 0
    ? `${activos} efectivos (${retirados} retirados)`
    : `${ests.length} estudiantes`;

  tbody.innerHTML = ests.length
    ? ests.map((e, idx) => {
      const esRetirado = String(e.ESTADO || 'EFECTIVO').toUpperCase() === 'RETIRADO';
      const claseFila = esRetirado ? 'bg-rose-50/50 opacity-70' : 'hover:bg-slate-50';
      const claseNombre = esRetirado ? 'line-through text-slate-400' : 'text-slate-800';
      const btnEstado = esRetirado
        ? `<button data-toggle-estado-est="${esc(e.ID_EST)}" title="Clic para reactivar estudiante" class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 hover:bg-rose-200 font-bold text-[10px]">Retirado</button>`
        : `<button data-toggle-estado-est="${esc(e.ID_EST)}" title="Clic para marcar como Retirado" class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 hover:bg-emerald-200 font-bold text-[10px]">Efectivo</button>`;

      return `
        <tr class="${claseFila}">
          <td class="py-1.5 px-2 text-slate-400 font-mono">${idx + 1}</td>
          <td class="py-1.5 px-2 font-mono text-[11px] text-slate-500">${esc(e.RUDE || '-')}</td>
          <td class="py-1.5 px-2 font-semibold ${claseNombre}">${esc(e.APELLIDOS_NOMBRES)}</td>
          <td class="py-1.5 px-2 text-center font-bold text-slate-600">${esc(e.GENERO || '-')}</td>
          <td class="py-1.5 px-2 font-mono text-slate-600">${esc(e.CI || '-')}</td>
          <td class="py-1.5 px-2 font-mono text-slate-600">${esc(e.FECHA_NAC || '-')}</td>
          <td class="py-1.5 px-2 text-right space-x-1.5 whitespace-nowrap">
            ${btnEstado}
            <button data-edit-est="${esc(e.ID_EST)}" class="text-indigo-600 hover:underline font-bold">Editar</button>
            <button data-del-est="${esc(e.ID_EST)}" class="text-rose-600 hover:underline font-bold">Quitar</button>
          </td>
        </tr>
      `;
    }).join('')
    : '<tr><td colspan="7" class="py-4 text-center text-slate-400 italic">Sin estudiantes en este curso.</td></tr>';
}

function asignarEventosAdmin() {
  // Guardar Nombre del Docente
  const formDoc = document.getElementById('formNombreDocente');
  if (formDoc) {
    formDoc.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = document.getElementById('txtNombreDocenteAdmin').value.trim().toUpperCase();
      if (!val) return;
      localStorage.setItem(KEY_DOCENTE, val);
      document.getElementById('txtNombreDocenteAdmin').value = val;
      const lbl = document.getElementById('lblDocenteGuardado');
      if (lbl) {
        lbl.classList.remove('hidden');
        setTimeout(() => lbl.classList.add('hidden'), 2500);
      }
    });
  }

  // Diagnóstico sin F12; se conserva sólo durante la sesión actual.
  const mostrarMedicion=()=>{
    const lbl=document.getElementById('lblDiagnosticoSync');
    if(lbl) lbl.textContent=textoDiagnosticoSync();
  };
  mostrarMedicion();
  window.addEventListener('diagnostico-sync',mostrarMedicion);

  // Descarga completa de recuperación: respeta cola, sesión y cambios concurrentes.
  const btnSyncCompleta=document.getElementById('btnSyncCompleta');
  if(btnSyncCompleta) btnSyncCompleta.addEventListener('click',async()=>{
    const lbl=document.getElementById('lblSyncCompleta');
    btnSyncCompleta.disabled=true;
    lbl.textContent='Comprobando la base completa…';
    try{
      const resp=await sincronizarTodoDesdeNube({forzarCompleta:true,protegerEdicion:true});
      if(!resp.ok) lbl.textContent=resp.error||'No se pudo sincronizar. Compruebe la conexión.';
      else if(resp.diferida) lbl.textContent='Se conservó la copia local: hay cambios pendientes o nuevos. Vuelva a sincronizar.';
      else {
        if(!resp.sinCambios&&onCambioGlobal) onCambioGlobal();
        lbl.textContent=resp.sinCambios?'Base completa verificada; sin cambios.':'Base completa actualizada.';
      }
    }catch{lbl.textContent='No se confirmó la descarga. Se conservó la copia local.';}
    finally{btnSyncCompleta.disabled=false;}
  });

  // Respaldos
  const btnJson = document.getElementById('btnRespaldoJson');
  if (btnJson) {
    btnJson.addEventListener('click', () => {
      if (!confirm('El respaldo JSON contiene datos personales y no está cifrado. Guárdelo en una ubicación privada y segura. ¿Descargar?')) return;
      const db = obtenerDBLocal();
      const blob = new Blob([JSON.stringify({ version: 1, generado: new Date().toISOString(), db }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `respaldo-cuaderno-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  }
  const btnDrive = document.getElementById('btnRespaldoDrive');
  if (btnDrive) {
    btnDrive.addEventListener('click', async () => {
      if (!navigator.onLine) return alert('Necesitas conexión a internet para crear la copia en Drive.');
      const lbl = document.getElementById('lblRespaldoDrive');
      btnDrive.disabled = true;
      btnDrive.textContent = 'Creando copia…';
      try {
        const resp = await llamarServidor('crearRespaldoDrive');
        if (resp.ok) {
          if (lbl) { lbl.textContent = `✅ ${resp.nombre}`; lbl.classList.remove('hidden'); }
        } else {
          alert(resp.error || 'No se pudo crear la copia.');
        }
      } catch {
        alert('Error de conexión al crear la copia.');
      } finally {
        btnDrive.disabled = false;
        btnDrive.textContent = '☁️ Copia en Drive';
      }
    });
  }

  // Restaurar respaldo desde un archivo JSON
  configurarRestauracion();

  mostrarEstadoAlmacenamiento();
  mostrarRechazos();

  // Cambiar PIN de Acceso Docente
  const formPin = document.getElementById('formCambiarPinDocente');
  if (formPin) {
    formPin.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!navigator.onLine) {
        return alert('Necesitas conexión a internet para actualizar el PIN en la nube.');
      }

      const pinActual = document.getElementById('txtPinActualAdmin').value.trim();
      const nuevoPin = document.getElementById('txtNuevoPinAdmin').value.trim();
      const confPin = document.getElementById('txtConfirmarPinAdmin').value.trim();
      const btn = document.getElementById('btnGuardarNuevoPin');
      const lbl = document.getElementById('lblPinActualizado');

      if (nuevoPin.length < 7 || nuevoPin.length > 128 || !/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(nuevoPin) || !/[^A-Za-zÁÉÍÓÚáéíóúÑñ\s]/.test(nuevoPin)) {
        return alert('Use entre 7 y 128 caracteres, con letras y números o símbolos.');
      }
      if (!pinActual) return alert('Ingrese su contraseña actual.');
      if (nuevoPin !== confPin) {
        return alert('Los PIN ingresados no coinciden.');
      }

      btn.disabled = true;
      btn.textContent = 'Guardando...';
      if (lbl) lbl.classList.add('hidden');

      try {
        if (!await esperarEnvios()) return alert('No se confirmó el guardado local. Sincronice primero.');
        const resp = await llamarServidor('cambiarPinDocente', { nuevoPin, pinActual });
        if (!resp.ok) {
          alert(resp.error || 'No se pudo cambiar el PIN.');
        } else {
          if (resp.token) guardarToken(resp.token);
          try { await rotarClaveLocal(nuevoPin); }
          catch {
            formPin.reset();
            return alert('La contraseña de la nube cambió, pero no se pudo cambiar la clave de la bóveda local. Conserve la contraseña anterior para abrir este dispositivo y actualizarla en el siguiente inicio.');
          }
          formPin.reset();
          if (lbl) {
            lbl.classList.remove('hidden');
            setTimeout(() => lbl.classList.add('hidden'), 4000);
          }
        }
      } catch {
        alert('Error de conexión al intentar actualizar el PIN.');
      } finally {
        btn.disabled = false;
        btn.textContent = '🔐 Actualizar contraseña';
      }
    });
  }

  document.getElementById('adminSelectColegio').addEventListener('change', renderizarTodoAdmin);
  document.getElementById('selectCursoEstudiantes').addEventListener('change', () => {
    renderizarTablaEstudiantes(obtenerDBLocal(), document.getElementById('selectCursoEstudiantes').value);
  });

  // Botón Vaciar curso actual (para limpiar listas mezcladas)
  document.getElementById('btnVaciarCurso').addEventListener('click', async () => {
    const idCurso = document.getElementById('selectCursoEstudiantes').value;
    if (!idCurso) return;
    const db = obtenerDBLocal();
    const estsCurso = db.estudiantes.filter(e => e.ID_CURSO === idCurso);
    if (!estsCurso.length) return alert('Este curso ya está vacío.');

    const idsEst = estsCurso.map(e => e.ID_EST);
    if (!confirm(describirCascada(db, 'estudiante', idsEst, `${idsEst.length} del curso`))) return;
    aplicarCascadaLocal(db, 'estudiante', idsEst);
    guardarDBLocal(db);
    renderizarTablaEstudiantes(db, idCurso);
    if (onCambioGlobal) onCambioGlobal();

    await enviarConRespaldoOffline('eliminarEstudiantesLote', { ids: idsEst });
  });

  // Guardar / Editar Colegio
  document.getElementById('formColegio').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idEdit = document.getElementById('hdnIdColegio').value;
    const registro = {
      ID_COLEGIO: idEdit || generarId('COL'),
      NOMBRE: document.getElementById('txtNombreColegio').value.trim().toUpperCase(),
      GESTION: document.getElementById('txtGestionColegio').value.trim(),
      TIPO_PERIODO: document.getElementById('selTipoPeriodo').value,
      MANEJA_SUBAREAS: document.getElementById('selManejaSubareas').value
    };
    const db = obtenerDBLocal();
    const idx = db.colegios.findIndex(c => c.ID_COLEGIO === registro.ID_COLEGIO);
    if (registro.MANEJA_SUBAREAS==='NO' && tieneSubareasColegio(db,registro.ID_COLEGIO))
      return alert('Quite primero las estructuras de subáreas del colegio en Cursos y Asesoría.');
    if (idx >= 0) db.colegios[idx] = {...db.colegios[idx],...registro};
    else db.colegios.push(registro);

    guardarDBLocal(db);
    e.target.reset();
    document.getElementById('hdnIdColegio').value = '';
    document.getElementById('txtGestionColegio').value = anioSugerido();
    renderizarTodoAdmin();
    if (onCambioGlobal) onCambioGlobal();
    await enviarConRespaldoOffline('guardarColegio', { payload: registro });
  });

  // Guardar / Editar Periodo
  document.getElementById('formPeriodo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idCol = document.getElementById('adminSelectColegio').value;
    if (!idCol) return alert('Seleccione una Unidad Educativa primero.');
    const idEdit = document.getElementById('hdnIdPeriodo').value;
    const registro = {
      ID_PERIODO: idEdit || generarId('PER'),
      ID_COLEGIO: idCol,
      NOMBRE: document.getElementById('txtNombrePeriodo').value.trim(),
      FECHA_INICIO: document.getElementById('txtInicioPeriodo').value,
      FECHA_FIN: document.getElementById('txtFinPeriodo').value
    };
    const db = obtenerDBLocal();
    const idx = db.periodos.findIndex(p => p.ID_PERIODO === registro.ID_PERIODO);
    if (idx >= 0) db.periodos[idx] = registro;
    else db.periodos.push(registro);

    guardarDBLocal(db);
    e.target.reset();
    document.getElementById('hdnIdPeriodo').value = '';
    renderizarTodoAdmin();
    if (onCambioGlobal) onCambioGlobal();
    await enviarConRespaldoOffline('guardarPeriodo', { payload: registro });
  });

  // Guardar / Editar Dimensión
  document.getElementById('formDimension').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idCol = document.getElementById('adminSelectColegio').value;
    if (!idCol) return alert('Seleccione una Unidad Educativa primero.');

    const idEdit = document.getElementById('hdnIdDim').value;
    const registro = {
      ID_DIM: idEdit || generarId('DIM'),
      ID_COLEGIO: idCol,
      NOMBRE: document.getElementById('txtNombreDim').value.trim(),
      PUNTAJE_MAX: Number(document.getElementById('txtPuntajeDim').value),
      MODO_EVALUACION: document.getElementById('selModoDim').value,
      ES_EXTRACURRICULAR: document.getElementById('chkExtraDim').checked ? 'SI' : 'NO',
      ORDEN: Number(document.getElementById('txtOrdenDim').value || 1)
    };

    const db = obtenerDBLocal();
    const idx = db.dimensiones.findIndex(d => d.ID_DIM === registro.ID_DIM);
    if (idx >= 0) db.dimensiones[idx] = registro;
    else db.dimensiones.push(registro);

    guardarDBLocal(db);
    e.target.reset();
    document.getElementById('hdnIdDim').value = '';
    renderizarTodoAdmin();
    if (onCambioGlobal) onCambioGlobal();
    await enviarConRespaldoOffline('guardarDimension', { payload: registro });
  });

  // Guardar / Editar Curso
  document.getElementById('formCurso').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idCol = document.getElementById('adminSelectColegio').value;
    if (!idCol) return alert('Seleccione una Unidad Educativa primero.');

    const idEdit = document.getElementById('hdnIdCurso').value;
    const diasSeleccionados = Array.from(document.querySelectorAll('input[name="chkDiaCurso"]:checked'))
      .map(chk => chk.value);

    const registro = {
      ID_CURSO: idEdit || generarId('CUR'),
      ID_COLEGIO: idCol,
      CURSO: document.getElementById('txtNombreCurso').value.trim().toUpperCase(),
      AREA: document.getElementById('txtAreaCurso').value.trim().toUpperCase(),
      DIAS_CLASE: diasSeleccionados.length ? diasSeleccionados.join(',') : 'LUN,MIE,VIE'
    };

    const db = obtenerDBLocal();
    const idx = db.cursos.findIndex(c => c.ID_CURSO === registro.ID_CURSO);
    if (idx >= 0) {
      if(db.cursos[idx].ID_COLEGIO!==idCol) return alert('No se puede cambiar el colegio de un curso existente.');
      // Una edición ordinaria no elimina el catálogo de subáreas ni lo reenvía.
      db.cursos[idx] = {...db.cursos[idx],...registro};
    }
    else db.cursos.push(registro);

    guardarDBLocal(db);
    e.target.reset();
    document.getElementById('hdnIdCurso').value = '';
    renderizarTodoAdmin();
    if (onCambioGlobal) onCambioGlobal();
    await enviarConRespaldoOffline('guardarCurso', { payload: registro });
  });

  // Guardar / Editar Estudiante Individual
  document.getElementById('formEstudianteIndividual').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idCurso = document.getElementById('selectCursoEstudiantes').value;
    if (!idCurso) return alert('Seleccione un curso primero.');

    const db = obtenerDBLocal();
    const idEdit = document.getElementById('hdnIdEst').value;
    const existente = idEdit ? db.estudiantes.find(st => st.ID_EST === idEdit) : null;

    const registro = {
      ID_EST: idEdit || generarId('EST'),
      ID_CURSO: idCurso,
      RUDE: document.getElementById('txtRudeEst').value.trim().toUpperCase(),
      APELLIDOS_NOMBRES: document.getElementById('txtNombreEst').value.trim().toUpperCase(),
      GENERO: document.getElementById('selGeneroEst').value,
      CI: document.getElementById('txtCiEst').value.trim(),
      FECHA_NAC: document.getElementById('txtNacEst').value,
      ESTADO: existente?.ESTADO || 'EFECTIVO'
    };

    const idx = db.estudiantes.findIndex(st => st.ID_EST === registro.ID_EST);
    if (idx >= 0) db.estudiantes[idx] = registro;
    else db.estudiantes.push(registro);

    guardarDBLocal(db);
    e.target.reset();
    document.getElementById('hdnIdEst').value = '';
    renderizarTablaEstudiantes(db, idCurso);
    if (onCambioGlobal) onCambioGlobal();
    await enviarConRespaldoOffline('guardarEstudiante', { payload: registro });
  });

  // Importar Estudiantes desde PDF SIE
  document.getElementById('filePdfSie').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    const idCol = document.getElementById('adminSelectColegio').value;
    if (!file || !idCol) {
      e.target.value = '';
      return alert('Seleccione primero la Unidad Educativa en "Configurando actualmente".');
    }

    const mesesMap = {
      ene: '01', feb: '02', mar: '03', abr: '04', may: '05', jun: '06',
      jul: '07', ago: '08', sep: '09', set: '09', oct: '10', nov: '11', dic: '12'
    };

    try {
      const buffer = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
      const itemsTodos = [];

      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        content.items.forEach(it => {
          const str = it.str.trim();
          if (str) {
            itemsTodos.push({
              pagina: p,
              x: it.transform[4],
              y: it.transform[5],
              str
            });
          }
        });
      }

      const textoEncabezado = itemsTodos.filter(it => it.pagina === 1).map(it => it.str).join(' ');
      const matchGrado = textoEncabezado.match(/Grado:\s*([A-Za-zÁÉÍÓÚÑ]+)/i);
      const matchParalelo = textoEncabezado.match(/Paralelo:\s*([A-Z0-9]+)/i);

      const gradoRaw = matchGrado ? matchGrado[1].toUpperCase() : '';
      const gradoCorto = MAPA_GRADOS_SIE[gradoRaw] || gradoRaw || 'CURSO';
      const paralelo = matchParalelo ? matchParalelo[1].toUpperCase() : 'A';
      const nombreCursoAuto = `${gradoCorto} ${paralelo}`.trim();

      const areaPredeterminada = (document.getElementById('txtAreaCurso').value || 'MATEMÁTICA').trim().toUpperCase();
      const diasPredeterminados = Array.from(document.querySelectorAll('input[name="chkDiaCurso"]:checked'))
        .map(chk => chk.value);
      const diasClaseStr = diasPredeterminados.length ? diasPredeterminados.join(',') : 'LUN,MIE,VIE';

      const db = obtenerDBLocal();

      let cursoDestino = db.cursos.find(
        c => c.ID_COLEGIO === idCol && c.CURSO.toUpperCase() === nombreCursoAuto
      );
      let cursoCreadoAhora = false;

      if (!cursoDestino) {
        cursoDestino = {
          ID_CURSO: generarId('CUR'),
          ID_COLEGIO: idCol,
          CURSO: nombreCursoAuto,
          AREA: areaPredeterminada,
          DIAS_CLASE: diasClaseStr
        };
        db.cursos.push(cursoDestino);
        cursoCreadoAhora = true;
      }

      const idCursoDestino = cursoDestino.ID_CURSO;

      const anclasRude = itemsTodos
        .filter(it => /^\d{11,20}[A-Z]?$/i.test(it.str))
        .sort((a, b) => (a.pagina - b.pagina) || (b.y - a.y));

      const rudesExistentes = new Set(
        db.estudiantes
          .filter(st => st.ID_CURSO === idCursoDestino && st.RUDE)
          .map(st => String(st.RUDE).toUpperCase())
      );

      const nuevos = [];
      let omitidosNoEfectivos = 0;
      let omitidosDuplicados = 0;

      anclasRude.forEach((ancla, idx) => {
        const siguiente = anclasRude[idx + 1];
        const yLimiteInf = (siguiente && siguiente.pagina === ancla.pagina)
          ? (ancla.y + siguiente.y) / 2
          : ancla.y - 28;
        const yLimiteSup = ancla.y + 12;

        const celdasFila = itemsTodos
          .filter(it => it.pagina === ancla.pagina && it.y <= yLimiteSup && it.y >= yLimiteInf)
          .sort((a, b) => a.x - b.x);

        const textoFila = celdasFila.map(it => it.str).join(' ');

        const esEfectivo = /\bEFECTIVO\b/i.test(textoFila) && !/\b(RETIRADO|ABANDONO|TRASLADO|NO INCORPORADO)\b/i.test(textoFila);
        if (!esEfectivo) {
          omitidosNoEfectivos++;
          return;
        }

        const rude = ancla.str.toUpperCase();
        if (rudesExistentes.has(rude)) {
          omitidosDuplicados++;
          return;
        }

        const itemCi = celdasFila.find(
          it => it.x > ancla.x + 20 && it.x < ancla.x + 135 && /^\d{5,10}(-[A-Z0-9]{1,2})?$/i.test(it.str)
        );
        const ci = itemCi ? itemCi.str : '';

        const itemGen = celdasFila.find(it => it.x > ancla.x + 120 && (it.str === 'M' || it.str === 'F'));
        const genero = itemGen ? itemGen.str : '';

        const xInicioNombre = itemCi ? itemCi.x + 15 : ancla.x + 70;
        const xFinNombre = itemGen ? itemGen.x - 5 : xInicioNombre + 155;

        const partesNombre = celdasFila
          .filter(it => it.x >= xInicioNombre && it.x <= xFinNombre && !/^\d+$/.test(it.str))
          .sort((a, b) => (b.y - a.y) || (a.x - b.x))
          .map(it => it.str);

        const nombreCompleto = partesNombre.join(' ').replace(/\s+/g, ' ').trim();

        let fechaNac = '';
        const matchFecha = textoFila.match(/(\d{1,2})\s+de\s+([a-z]{3})\.?\s+de\s+(\d{4})/i);
        if (matchFecha) {
          const dia = matchFecha[1].padStart(2, '0');
          const mes = mesesMap[matchFecha[2].toLowerCase()] || '01';
          const anio = matchFecha[3];
          fechaNac = `${anio}-${mes}-${dia}`;
        }

        if (nombreCompleto && nombreCompleto.length >= 4) {
          rudesExistentes.add(rude);
          nuevos.push({
            ID_EST: generarId('EST'),
            ID_CURSO: idCursoDestino,
            RUDE: rude,
            APELLIDOS_NOMBRES: nombreCompleto.toUpperCase(),
            GENERO: genero,
            CI: ci,
            FECHA_NAC: fechaNac,
            ESTADO: 'EFECTIVO'
          });
        }
      });

      if (nuevos.length) {
        db.estudiantes.push(...nuevos);
      }
      guardarDBLocal(db);
      renderizarTodoAdmin();
      document.getElementById('selectCursoEstudiantes').value = idCursoDestino;
      renderizarTablaEstudiantes(db, idCursoDestino);
      if (onCambioGlobal) onCambioGlobal();
      e.target.value = '';

      if (cursoCreadoAhora) {
        await enviarConRespaldoOffline('guardarCurso', { payload: cursoDestino });
      }
      if (nuevos.length) {
        await enviarConRespaldoOffline('guardarEstudiantesLote', { estudiantes: nuevos });
      }

      alert(
        `✅ Curso detectado: ${nombreCursoAuto} (${cursoCreadoAhora ? 'Curso creado automáticamente' : 'Curso existente'})\n` +
        `• Estudiantes EFECTIVOS importados: ${nuevos.length}\n` +
        `• Omitidos (Retirados/No incorp.): ${omitidosNoEfectivos}\n` +
        `• Omitidos (Ya existían en el curso): ${omitidosDuplicados}`
      );
    } catch (err) {
      console.error(err);
      e.target.value = '';
      alert('Error al leer el archivo PDF: ' + err.message);
    }
  });

  // Delegación de botones Editar / Estado / Eliminar
  document.getElementById('vistaAdmin').addEventListener('click', async (e) => {
    const db = obtenerDBLocal();

    const btnSubs = e.target.closest('[data-subareas-curso]');
    if(btnSubs) {
      const id=btnSubs.dataset.subareasCurso;
      const cur=db.cursos.find(c=>c.ID_CURSO===id);
      if(!cur||!colegioUsaSubareas(db.colegios.find(c=>c.ID_COLEGIO===cur.ID_COLEGIO))) return;
      abrirEditorSubareas({titulo:cur.CURSO+' — '+cur.AREA,registro:cur,guardar:(json,original)=>{
        const actual=obtenerDBLocal();
        const curso=actual.cursos.find(c=>c.ID_CURSO===id);
        if(!curso||!colegioUsaSubareas(actual.colegios.find(c=>c.ID_COLEGIO===curso.ID_COLEGIO))) return 'El curso ya no admite subáreas.';
        if((curso.SUBAREAS_JSON||'')!==original) return 'La estructura cambió. Cierre y vuelva a abrir.';
        curso.SUBAREAS_JSON=json;
        guardarDBLocal(actual);
        renderizarTodoAdmin();
        if(onCambioGlobal) onCambioGlobal();
        enviarConRespaldoOffline('guardarCurso',{payload:{...curso}});
        return '';
      }});
      return;
    }

    if (e.target.dataset.editCol) {
      const col = db.colegios.find(x => x.ID_COLEGIO === e.target.dataset.editCol);
      if (col) {
        document.getElementById('hdnIdColegio').value = col.ID_COLEGIO;
        document.getElementById('txtNombreColegio').value = col.NOMBRE;
        document.getElementById('txtGestionColegio').value = col.GESTION;
        document.getElementById('selTipoPeriodo').value = col.TIPO_PERIODO;
        document.getElementById('selManejaSubareas').value = colegioUsaSubareas(col) ? 'SI' : 'NO';
      }
    }
    if (e.target.dataset.delCol) {
      const id = e.target.dataset.delCol;
      const reg = db.colegios.find(x => x.ID_COLEGIO === id);
      if (!confirm(describirCascada(db, 'colegio', [id], reg ? reg.NOMBRE : ''))) return;
      aplicarCascadaLocal(db, 'colegio', [id]);
      guardarDBLocal(db);
      renderizarTodoAdmin();
      if (onCambioGlobal) onCambioGlobal();
      await enviarConRespaldoOffline('eliminarColegio', { id });
    }

    if (e.target.dataset.editPer) {
      const per = db.periodos.find(x => x.ID_PERIODO === e.target.dataset.editPer);
      if (per) {
        document.getElementById('hdnIdPeriodo').value = per.ID_PERIODO;
        document.getElementById('txtNombrePeriodo').value = per.NOMBRE;
        document.getElementById('txtInicioPeriodo').value = per.FECHA_INICIO;
        document.getElementById('txtFinPeriodo').value = per.FECHA_FIN;
      }
    }
    if (e.target.dataset.delPer) {
      const id = e.target.dataset.delPer;
      const reg = db.periodos.find(x => x.ID_PERIODO === id);
      if (!confirm(describirCascada(db, 'periodo', [id], reg ? reg.NOMBRE : ''))) return;
      aplicarCascadaLocal(db, 'periodo', [id]);
      guardarDBLocal(db);
      renderizarTodoAdmin();
      if (onCambioGlobal) onCambioGlobal();
      await enviarConRespaldoOffline('eliminarPeriodo', { id });
    }

    if (e.target.dataset.editDim) {
      const dim = db.dimensiones.find(x => x.ID_DIM === e.target.dataset.editDim);
      if (dim) {
        document.getElementById('hdnIdDim').value = dim.ID_DIM;
        document.getElementById('txtNombreDim').value = dim.NOMBRE;
        document.getElementById('txtPuntajeDim').value = dim.PUNTAJE_MAX;
        document.getElementById('selModoDim').value = normalizarModoEvaluacion(dim.MODO_EVALUACION) || '';
        document.getElementById('txtOrdenDim').value = dim.ORDEN;
        document.getElementById('chkExtraDim').checked = dim.ES_EXTRACURRICULAR === 'SI';
      }
    }
    if (e.target.dataset.delDim) {
      const id = e.target.dataset.delDim;
      const reg = db.dimensiones.find(x => x.ID_DIM === id);
      if (!confirm(describirCascada(db, 'dimension', [id], reg ? reg.NOMBRE : ''))) return;
      aplicarCascadaLocal(db, 'dimension', [id]);
      guardarDBLocal(db);
      renderizarTodoAdmin();
      if (onCambioGlobal) onCambioGlobal();
      await enviarConRespaldoOffline('eliminarDimension', { id });
    }

    if (e.target.dataset.editCur) {
      const cur = db.cursos.find(x => x.ID_CURSO === e.target.dataset.editCur);
      if (cur) {
        document.getElementById('hdnIdCurso').value = cur.ID_CURSO;
        document.getElementById('txtNombreCurso').value = cur.CURSO;
        document.getElementById('txtAreaCurso').value = cur.AREA;
        const dias = String(cur.DIAS_CLASE || '').split(',');
        document.querySelectorAll('input[name="chkDiaCurso"]').forEach(chk => {
          chk.checked = dias.includes(chk.value);
        });
      }
    }
    if (e.target.dataset.delCur) {
      const id = e.target.dataset.delCur;
      const reg = db.cursos.find(x => x.ID_CURSO === id);
      if (!confirm(describirCascada(db, 'curso', [id], reg ? reg.CURSO : ''))) return;
      aplicarCascadaLocal(db, 'curso', [id]);
      guardarDBLocal(db);
      renderizarTodoAdmin();
      if (onCambioGlobal) onCambioGlobal();
      await enviarConRespaldoOffline('eliminarCurso', { id });
    }

    if (e.target.dataset.toggleEstadoEst) {
      const est = db.estudiantes.find(x => x.ID_EST === e.target.dataset.toggleEstadoEst);
      if (!est) return;
      const esRetiradoActual = String(est.ESTADO || 'EFECTIVO').toUpperCase() === 'RETIRADO';
      const nuevoEstado = esRetiradoActual ? 'EFECTIVO' : 'RETIRADO';
      const mensajeConf = nuevoEstado === 'RETIRADO'
        ? `¿Marcar a ${est.APELLIDOS_NOMBRES} como RETIRADO?\n\nDejará de aparecer en la Sábana, Asistencia, Boletín Anual y Portal de Familias, pero conservará sus notas históricas por si vuelve a activarlo.`
        : `¿Reactivar a ${est.APELLIDOS_NOMBRES} como EFECTIVO?`;

      if (!confirm(mensajeConf)) return;

      est.ESTADO = nuevoEstado;
      guardarDBLocal(db);
      renderizarTablaEstudiantes(db, document.getElementById('selectCursoEstudiantes').value);
      if (onCambioGlobal) onCambioGlobal();
      await enviarConRespaldoOffline('guardarEstudiante', { payload: est });
      return;
    }

    if (e.target.dataset.editEst) {
      const est = db.estudiantes.find(x => x.ID_EST === e.target.dataset.editEst);
      if (est) {
        document.getElementById('hdnIdEst').value = est.ID_EST;
        document.getElementById('txtRudeEst').value = est.RUDE || '';
        document.getElementById('txtNombreEst').value = est.APELLIDOS_NOMBRES;
        document.getElementById('selGeneroEst').value = est.GENERO || 'M';
        document.getElementById('txtCiEst').value = est.CI || '';
        document.getElementById('txtNacEst').value = est.FECHA_NAC || '';
      }
    }
    if (e.target.dataset.delEst) {
      const id = e.target.dataset.delEst;
      const regE = db.estudiantes.find(x => x.ID_EST === id);
      if (!confirm(describirCascada(db, 'estudiante', [id], regE ? regE.APELLIDOS_NOMBRES : ''))) return;
      aplicarCascadaLocal(db, 'estudiante', [id]);
      guardarDBLocal(db);
      renderizarTablaEstudiantes(db, document.getElementById('selectCursoEstudiantes').value);
      if (onCambioGlobal) onCambioGlobal();
      await enviarConRespaldoOffline('eliminarEstudiante', { id });
    }
  });
}


function configurarRestauracion() {
  const btnAbrir = document.getElementById('btnRestaurarRespaldo');
  const inputArchivo = document.getElementById('fileRespaldoJson');
  const panel = document.getElementById('panelRestaurar');
  if (!btnAbrir || !inputArchivo || !panel) return;

  const lblArchivo = document.getElementById('lblRestaurarArchivo');
  const tbody = document.getElementById('tbodyRestaurar');
  const txtConfirmar = document.getElementById('txtConfirmarRestaurar');
  const btnConfirmar = document.getElementById('btnConfirmarRestaurar');
  const btnCancelar = document.getElementById('btnCancelarRestaurar');
  const lblResultado = document.getElementById('lblResultadoRestaurar');
  let analisis = null;

  const cerrarPanel = () => {
    panel.classList.add('hidden');
    txtConfirmar.value = '';
    btnConfirmar.disabled = true;
    lblResultado.classList.add('hidden');
    inputArchivo.value = '';
    analisis = null;
  };

  btnAbrir.addEventListener('click', () => inputArchivo.click());

  inputArchivo.addEventListener('change', async () => {
    const archivo = inputArchivo.files && inputArchivo.files[0];
    if (!archivo) return;
    const resultado = analizarRespaldo(await archivo.text(), obtenerDBLocal());
    if (!resultado.ok) {
      inputArchivo.value = '';
      return alert(resultado.error);
    }
    analisis = resultado;
    const pendientes = obtenerColaOffline().length;
    lblArchivo.textContent = `Archivo: ${archivo.name}` +
      (resultado.generado ? ` • generado el ${new Date(resultado.generado).toLocaleString()}` : '') +
      (pendientes ? ` • ${pendientes} cambio(s) pendiente(s): sincronice antes de restaurar` : '');
    tbody.innerHTML = resultado.resumen.map(r => `
      <tr class="border-t border-amber-200 ${r.actual !== r.enRespaldo ? 'font-bold text-amber-900' : 'text-slate-600'}">
        <td class="py-0.5">${esc(r.etiqueta)}</td>
        <td class="py-0.5 text-right">${esc(r.actual)}</td>
        <td class="py-0.5 text-right">${esc(r.enRespaldo)}</td>
      </tr>`).join('');
    txtConfirmar.value = '';
    btnConfirmar.disabled = true;
    lblResultado.classList.add('hidden');
    panel.classList.remove('hidden');
  });

  txtConfirmar.addEventListener('input', () => {
    btnConfirmar.disabled = txtConfirmar.value.trim().toUpperCase() !== 'RESTAURAR';
  });

  btnCancelar.addEventListener('click', cerrarPanel);

  btnConfirmar.addEventListener('click', async () => {
    if (!analisis) return;
    if (!navigator.onLine) return alert('Necesita conexión a internet para restaurar.');
    await esperarEnvios();
    if (obtenerColaOffline().length || obtenerConflictos().length) return alert('Sincronice todos los cambios y resuelva los conflictos antes de restaurar.');

    const mostrar = (texto, ok) => {
      lblResultado.textContent = texto;
      lblResultado.className = `text-[11px] font-bold ${ok ? 'text-emerald-700' : 'text-rose-700'}`;
    };
    btnConfirmar.disabled = true;
    btnConfirmar.textContent = 'Restaurando…';
    try {
      const resp = await llamarServidor('restaurarRespaldo', { db: analisis.db });
      if (!resp.ok) {
        mostrar(resp.error || 'No se pudo confirmar la restauración. Revise el estado antes de reintentar.', false);
        return;
      }
      // No descartar operaciones que hayan llegado durante la restauración: se archivan si pertenecen a otra revisión.
      const sync = await sincronizarTodoDesdeNube();
      renderizarTodoAdmin();
      if (onCambioGlobal) onCambioGlobal();
      const descartados = Object.values(resp.descartados || {}).reduce((a, n) => a + n, 0);
      const unificados = Object.values(resp.unificados || {}).reduce((a, n) => a + n, 0);
      mostrar(
        `✅ Restaurado.${descartados ? ` Se omitieron ${descartados} registro(s) huérfano(s).` : ''}` +
        `${unificados ? ` Se unificaron ${unificados} registro(s) duplicado(s).` : ''}` +
        `${resp.copiaPrevia ? ` Copia previa en Drive: ${resp.copiaPrevia.nombre}.` : ''}` +
        `${sync.ok ? '' : ' (Falta sincronizar: pulse 🔄)'}`,
        true
      );
    } catch {
      mostrar('Error de conexión. No se pudo confirmar la restauración; vuelva a sincronizar para ver el estado real.', false);
    } finally {
      btnConfirmar.textContent = 'Restaurar ahora';
      btnConfirmar.disabled = txtConfirmar.value.trim().toUpperCase() !== 'RESTAURAR';
    }
  });
}


async function mostrarEstadoAlmacenamiento() {
  const lbl = document.getElementById('lblEstadoAlmacenamiento');
  if (!lbl) return;
  const e = await obtenerEstadoAlmacenamiento();
  const donde = e.modo === 'seguro' ? 'IndexedDB cifrada (AES-GCM)' : e.modo === 'idb' ? 'IndexedDB heredada' : 'almacenamiento no habilitado';
  const uso = e.usadoMB !== null ? ` • usado ${e.usadoMB} MB de ${e.cuotaMB} MB` : '';
  const protegido = e.persistente === true ? ' • protegido contra borrado automático' : '';
  lbl.textContent = `Almacenamiento en este dispositivo: ${donde}${uso}${protegido} • Versión de la app: ${VERSION_APP}`;
}


function configurarLogo() {
  const img = document.getElementById('imgLogoColegio');
  const sin = document.getElementById('lblSinLogo');
  const btnSubir = document.getElementById('btnSubirLogo');
  const btnQuitar = document.getElementById('btnQuitarLogo');
  const archivo = document.getElementById('fileLogoColegio');
  if (!img || !btnSubir || !archivo) return;

  const pintar = () => {
    const logo = obtenerLogo();
    if (logo && logo.dataUrl) {
      img.src = logo.dataUrl;
      img.classList.remove('hidden');
      sin.classList.add('hidden');
      btnQuitar.classList.remove('hidden');
    } else {
      img.removeAttribute('src');
      img.classList.add('hidden');
      sin.classList.remove('hidden');
      btnQuitar.classList.add('hidden');
    }
  };

  btnSubir.addEventListener('click', () => archivo.click());
  archivo.addEventListener('change', async () => {
    const f = archivo.files && archivo.files[0];
    if (!f) return;
    try {
      await subirLogo(f);
      pintar();
    } catch (err) {
      alert(err.message || 'No se pudo cargar el logo.');
    } finally {
      archivo.value = '';
    }
  });
  btnQuitar.addEventListener('click', () => {
    quitarLogo();
    pintar();
  });
  pintar();
}


async function configurarPortalFamilias() {
  const chkActivo = document.getElementById('chkPortalActivo');
  const chkConducta = document.getElementById('chkPortalConducta');
  const btn = document.getElementById('btnGuardarPortal');
  const lbl = document.getElementById('lblPortalEstado');
  if (!chkActivo || !chkConducta || !btn) return;

  const mostrar = (texto, ok) => {
    lbl.textContent = texto;
    lbl.className = `text-xs font-bold ${ok ? 'text-emerald-700' : 'text-rose-700'}`;
  };
  const sincronizarDependencia = () => { chkConducta.disabled = !chkActivo.checked; };
  chkActivo.addEventListener('change', sincronizarDependencia);

  const cargar = async () => {
    if (!navigator.onLine || !haySesionNube()) return mostrar('Sin sesión de nube: no se pudo leer la configuración actual.', false);
    try {
      const resp = await llamarServidor('obtenerConfigPortal');
      if (resp.ok) {
        chkActivo.checked = resp.config.portalActivo;
        chkConducta.checked = resp.config.mostrarConducta;
        sincronizarDependencia();
        lbl.textContent = '';
      }
    } catch { mostrar('No se pudo leer la configuración actual.', false); }
  };

  btn.addEventListener('click', async () => {
    if (!navigator.onLine) return mostrar('Necesita internet para guardar este cambio.', false);
    btn.disabled = true;
    try {
      const resp = await llamarServidor('guardarConfigPortal', {
        portalActivo: chkActivo.checked,
        mostrarConducta: chkConducta.checked
      });
      mostrar(resp.ok ? '✅ Guardado' : (resp.error || 'No se pudo guardar.'), Boolean(resp.ok));
    } catch {
      mostrar('Error de conexión.', false);
    } finally {
      btn.disabled = false;
    }
  });

  cargar();
}

function renderizarSelectorAccesos(db) {
  const sel = document.getElementById('selectAccesoFamilia');
  if (!sel) return;
  const actual = sel.value;
  sel.replaceChildren(new Option('-- Seleccione estudiante --', ''));
  for (const e of db.estudiantes.filter(e=>String(e.ESTADO).toUpperCase()!=='RETIRADO').sort((a,b)=>String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)))) {
    const curso = db.cursos.find(c=>c.ID_CURSO===e.ID_CURSO);
    sel.add(new Option(e.APELLIDOS_NOMBRES + (curso ? ' — '+curso.CURSO+' / '+curso.AREA : ''), e.ID_EST));
  }
  if ([...sel.options].some(o=>o.value===actual)) sel.value=actual;
  else document.getElementById('estadoAccesoFamilia').textContent='';
}
function configurarAccesosFamilia() {
  const sel = document.getElementById('selectAccesoFamilia');
  const estado = document.getElementById('estadoAccesoFamilia');
  const generar = document.getElementById('btnGenerarAccesoFamilia');
  const revocar = document.getElementById('btnRevocarAccesoFamilia');
  if (!sel || !estado || !generar || !revocar) return;
  sel.addEventListener('change', ()=>{ estado.textContent=''; });
  async function gestionar(rev) {
    estado.textContent = '';
    if (!sel.value) return estado.textContent='Seleccione un estudiante.';
    if (!navigator.onLine) return estado.textContent='Necesita conexión a internet.';
    if (!confirm(rev ? '¿Revocar el acceso de esta familia?' : '¿Generar un código nuevo? Cualquier código anterior quedará invalidado.')) return;
    const idEst=sel.value; generar.disabled=revocar.disabled=sel.disabled=true;
    try {
      const r=await llamarServidor(rev?'revocarCodigoFamilia':'generarCodigoFamilia',{idEst});
      if (!r.ok) estado.textContent=r.error||'No se pudo guardar.';
      else if (rev) estado.textContent='Acceso revocado.';
      else {
        estado.textContent='Código individual: '+r.codigo+' ';
        const copiar=document.createElement('button');
        copiar.type='button'; copiar.className='text-indigo-700 font-bold underline';
        copiar.textContent='Copiar';
        copiar.addEventListener('click', async()=>{try { await navigator.clipboard.writeText(r.codigo); copiar.textContent='Copiado'; } catch { copiar.textContent='Seleccione el código para copiarlo.'; }});
        estado.append(copiar);
      }
    } catch { estado.textContent='No se confirmó la operación. Si generó un código y perdió la respuesta, genérelo nuevamente.'; }
    finally { generar.disabled=revocar.disabled=sel.disabled=false; }
  }
  generar.addEventListener('click',()=>gestionar(false));
  revocar.addEventListener('click',()=>gestionar(true));
  const consulta=document.getElementById('btnConsultarInformePrivado');
  consulta?.addEventListener('click',async()=>{
    const input=document.getElementById('txtRevocarInforme'); const lbl=document.getElementById('estadoRevocarInforme');
    lbl.textContent='';
    if (!input.value.trim() || !haySesionNube() || !navigator.onLine) return lbl.textContent='Ingrese el código y confirme su sesión en línea.';
    consulta.disabled=true;
    try {
      const r=await llamarServidor('consultarInformeDocente',{cod:input.value});
      if (!r.ok) return lbl.textContent=r.error||'No se pudo consultar.';
      const d=r.datos;
      lbl.style.whiteSpace='pre-line';
      lbl.textContent=[r.revocado?'REVOCADO':'VIGENTE', 'Emitido: '+r.emitido, 'Estudiante: '+String(d.e||''), 'Curso: '+String(d.r||''), 'Promedio: '+String(d.p??''), ...(Array.isArray(d.s)?d.s.map(p=>String(p[0])+': '+String(p[1])+' pts. • Asistencia '+String(p[3]||'')):[]), r.historico?'Informe histórico: no se comprobó contra la nube con las reglas nuevas.':'Resumen registrado por el servidor.'].filter(Boolean).join('\n');
    } catch { lbl.textContent='No se pudo consultar.'; }
    finally{consulta.disabled=false;}
  });
  const boton=document.getElementById('btnRevocarInforme');
  boton?.addEventListener('click',async()=>{
    const input=document.getElementById('txtRevocarInforme'); const lbl=document.getElementById('estadoRevocarInforme');
    if (!input.value.trim()) return lbl.textContent='Ingrese el código del informe.';
    if (!navigator.onLine) return lbl.textContent='Necesita conexión a internet.';
    if (!confirm('¿Revocar este informe? El QR dejará de indicar un registro vigente.')) return;
    boton.disabled=true;
    try { const r=await llamarServidor('revocarInforme',{cod:input.value}); lbl.textContent=r.ok?'Informe revocado.':r.error||'No se pudo revocar.'; if(r.ok) input.value=''; }
    catch { lbl.textContent='No se confirmó la operación.'; }
    finally { boton.disabled=false; }
  });
}
function configurarRescates() {
  const boton=document.getElementById('btnRescatesLocales');
  const rescates=obtenerRescatesLocales();
  if (!boton || !Object.keys(rescates).length) return;
  boton.classList.remove('hidden');
  boton.addEventListener('click',()=>{
    if (!confirm('Estas copias contienen datos personales y se descargarán sin cifrar. Guárdelas en un lugar seguro. ¿Continuar?')) return;
    const a=document.createElement('a'); const url=URL.createObjectURL(new Blob([JSON.stringify(rescates,null,2)],{type:'application/json'}));
    a.href=url; a.download='rescates-locales-cuaderno.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
}

function mostrarRechazos() {
  const lista=obtenerErroresCola(), nuevos=lista.filter(r=>!r.revisado);
  const cont=document.getElementById('panelOperacionesRechazadas');
  if(!cont) return;
  cont.classList.toggle('hidden',!lista.length);
  document.getElementById('lblOperacionesRechazadas').textContent=
    nuevos.length ? nuevos.length+' operación(es) por revisar. Historial: '+lista.length+'.'
      : lista.length+' operación(es) rechazadas, ya marcadas como revisadas.';
  const ultima=nuevos[nuevos.length-1] || lista[lista.length-1];
  document.getElementById('lblMotivoRechazo').textContent=ultima?'Último motivo: '+(ultima.error||'No especificado'):'';
  document.getElementById('btnRechazosRevisados').disabled=!nuevos.length;
}
function configurarRechazos() {
  mostrarRechazos();
  window.addEventListener('operaciones-rechazadas',mostrarRechazos);
  document.getElementById('btnRechazosRevisados')?.addEventListener('click',()=>{
    guardarErroresCola(obtenerErroresCola().map(r=>r.revisado?r:{...r,revisado:new Date().toISOString()}));
    window.dispatchEvent(new CustomEvent('operaciones-rechazadas',{detail:{cantidad:0}}));
  });
  document.getElementById('btnExportarRechazos')?.addEventListener('click',()=>{
    const blob=new Blob([JSON.stringify({fecha:new Date().toISOString(),operaciones:obtenerErroresCola()},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url; a.download='Operaciones_rechazadas_para_revision.json'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
}
