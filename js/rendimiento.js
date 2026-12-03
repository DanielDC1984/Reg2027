import { obtenerDBLocal } from './storage.js';
import { calcularRendimientoPeriodo } from './calculos.js';

let fichaActualDocente = null;

export function inicializarModuloRendimiento() {
  asignarEventosRendimiento();
  refrescarFiltrosRendimiento();
}

export function refrescarFiltrosRendimiento() {
  const db = obtenerDBLocal();
  const selCol = document.getElementById('rendSelectColegio');
  const colActual = selCol.value;

  selCol.innerHTML = db.colegios.length
    ? db.colegios.map(c => `<option value="${c.ID_COLEGIO}">${c.NOMBRE} (${c.GESTION})</option>`).join('')
    : '<option value="">-- Sin colegios --</option>';

  if (colActual && db.colegios.some(c => c.ID_COLEGIO === colActual)) {
    selCol.value = colActual;
  }
  actualizarCursosRendimiento();
}

function actualizarCursosRendimiento() {
  const db = obtenerDBLocal();
  const idCol = document.getElementById('rendSelectColegio').value;
  const selCur = document.getElementById('rendSelectCurso');
  const curActual = selCur.value;

  const cursos = db.cursos.filter(c => c.ID_COLEGIO === idCol);
  selCur.innerHTML = cursos.length
    ? cursos.map(c => `<option value="${c.ID_CURSO}">${c.CURSO} — ${c.AREA}</option>`).join('')
    : '<option value="">-- Sin cursos --</option>';

  if (curActual && cursos.some(c => c.ID_CURSO === curActual)) {
    selCur.value = curActual;
  }
  actualizarEstudiantesRendimiento();
}

function actualizarEstudiantesRendimiento() {
  const db = obtenerDBLocal();
  const idCur = document.getElementById('rendSelectCurso').value;
  const selEst = document.getElementById('rendSelectEstudiante');
  const estActual = selEst.value;

  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  selEst.innerHTML = estudiantes.length
    ? estudiantes.map(e => `<option value="${e.ID_EST}">${e.APELLIDOS_NOMBRES}</option>`).join('')
    : '<option value="">-- Sin estudiantes --</option>';

  if (estActual && estudiantes.some(e => e.ID_EST === estActual)) {
    selEst.value = estActual;
  }
  renderizarFichaDocente();
}

function construirDatosFichaLocal(db, idCol, idCur, idEst) {
  const colegio = db.colegios.find(c => c.ID_COLEGIO === idCol);
  const curso = db.cursos.find(c => c.ID_CURSO === idCur);
  const est = db.estudiantes.find(e => e.ID_EST === idEst);
  if (!colegio || !curso || !est) return null;

  const periodos = db.periodos.filter(p => p.ID_COLEGIO === idCol);
  const boletinPeriodos = periodos.map(per => {
    const calc = calcularRendimientoPeriodo(db, idCol, idCur, per.ID_PERIODO);
    const resEst = calc.resultadosEstudiantes.find(r => r.estudiante.ID_EST === idEst);

    const dimensiones = calc.dimensiones.map(d => ({
      nombre: d.NOMBRE,
      puntajeMax: d.PUNTAJE_MAX,
      nota: resEst?.detalleDimensiones[d.ID_DIM] ?? 0,
      extra: d.ES_EXTRACURRICULAR === 'SI'
    }));

    return {
      periodo: per.NOMBRE,
      dimensiones,
      extracurricular: resEst?.sumaExtracurricular ?? 0,
      notaFinal: resEst?.notaFinalPeriodo ?? 0
    };
  });

  const sumaAnual = boletinPeriodos.reduce((acc, b) => acc + b.notaFinal, 0);
  const promedioAnual = boletinPeriodos.length > 0 ? Math.round(sumaAnual / boletinPeriodos.length) : 0;

  const asisEst = db.asistencia.filter(a => a.ID_EST === idEst && a.ID_CURSO === idCur && a.ESTADO);
  let p = 0, f = 0, r = 0, l = 0;
  asisEst.forEach(a => {
    if (a.ESTADO === 'P') p++;
    else if (a.ESTADO === 'F') f++;
    else if (a.ESTADO === 'R') r++;
    else if (a.ESTADO === 'L') l++;
  });
  const totalDias = asisEst.length;
  const pctAsistencia = totalDias > 0 ? Math.round(((p + r + l) / totalDias) * 100) : 100;

  const comportamiento = db.comportamiento
    .filter(c => c.ID_EST === idEst && c.ID_CURSO === idCur)
    .sort((a, b) => String(b.FECHA).localeCompare(String(a.FECHA)));

  return {
    colegio: `${colegio.NOMBRE} (${colegio.GESTION})`,
    curso: `${curso.CURSO} — ${curso.AREA}`,
    estudiante: est.APELLIDOS_NOMBRES,
    ci: est.CI || 'No registrado',
    boletinPeriodos,
    promedioAnual,
    asistencia: { totalDias, p, f, r, l, pctAsistencia },
    comportamiento
  };
}

export function generarHtmlBoletinIndividual(ficha) {
  const filasNotas = ficha.boletinPeriodos.map(b => {
    const detalleDims = b.dimensiones
      .map(d => `${d.nombre}: <strong>${d.nota}</strong>/${d.puntajeMax}`)
      .join(' • ');
    const badgeNota = b.notaFinal >= 51
      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
      : 'bg-rose-100 text-rose-900 border-rose-300';

    return `
      <tr class="border-b border-slate-200">
        <td class="py-2 px-3 font-bold text-slate-800">${b.periodo}</td>
        <td class="py-2 px-3 text-slate-600">${detalleDims || 'Sin dimensiones'} ${b.extracurricular > 0 ? `<span class="text-amber-700 font-bold">(+${b.extracurricular} Extra)</span>` : ''}</td>
        <td class="py-2 px-3 text-right">
          <span class="border px-2.5 py-0.5 rounded-lg font-black text-xs ${badgeNota}">${b.notaFinal}</span>
        </td>
      </tr>
    `;
  }).join('');

  const filasComp = ficha.comportamiento.length
    ? ficha.comportamiento.map(c => `
      <div class="p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
        <div class="flex items-center justify-between">
          <strong class="text-slate-800">${c.TIPO}</strong>
          <span class="font-mono text-[11px] text-slate-500">${c.FECHA}</span>
        </div>
        <p class="text-slate-600 mt-0.5">${c.DETALLE}</p>
      </div>
    `).join('')
    : '<p class="text-xs text-slate-400 italic">Sin observaciones disciplinarias registradas.</p>';

  return `
    <div class="space-y-4 text-xs">
      <!-- Encabezado Estudiante -->
      <div class="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-[11px] font-bold text-indigo-700 uppercase">${ficha.colegio}</p>
          <h3 class="text-base font-black text-slate-900">${ficha.estudiante}</h3>
          <p class="text-slate-600 font-semibold">${ficha.curso} • CI: ${ficha.ci}</p>
        </div>
        <div class="text-right bg-white border border-slate-200 px-4 py-2 rounded-xl">
          <span class="block text-[10px] font-bold uppercase text-slate-500">Promedio Anual</span>
          <span class="text-xl font-black ${ficha.promedioAnual >= 51 ? 'text-emerald-700' : 'text-rose-600'}">${ficha.promedioAnual} pts</span>
        </div>
      </div>

      <!-- Tabla Calificaciones -->
      <div class="border border-slate-200 rounded-2xl overflow-hidden">
        <div class="bg-indigo-950 text-white px-3 py-2 font-extrabold uppercase text-[11px]">Rendimiento Académico por Periodo</div>
        <table class="w-full text-left">
          <thead class="bg-slate-100 text-slate-600">
            <tr>
              <th class="py-2 px-3">Periodo</th>
              <th class="py-2 px-3">Desglose por Dimensiones</th>
              <th class="py-2 px-3 text-right">Nota</th>
            </tr>
          </thead>
          <tbody>${filasNotas || '<tr><td colspan="3" class="p-4 text-center text-slate-400">Sin periodos configurados.</td></tr>'}</tbody>
        </table>
      </div>

      <!-- Asistencia y Comportamiento -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="border border-slate-200 rounded-2xl p-3.5 space-y-2">
          <h4 class="font-extrabold uppercase text-[11px] text-slate-700">Resumen de Asistencia (${ficha.asistencia.totalDias} clases)</h4>
          <div class="grid grid-cols-5 gap-1.5 text-center">
            <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-2">
              <span class="block font-black text-emerald-800 text-sm">${ficha.asistencia.p}</span>
              <span class="text-[10px] text-emerald-700 font-bold">Presente</span>
            </div>
            <div class="bg-rose-50 border border-rose-200 rounded-xl p-2">
              <span class="block font-black text-rose-800 text-sm">${ficha.asistencia.f}</span>
              <span class="text-[10px] text-rose-700 font-bold">Faltas</span>
            </div>
            <div class="bg-amber-50 border border-amber-200 rounded-xl p-2">
              <span class="block font-black text-amber-800 text-sm">${ficha.asistencia.r}</span>
              <span class="text-[10px] text-amber-700 font-bold">Retrasos</span>
            </div>
            <div class="bg-sky-50 border border-sky-200 rounded-xl p-2">
              <span class="block font-black text-sky-800 text-sm">${ficha.asistencia.l}</span>
              <span class="text-[10px] text-sky-700 font-bold">Licencias</span>
            </div>
            <div class="bg-slate-100 border border-slate-300 rounded-xl p-2">
              <span class="block font-black text-slate-900 text-sm">${ficha.asistencia.pctAsistencia}%</span>
              <span class="text-[10px] text-slate-600 font-bold">Asist.</span>
            </div>
          </div>
        </div>

        <div class="border border-slate-200 rounded-2xl p-3.5 space-y-2">
          <h4 class="font-extrabold uppercase text-[11px] text-slate-700">Historial de Comportamiento</h4>
          <div class="space-y-1.5 max-h-48 overflow-y-auto">${filasComp}</div>
        </div>
      </div>
    </div>
  `;
}

export function renderizarFichaDocente() {
  const db = obtenerDBLocal();
  const idCol = document.getElementById('rendSelectColegio').value;
  const idCur = document.getElementById('rendSelectCurso').value;
  const idEst = document.getElementById('rendSelectEstudiante').value;
  const contenedor = document.getElementById('contenedorFichaRendimiento');

  fichaActualDocente = construirDatosFichaLocal(db, idCol, idCur, idEst);
  if (!fichaActualDocente) {
    contenedor.innerHTML = '<p class="p-8 text-center text-xs text-slate-400">Seleccione colegio, curso y estudiante.</p>';
    return;
  }

  contenedor.innerHTML = generarHtmlBoletinIndividual(fichaActualDocente);
}

function exportarFichaEstudiantePDF(ficha) {
  if (!ficha) return alert('Seleccione un estudiante primero.');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(`INFORME PEDAGÓGICO INDIVIDUAL — ${ficha.colegio}`, 14, 15);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Estudiante: ${ficha.estudiante}  |  CI: ${ficha.ci}`, 14, 22);
  doc.text(`Curso / Área: ${ficha.curso}  |  Promedio Anual: ${ficha.promedioAnual} pts`, 14, 28);

  const filasNotas = ficha.boletinPeriodos.map(b => [
    b.periodo,
    b.dimensiones.map(d => `${d.nombre}: ${d.nota}/${d.puntajeMax}`).join(' | ') + (b.extracurricular > 0 ? ` (+${b.extracurricular} Extra)` : ''),
    `${b.notaFinal} pts`
  ]);

  doc.autoTable({
    startY: 33,
    head: [['Periodo', 'Detalle por Dimensiones', 'Nota Final']],
    body: filasNotas,
    theme: 'grid',
    styles: { fontSize: 8.5, textColor: [20, 20, 20], lineColor: [180, 180, 180] },
    headStyles: { fillColor: [30, 27, 75], textColor: [255, 255, 255] }
  });

  let yPos = doc.lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.text(`Asistencia: ${ficha.asistencia.pctAsistencia}% (Presentes: ${ficha.asistencia.p}, Faltas: ${ficha.asistencia.f}, Retrasos: ${ficha.asistencia.r}, Licencias: ${ficha.asistencia.l})`, 14, yPos);

  yPos += 6;
  const filasComp = ficha.comportamiento.length
    ? ficha.comportamiento.map(c => [c.FECHA, c.TIPO, c.DETALLE])
    : [['-', 'Sin registros', 'Sin novedades disciplinarias reportadas']];

  doc.autoTable({
    startY: yPos,
    head: [['Fecha', 'Tipo de Reporte', 'Observación']],
    body: filasComp,
    theme: 'grid',
    styles: { fontSize: 8, textColor: [20, 20, 20], lineColor: [180, 180, 180] },
    headStyles: { fillColor: [71, 85, 105], textColor: [255, 255, 255] }
  });

  doc.save(`Ficha_${ficha.estudiante.replace(/\s+/g, '_')}.pdf`);
}

function asignarEventosRendimiento() {
  document.getElementById('rendSelectColegio').addEventListener('change', actualizarCursosRendimiento);
  document.getElementById('rendSelectCurso').addEventListener('change', actualizarEstudiantesRendimiento);
  document.getElementById('rendSelectEstudiante').addEventListener('change', renderizarFichaDocente);

  document.getElementById('btnExportFichaPdf').addEventListener('click', () => {
    exportarFichaEstudiantePDF(fichaActualDocente);
  });
}
