import { DIAS_SEMANA, generarId } from './config.js';
import { obtenerDBLocal, guardarDBLocal } from './storage.js';
import { enviarConRespaldoOffline } from './api.js';

let onCambioGlobal = null;

export function inicializarModuloAdmin(callbackActualizar) {
  onCambioGlobal = callbackActualizar;
  renderizarChecksDias();
  asignarEventosAdmin();
  renderizarTodoAdmin();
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
  const db = obtenerDBLocal();
  const selCol = document.getElementById('adminSelectColegio');
  const colActual = selCol.value;

  selCol.innerHTML = db.colegios.length
    ? db.colegios.map(c => `<option value="${c.ID_COLEGIO}">${c.NOMBRE} (${c.GESTION}) - ${c.TIPO_PERIODO}</option>`).join('')
    : '<option value="">-- Cree primero una Unidad Educativa --</option>';

  if (colActual && db.colegios.some(c => c.ID_COLEGIO === colActual)) {
    selCol.value = colActual;
  }

  const idColegioActivo = selCol.value;
  renderizarListaColegios(db);
  renderizarPeriodos(db, idColegioActivo);
  renderizarDimensiones(db, idColegioActivo);
  renderizarCursosYEstudiantes(db, idColegioActivo);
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
        <strong class="text-slate-900">${c.NOMBRE}</strong>
        <span class="ml-2 px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded-md font-bold">${c.GESTION}</span>
        <span class="ml-1 text-slate-500">• Régimen ${c.TIPO_PERIODO}</span>
      </div>
      <div class="flex gap-1">
        <button data-edit-col="${c.ID_COLEGIO}" class="text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded font-bold">Editar</button>
        <button data-del-col="${c.ID_COLEGIO}" class="text-rose-600 hover:bg-rose-50 px-2 py-1 rounded font-bold">Eliminar</button>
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
        <strong class="text-slate-800">${p.NOMBRE}</strong>
        <span class="text-slate-500 ml-2">${p.FECHA_INICIO} al ${p.FECHA_FIN}</span>
      </div>
      <div class="flex gap-1">
        <button data-edit-per="${p.ID_PERIODO}" class="text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded font-bold">Editar</button>
        <button data-del-per="${p.ID_PERIODO}" class="text-rose-600 hover:bg-rose-50 px-2 py-1 rounded font-bold">✕</button>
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
    const modoTexto = d.MODO_EVALUACION === 'PONDERADO_100' ? 'Sobre 100 (%)' : 'Directo';
    return `
      <div class="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="bg-slate-200 text-slate-700 font-bold px-1.5 py-0.5 rounded">#${d.ORDEN}</span>
          <strong class="text-slate-900">${d.NOMBRE}</strong>
          <span class="font-black text-indigo-700">${d.PUNTAJE_MAX} pts</span>
          <span class="text-[10px] bg-slate-200/80 text-slate-700 px-1.5 py-0.5 rounded font-semibold">${modoTexto}</span>
          ${d.ES_EXTRACURRICULAR === 'SI'
            ? '<span class="bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full text-[10px] font-bold">Extracurricular (+Suma)</span>'
            : ''}
        </div>
        <div class="flex gap-1">
          <button data-edit-dim="${d.ID_DIM}" class="text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded font-bold">Editar</button>
          <button data-del-dim="${d.ID_DIM}" class="text-rose-600 hover:bg-rose-50 px-2 py-1 rounded font-bold">✕</button>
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
          <strong class="text-slate-900">${c.CURSO}</strong> — <span class="text-indigo-700 font-semibold">${c.AREA}</span>
          <span class="ml-2 text-[11px] bg-slate-200 px-2 py-0.5 rounded font-mono">${c.DIAS_CLASE}</span>
        </div>
        <div class="flex gap-1">
          <button data-edit-cur="${c.ID_CURSO}" class="text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded font-bold">Editar</button>
          <button data-del-cur="${c.ID_CURSO}" class="text-rose-600 hover:bg-rose-50 px-2 py-1 rounded font-bold">✕</button>
        </div>
      </div>
    `).join('')
    : '<p class="text-xs text-slate-400 italic">No hay cursos registrados en este colegio.</p>';

  selCursoEst.innerHTML = listaCursos.length
    ? listaCursos.map(c => `<option value="${c.ID_CURSO}">${c.CURSO} (${c.AREA})</option>`).join('')
    : '<option value="">-- Cree un curso primero --</option>';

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

  document.getElementById('lblTotalEstudiantesCurso').textContent = `${ests.length} estudiantes`;

  tbody.innerHTML = ests.length
    ? ests.map((e, idx) => `
      <tr class="hover:bg-slate-50">
        <td class="py-1.5 px-2 text-slate-400 font-mono">${idx + 1}</td>
        <td class="py-1.5 px-2 font-semibold text-slate-800">${e.APELLIDOS_NOMBRES}</td>
        <td class="py-1.5 px-2 font-mono text-slate-600">${e.CI || '-'}</td>
        <td class="py-1.5 px-2 font-mono text-slate-600">${e.FECHA_NAC || '-'}</td>
        <td class="py-1.5 px-2 text-right space-x-1">
          <button data-edit-est="${e.ID_EST}" class="text-indigo-600 hover:underline font-bold">Editar</button>
          <button data-del-est="${e.ID_EST}" class="text-rose-600 hover:underline font-bold">Quitar</button>
        </td>
      </tr>
    `).join('')
    : '<tr><td colspan="5" class="py-4 text-center text-slate-400 italic">Sin estudiantes en este curso.</td></tr>';
}

function asignarEventosAdmin() {
  document.getElementById('adminSelectColegio').addEventListener('change', renderizarTodoAdmin);
  document.getElementById('selectCursoEstudiantes').addEventListener('change', () => {
    renderizarTablaEstudiantes(obtenerDBLocal(), document.getElementById('selectCursoEstudiantes').value);
  });

  // Guardar / Editar Colegio
  document.getElementById('formColegio').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idEdit = document.getElementById('hdnIdColegio').value;
    const registro = {
      ID_COLEGIO: idEdit || generarId('COL'),
      NOMBRE: document.getElementById('txtNombreColegio').value.trim().toUpperCase(),
      GESTION: document.getElementById('txtGestionColegio').value.trim(),
      TIPO_PERIODO: document.getElementById('selTipoPeriodo').value
    };
    const db = obtenerDBLocal();
    const idx = db.colegios.findIndex(c => c.ID_COLEGIO === registro.ID_COLEGIO);
    if (idx >= 0) db.colegios[idx] = registro;
    else db.colegios.push(registro);

    guardarDBLocal(db);
    e.target.reset();
    document.getElementById('hdnIdColegio').value = '';
    document.getElementById('txtGestionColegio').value = new Date().getFullYear();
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

  // Guardar / Editar Dimensión (con Modo Individual)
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
    if (idx >= 0) db.cursos[idx] = registro;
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

    const idEdit = document.getElementById('hdnIdEst').value;
    const registro = {
      ID_EST: idEdit || generarId('EST'),
      ID_CURSO: idCurso,
      APELLIDOS_NOMBRES: document.getElementById('txtNombreEst').value.trim().toUpperCase(),
      CI: document.getElementById('txtCiEst').value.trim(),
      FECHA_NAC: document.getElementById('txtNacEst').value,
      ESTADO: 'EFECTIVO'
    };

    const db = obtenerDBLocal();
    const idx = db.estudiantes.findIndex(st => st.ID_EST === registro.ID_EST);
    if (idx >= 0) db.estudiantes[idx] = registro;
    else db.estudiantes.push(registro);

    guardarDBLocal(db);
    e.target.reset();
    document.getElementById('hdnIdEst').value = '';
    renderizarTablaEstudiantes(db, idCurso);
    await enviarConRespaldoOffline('guardarEstudiante', { payload: registro });
  });

  // Importar Estudiantes desde PDF SIE
  document.getElementById('filePdfSie').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    const idCurso = document.getElementById('selectCursoEstudiantes').value;
    if (!file || !idCurso) {
      e.target.value = '';
      return alert('Seleccione un curso antes de subir el PDF del SIE.');
    }

    const buffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
    let textoCompleto = '';
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      textoCompleto += content.items.map(it => it.str).join(' ') + '\n';
    }

    const nuevos = [];
    const regexFila = /\b\d{1,2}\s+([A-ZÁÉÍÓÚÑ]{2,}(?:\s+[A-ZÁÉÍÓÚÑ]{2,}){1,5})/g;
    let match;
    while ((match = regexFila.exec(textoCompleto)) !== null) {
      const nombre = match[1].trim();
      if (!nombre.includes('UNIDAD EDUCATIVA') && !nombre.includes('APELLIDOS')) {
        nuevos.push({
          ID_EST: generarId('EST'),
          ID_CURSO: idCurso,
          APELLIDOS_NOMBRES: nombre,
          CI: '',
          FECHA_NAC: '',
          ESTADO: 'EFECTIVO'
        });
      }
    }

    if (!nuevos.length) {
      e.target.value = '';
      return alert('No se detectaron nombres automáticamente en el PDF. Puedes agregarlos manualmente.');
    }

    const db = obtenerDBLocal();
    db.estudiantes.push(...nuevos);
    guardarDBLocal(db);
    renderizarTablaEstudiantes(db, idCurso);
    e.target.value = '';
    alert(`Se importaron ${nuevos.length} estudiantes al curso.`);
    await enviarConRespaldoOffline('guardarEstudiantesLote', { estudiantes: nuevos });
  });

  // Delegación global de botones Editar / Eliminar en Módulo 5
  document.getElementById('vistaAdmin').addEventListener('click', async (e) => {
    const db = obtenerDBLocal();

    // COLEGIOS
    if (e.target.dataset.editCol) {
      const col = db.colegios.find(x => x.ID_COLEGIO === e.target.dataset.editCol);
      if (col) {
        document.getElementById('hdnIdColegio').value = col.ID_COLEGIO;
        document.getElementById('txtNombreColegio').value = col.NOMBRE;
        document.getElementById('txtGestionColegio').value = col.GESTION;
        document.getElementById('selTipoPeriodo').value = col.TIPO_PERIODO;
      }
    }
    if (e.target.dataset.delCol) {
      const id = e.target.dataset.delCol;
      db.colegios = db.colegios.filter(x => x.ID_COLEGIO !== id);
      guardarDBLocal(db);
      renderizarTodoAdmin();
      if (onCambioGlobal) onCambioGlobal();
      await enviarConRespaldoOffline('eliminarColegio', { id });
    }

    // PERIODOS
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
      db.periodos = db.periodos.filter(x => x.ID_PERIODO !== id);
      guardarDBLocal(db);
      renderizarTodoAdmin();
      if (onCambioGlobal) onCambioGlobal();
      await enviarConRespaldoOffline('eliminarPeriodo', { id });
    }

    // DIMENSIONES
    if (e.target.dataset.editDim) {
      const dim = db.dimensiones.find(x => x.ID_DIM === e.target.dataset.editDim);
      if (dim) {
        document.getElementById('hdnIdDim').value = dim.ID_DIM;
        document.getElementById('txtNombreDim').value = dim.NOMBRE;
        document.getElementById('txtPuntajeDim').value = dim.PUNTAJE_MAX;
        document.getElementById('selModoDim').value = dim.MODO_EVALUACION || 'DIRECTO_PESO';
        document.getElementById('txtOrdenDim').value = dim.ORDEN;
        document.getElementById('chkExtraDim').checked = dim.ES_EXTRACURRICULAR === 'SI';
      }
    }
    if (e.target.dataset.delDim) {
      const id = e.target.dataset.delDim;
      db.dimensiones = db.dimensiones.filter(x => x.ID_DIM !== id);
      guardarDBLocal(db);
      renderizarTodoAdmin();
      if (onCambioGlobal) onCambioGlobal();
      await enviarConRespaldoOffline('eliminarDimension', { id });
    }

    // CURSOS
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
      db.cursos = db.cursos.filter(x => x.ID_CURSO !== id);
      guardarDBLocal(db);
      renderizarTodoAdmin();
      if (onCambioGlobal) onCambioGlobal();
      await enviarConRespaldoOffline('eliminarCurso', { id });
    }

    // ESTUDIANTES
    if (e.target.dataset.editEst) {
      const est = db.estudiantes.find(x => x.ID_EST === e.target.dataset.editEst);
      if (est) {
        document.getElementById('hdnIdEst').value = est.ID_EST;
        document.getElementById('txtNombreEst').value = est.APELLIDOS_NOMBRES;
        document.getElementById('txtCiEst').value = est.CI || '';
        document.getElementById('txtNacEst').value = est.FECHA_NAC || '';
      }
    }
    if (e.target.dataset.delEst) {
      const id = e.target.dataset.delEst;
      db.estudiantes = db.estudiantes.filter(x => x.ID_EST !== id);
      guardarDBLocal(db);
      renderizarTablaEstudiantes(db, document.getElementById('selectCursoEstudiantes').value);
      await enviarConRespaldoOffline('eliminarEstudiante', { id });
    }
  });
}
