import { redondearEntero, esModoPonderado } from './config.js';

export function crearMapaNotas(calificaciones) {
  const mapaNotas=new Map();
  (calificaciones||[]).forEach(c=>{
    if(c.NOTA!==''&&c.NOTA!==null&&c.NOTA!==undefined&&!isNaN(Number(c.NOTA))) mapaNotas.set(`${c.ID_EST}__${c.ID_ACT}`,Number(c.NOTA));
  });
  return mapaNotas;
}

export function calcularRendimientoPeriodo(db, idColegio, idCurso, idPeriodo, mapaExistente) {
  const dimensionesCol = db.dimensiones
    .filter(d => d.ID_COLEGIO === idColegio)
    .sort((a, b) => Number(a.ORDEN) - Number(b.ORDEN));

  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCurso && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  const actividadesPeriodo = db.actividades.filter(
    a => a.ID_CURSO === idCurso && a.ID_PERIODO === idPeriodo
  );

  const mapaNotas = mapaExistente || crearMapaNotas(db.calificaciones);

  // Determinar qué actividades están activas (al menos 1 estudiante con nota)
  const actividadesActivas = new Set();
  actividadesPeriodo.forEach(act => {
    const tieneAlMenosUna = estudiantes.some(est => mapaNotas.has(`${est.ID_EST}__${act.ID_ACT}`));
    if (tieneAlMenosUna) actividadesActivas.add(act.ID_ACT);
  });

  // Las actividades evaluadas son iguales para todos los estudiantes. Se indexan una vez.
  const evaluadasPorDim=new Map();
  for(const act of actividadesPeriodo) if(actividadesActivas.has(act.ID_ACT)) {
    if(!evaluadasPorDim.has(act.ID_DIM)) evaluadasPorDim.set(act.ID_DIM,[]);
    evaluadasPorDim.get(act.ID_DIM).push(act);
  }
  const actsExtraCurso=evaluadasPorDim.get('EXTRA_CURSO')||[];
  const resultadosEstudiantes = estudiantes.map(est => {
    const detalleDimensiones = {};
    let sumaRegular = 0;
    let sumaExtracurricular = 0;

    dimensionesCol.forEach(dim => {
      const actsEvaluadas = evaluadasPorDim.get(dim.ID_DIM)||[];

      let notaDim = 0;
      if (actsEvaluadas.length > 0) {
        const sumaNotas = actsEvaluadas.reduce((acc, act) => {
          const val = mapaNotas.get(`${est.ID_EST}__${act.ID_ACT}`);
          return acc + (val !== undefined ? val : 0);
        }, 0);

        const promedioBruto = sumaNotas / actsEvaluadas.length;

        if (esModoPonderado(dim.MODO_EVALUACION)) {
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
    periodoConDatos: actividadesActivas.size > 0,
    actividadesActivas,
    mapaNotas,
    resultadosEstudiantes
  };
}

// Promedio anual: solo cuentan los periodos que ya tienen actividades con notas
// (así el promedio no se "diluye" con trimestres futuros). Debe coincidir con codigo.gs.
export function promedioAnualDesdePeriodos(lista) {
  const evaluados = lista.filter(p => p.conDatos);
  if (evaluados.length === 0) return 0;
  const suma = evaluados.reduce((acc, p) => acc + Number(p.nota || 0), 0);
  return redondearEntero(suma / evaluados.length);
}

export function calcularResumenAnualCurso(db, idColegio, idCurso) {
  const periodos = db.periodos.filter(p => p.ID_COLEGIO === idColegio);
  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCurso && e.ESTADO !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  const porPeriodo = {};
  const conDatosPeriodo = {};
  const mapaNotas=crearMapaNotas(db.calificaciones);
  periodos.forEach(p => {
    const calc = calcularRendimientoPeriodo(db, idColegio, idCurso, p.ID_PERIODO, mapaNotas);
    const mapa = new Map();
    calc.resultadosEstudiantes.forEach(r => mapa.set(r.estudiante.ID_EST, r.notaFinalPeriodo));
    porPeriodo[p.ID_PERIODO] = mapa;
    conDatosPeriodo[p.ID_PERIODO] = calc.periodoConDatos;
  });

  const resumen = estudiantes.map(est => {
    const notasPeriodos = {};
    const lista = [];

    periodos.forEach(p => {
      const nota = porPeriodo[p.ID_PERIODO]?.get(est.ID_EST) ?? 0;
      notasPeriodos[p.ID_PERIODO] = nota;
      lista.push({ nota, conDatos: conDatosPeriodo[p.ID_PERIODO] });
    });

    const promedioAnual = promedioAnualDesdePeriodos(lista);

    return {
      estudiante: est,
      notasPeriodos,
      promedioAnual
    };
  });

  return { periodos, resumen, conDatos: conDatosPeriodo };
}

// ---------------------------------------------------------------------------
// Asistencia por periodo — MISMA regla que el módulo de Asistencia del docente:
//  • "Clases" = fechas distintas con alguna llamada de lista en el curso dentro del periodo.
//  • Un estudiante sin marca en una de esas fechas cuenta como no asistido (queda "sin registro").
//  • % = (Presente + Retraso + Licencia) / clases. Sin clases registradas: 100 %.
// Debe coincidir con calcularAsistenciaPeriodoServidor en backend/codigo.gs.
// ---------------------------------------------------------------------------
export function prepararIndiceAsistencia(asistencia, idCurso, periodo) {
  const desde = periodo && periodo.FECHA_INICIO ? periodo.FECHA_INICIO : '0000-01-01';
  const hasta = periodo && periodo.FECHA_FIN ? periodo.FECHA_FIN : '9999-12-31';
  const dias=new Set(), porEstudiante=new Map();
  for(const a of asistencia||[]) {
    if(a.ID_CURSO!==idCurso||!a.ESTADO||!(a.FECHA>=desde&&a.FECHA<=hasta)) continue;
    dias.add(a.FECHA);
    if(!porEstudiante.has(a.ID_EST)) porEstudiante.set(a.ID_EST,new Map());
    const propios=porEstudiante.get(a.ID_EST);
    // La primera fila de un duplicado histórico sigue prevaleciendo.
    if(!propios.has(a.FECHA)) propios.set(a.FECHA,a.ESTADO);
  }
  return {fechasClase:[...dias].sort(),porEstudiante};
}

export function calcularAsistenciaPeriodo(asistencia,idCurso,idEst,periodo) {
  return calcularAsistenciaIndexada(prepararIndiceAsistencia(asistencia,idCurso,periodo),idEst);
}
export function calcularAsistenciaIndexada(indice,idEst) {
  const {fechasClase,porEstudiante}=indice;
  const propios=porEstudiante.get(idEst)||new Map();

  let p = 0, f = 0, r = 0, l = 0;
  const fechas = [];
  fechasClase.forEach(fecha => {
    const estado = propios.get(fecha) || '';
    if (estado === 'P') p++;
    else if (estado === 'F') f++;
    else if (estado === 'R') r++;
    else if (estado === 'L') l++;
    if (estado) fechas.push({ fecha, estado });
  });

  const totalDias = fechasClase.length;
  return {
    totalDias,
    p, f, r, l,
    sinRegistro: totalDias - (p + f + r + l),
    pct: totalDias > 0 ? Math.round(((p + r + l) / totalDias) * 100) : 100,
    fechas
  };
}
