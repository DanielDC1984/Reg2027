import { redondearEntero } from './config.js';

export function calcularRendimientoPeriodo(db, idColegio, idCurso, idPeriodo) {
  const dimensionesCol = db.dimensiones
    .filter(d => d.ID_COLEGIO === idColegio)
    .sort((a, b) => Number(a.ORDEN) - Number(b.ORDEN));

  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCurso && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  const actividadesPeriodo = db.actividades.filter(
    a => a.ID_CURSO === idCurso && a.ID_PERIODO === idPeriodo
  );

  // Mapa rápido de notas: "ID_EST__ID_ACT" -> valor numérico
  const mapaNotas = new Map();
  db.calificaciones.forEach(c => {
    if (c.NOTA !== '' && c.NOTA !== null && c.NOTA !== undefined && !isNaN(Number(c.NOTA))) {
      mapaNotas.set(`${c.ID_EST}__${c.ID_ACT}`, Number(c.NOTA));
    }
  });

  // Determinar qué actividades están activas (al menos 1 estudiante con nota)
  const actividadesActivas = new Set();
  actividadesPeriodo.forEach(act => {
    const tieneAlMenosUna = estudiantes.some(est => mapaNotas.has(`${est.ID_EST}__${act.ID_ACT}`));
    if (tieneAlMenosUna) actividadesActivas.add(act.ID_ACT);
  });

  const resultadosEstudiantes = estudiantes.map(est => {
    const detalleDimensiones = {};
    let sumaRegular = 0;
    let sumaExtracurricular = 0;

    dimensionesCol.forEach(dim => {
      const actsDim = actividadesPeriodo.filter(a => a.ID_DIM === dim.ID_DIM);
      const actsEvaluadas = actsDim.filter(a => actividadesActivas.has(a.ID_ACT));

      let notaDim = 0;
      if (actsEvaluadas.length > 0) {
        const sumaNotas = actsEvaluadas.reduce((acc, act) => {
          const val = mapaNotas.get(`${est.ID_EST}__${act.ID_ACT}`);
          return acc + (val !== undefined ? val : 0);
        }, 0);

        const promedioBruto = sumaNotas / actsEvaluadas.length;

        if (dim.MODO_EVALUACION === 'PONDERADO_100') {
          notaDim = redondearEntero((promedioBruto * Number(dim.PUNTAJE_MAX)) / 100);
        } else {
          notaDim = redondearEntero(promedioBruto);
        }
      }

      detalleDimensiones[dim.ID_DIM] = notaDim;
      if (dim.ES_EXTRACURRICULAR === 'SI') {
        sumaExtracurricular += notaDim;
      } else {
        sumaRegular += notaDim;
      }
    });

    // Actividades extracurriculares directas del curso (ID_DIM === 'EXTRA_CURSO')
    const actsExtraCurso = actividadesPeriodo.filter(
      a => a.ID_DIM === 'EXTRA_CURSO' && actividadesActivas.has(a.ID_ACT)
    );
    actsExtraCurso.forEach(act => {
      const val = mapaNotas.get(`${est.ID_EST}__${act.ID_ACT}`);
      if (val !== undefined) sumaExtracurricular += redondearEntero(val);
    });

    const notaFinalPeriodo = Math.min(100, redondearEntero(sumaRegular + sumaExtracurricular));

    return {
      estudiante: est,
      detalleDimensiones,
      sumaExtracurricular,
      notaFinalPeriodo
    };
  });

  return {
    dimensiones: dimensionesCol,
    actividadesPeriodo,
    actividadesActivas,
    mapaNotas,
    resultadosEstudiantes
  };
}

export function calcularResumenAnualCurso(db, idColegio, idCurso) {
  const periodos = db.periodos.filter(p => p.ID_COLEGIO === idColegio);
  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCurso && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  const porPeriodo = {};
  periodos.forEach(p => {
    const calc = calcularRendimientoPeriodo(db, idColegio, idCurso, p.ID_PERIODO);
    const mapa = new Map();
    calc.resultadosEstudiantes.forEach(r => mapa.set(r.estudiante.ID_EST, r.notaFinalPeriodo));
    porPeriodo[p.ID_PERIODO] = mapa;
  });

  const resumen = estudiantes.map(est => {
    const notasPeriodos = {};
    let suma = 0;
    let conteo = 0;

    periodos.forEach(p => {
      const nota = porPeriodo[p.ID_PERIODO]?.get(est.ID_EST) ?? 0;
      notasPeriodos[p.ID_PERIODO] = nota;
      if (nota > 0) {
        suma += nota;
        conteo++;
      }
    });

    const promedioAnual = periodos.length > 0
      ? redondearEntero(suma / periodos.length)
      : 0;

    return {
      estudiante: est,
      notasPeriodos,
      promedioAnual
    };
  });

  return { periodos, resumen };
}
