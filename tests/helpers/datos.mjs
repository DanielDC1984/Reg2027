// Datos sintéticos con resultados calculados A MANO (ver comentarios).
export const tablasBase = () => ({
  Colegios: [{ ID_COLEGIO: 'c1', NOMBRE: 'U.E. PRUEBA', GESTION: '2027', TIPO_PERIODO: 'TRIMESTRE' }],
  Periodos: [
    { ID_PERIODO: 'p1', ID_COLEGIO: 'c1', NOMBRE: '1ER TRIMESTRE', FECHA_INICIO: '2027-02-01', FECHA_FIN: '2027-04-30' },
    { ID_PERIODO: 'p2', ID_COLEGIO: 'c1', NOMBRE: '2DO TRIMESTRE', FECHA_INICIO: '2027-05-01', FECHA_FIN: '2027-08-31' },
    { ID_PERIODO: 'p3', ID_COLEGIO: 'c1', NOMBRE: '3ER TRIMESTRE', FECHA_INICIO: '2027-09-01', FECHA_FIN: '2027-12-15' }
  ],
  Dimensiones: [
    { ID_DIM: 'dSer', ID_COLEGIO: 'c1', NOMBRE: 'SER', PUNTAJE_MAX: 10, MODO_EVALUACION: 'DIRECTO_PESO', ES_EXTRACURRICULAR: 'NO', ORDEN: 1 },
    { ID_DIM: 'dSaber', ID_COLEGIO: 'c1', NOMBRE: 'SABER', PUNTAJE_MAX: 45, MODO_EVALUACION: 'PONDERADO_100', ES_EXTRACURRICULAR: 'NO', ORDEN: 2 },
    { ID_DIM: 'dHacer', ID_COLEGIO: 'c1', NOMBRE: 'HACER', PUNTAJE_MAX: 45, MODO_EVALUACION: 'DIRECTO_PESO', ES_EXTRACURRICULAR: 'NO', ORDEN: 3 }
  ],
  Cursos: [{ ID_CURSO: 'k1', ID_COLEGIO: 'c1', CURSO: '1RO A', AREA: 'MATEMÁTICA', DIAS_CLASE: 'L,M' }],
  Estudiantes: [
    { ID_EST: 'e1', ID_CURSO: 'k1', RUDE: '1', APELLIDOS_NOMBRES: 'PEREZ ANA', GENERO: 'F', CI: '1111', FECHA_NAC: '2012-05-10', ESTADO: 'EFECTIVO' },
    { ID_EST: 'e2', ID_CURSO: 'k1', RUDE: '2', APELLIDOS_NOMBRES: 'QUISPE LUIS', GENERO: 'M', CI: '2222', FECHA_NAC: '2012-06-11', ESTADO: 'EFECTIVO' },
    { ID_EST: 'e3', ID_CURSO: 'k1', RUDE: '3', APELLIDOS_NOMBRES: 'RETIRADO RAUL', GENERO: 'M', CI: '3333', FECHA_NAC: '2012-07-12', ESTADO: 'RETIRADO' },
    { ID_EST: 'e4', ID_CURSO: 'k1', RUDE: '4', APELLIDOS_NOMBRES: 'SIN NOTAS SOFIA', GENERO: 'F', CI: '4444', FECHA_NAC: '2012-08-13', ESTADO: 'EFECTIVO' },
    { ID_EST: 'e5', ID_CURSO: 'k1', RUDE: '5', APELLIDOS_NOMBRES: 'TOPE TOMAS', GENERO: 'M', CI: '5555', FECHA_NAC: '2012-09-14', ESTADO: 'EFECTIVO' }
  ],
  Actividades: [
    { ID_ACT: 'a1', ID_CURSO: 'k1', ID_PERIODO: 'p1', ID_DIM: 'dSer', TITULO: 'Puntualidad', FECHA: '2027-03-01' },
    { ID_ACT: 'a2', ID_CURSO: 'k1', ID_PERIODO: 'p1', ID_DIM: 'dSaber', TITULO: 'Examen 1', FECHA: '2027-03-05' },
    { ID_ACT: 'a3', ID_CURSO: 'k1', ID_PERIODO: 'p1', ID_DIM: 'dSaber', TITULO: 'Examen 2', FECHA: '2027-03-20' },
    { ID_ACT: 'a4', ID_CURSO: 'k1', ID_PERIODO: 'p1', ID_DIM: 'dHacer', TITULO: 'Práctica', FECHA: '2027-03-25' },
    { ID_ACT: 'a5', ID_CURSO: 'k1', ID_PERIODO: 'p1', ID_DIM: 'dHacer', TITULO: 'Sin notas de nadie', FECHA: '2027-04-10' },
    { ID_ACT: 'aX', ID_CURSO: 'k1', ID_PERIODO: 'p1', ID_DIM: 'EXTRA_CURSO', TITULO: 'Punto extra', FECHA: '2027-04-12' },
    { ID_ACT: 'b1', ID_CURSO: 'k1', ID_PERIODO: 'p2', ID_DIM: 'dSer', TITULO: 'Conducta 2T', FECHA: '2027-06-01' }
  ],
  Calificaciones: [
    { ID_EST: 'e1', ID_ACT: 'a1', NOTA: 9 }, { ID_EST: 'e1', ID_ACT: 'a2', NOTA: 80 }, { ID_EST: 'e1', ID_ACT: 'a3', NOTA: 60 },
    { ID_EST: 'e1', ID_ACT: 'a4', NOTA: 40 }, { ID_EST: 'e1', ID_ACT: 'aX', NOTA: 3 }, { ID_EST: 'e1', ID_ACT: 'b1', NOTA: 10 },
    { ID_EST: 'e2', ID_ACT: 'a1', NOTA: 7 }, { ID_EST: 'e2', ID_ACT: 'a2', NOTA: 100 }, { ID_EST: 'e2', ID_ACT: 'a4', NOTA: 30 },
    { ID_EST: 'e2', ID_ACT: 'b1', NOTA: 5 },
    { ID_EST: 'e3', ID_ACT: 'a1', NOTA: 10 },
    { ID_EST: 'e5', ID_ACT: 'a1', NOTA: 10 }, { ID_EST: 'e5', ID_ACT: 'a2', NOTA: 100 }, { ID_EST: 'e5', ID_ACT: 'a3', NOTA: 100 },
    { ID_EST: 'e5', ID_ACT: 'a4', NOTA: 45 }, { ID_EST: 'e5', ID_ACT: 'aX', NOTA: 10 }
  ],
  Asistencia: [], Comportamiento: [], AuxGrupos: [], AuxNotas: [], AsesorAreas: [], AsesorNotas: []
});

// Resultados esperados (hechos a mano):
//  e1 p1: SER 9 | SABER prom(80,60)=70 → 70·45/100=31,5 → 32 | HACER 40 (a5 no cuenta: nadie tiene nota) | extra +3  = 84
//  e2 p1: SER 7 | SABER prom(100, sin nota=0)=50 → 22,5 → 23 | HACER 30 | extra 0 = 60
//  e4 p1: sin ninguna nota → 0 (las actividades activas cuentan como 0)
//  e5 p1: 10 + 45 + 45 + extra 10 = 110 → tope 100
//  p2 (solo b1 en SER): e1 = 10, e2 = 5, e4 = 0, e5 = 0
//  p3 sin actividades: NO cuenta para el promedio anual (no "diluye")
//  Promedio anual: e1 (84+10)/2=47 | e2 (60+5)/2=32,5→33 | e4 0 | e5 (100+0)/2=50
export const ESPERADO = {
  p1: { e1: 84, e2: 60, e4: 0, e5: 100 },
  p2: { e1: 10, e2: 5, e4: 0, e5: 0 },
  anual: { e1: 47, e2: 33, e4: 0, e5: 50 }
};

export const dbDesdeTablas = (T) => ({
  colegios: T.Colegios, periodos: T.Periodos, dimensiones: T.Dimensiones, cursos: T.Cursos,
  estudiantes: T.Estudiantes, actividades: T.Actividades, calificaciones: T.Calificaciones,
  asistencia: T.Asistencia, comportamiento: T.Comportamiento, auxGrupos: T.AuxGrupos, auxNotas: T.AuxNotas,
  asesorAreas: T.AsesorAreas, asesorNotas: T.AsesorNotas
});
