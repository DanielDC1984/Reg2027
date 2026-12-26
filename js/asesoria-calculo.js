// Cálculo del centralizador de Asesoría, sin pantalla (se prueba con pruebas automáticas).
// Se usa desde js/asesor.js.

export function esMenor51(val) {
  if (val === '' || val === null || val === undefined || val === '—') return false;
  const n = Number(String(val).replace(',', '.'));
  return !isNaN(n) && n < 51;
}

export function tieneNumero(val) {
  if (val === '' || val === null || val === undefined) return false;
  return !isNaN(Number(String(val).replace(',', '.')));
}

export function redondearDosDecimales(num) {
  return Math.round(Number(num) * 100) / 100;
}

export function formatearDosDecimales(num) {
  return redondearDosDecimales(num).toFixed(2).replace('.', ',');
}

export function obtenerAreasOrdenadas(db, idCurso) {
  return (db.asesorAreas || [])
    .filter(a => a.ID_CURSO === idCurso)
    .sort((a, b) => Number(a.ORDEN || 0) - Number(b.ORDEN || 0));
}

export function obtenerDivisorTrimestresCurso(db, idCur, areasCurso) {
  const idsArea = new Set(areasCurso.map(a => String(a.ID_AREA_ASESOR)));
  const idsEst = new Set(
    db.estudiantes
      .filter(e => e.ID_CURSO === idCur && String(e.ESTADO || 'EFECTIVO').toUpperCase() !== 'RETIRADO')
      .map(e => String(e.ID_EST))
  );

  let hayT3 = false;
  let hayT2 = false;
  let hayT1 = false;

  (db.asesorNotas || []).forEach(n => {
    if (!idsArea.has(String(n.ID_AREA_ASESOR)) || !idsEst.has(String(n.ID_EST))) return;
    if (tieneNumero(n.T3)) hayT3 = true;
    if (tieneNumero(n.T2)) hayT2 = true;
    if (tieneNumero(n.T1)) hayT1 = true;
  });

  if (hayT3) return 3;
  if (hayT2) return 2;
  if (hayT1) return 1;
  return 1;
}

export function calcularPA(n1, n2, n3, divisor) {
  const hayAlguna = tieneNumero(n1) || tieneNumero(n2) || tieneNumero(n3);
  if (!hayAlguna) return '';
  const v1 = tieneNumero(n1) ? Number(n1) : 0;
  const v2 = tieneNumero(n2) ? Number(n2) : 0;
  const v3 = tieneNumero(n3) ? Number(n3) : 0;

  const suma = divisor >= 3 ? (v1 + v2 + v3) : (divisor === 2 ? (v1 + v2) : v1);
  return Math.round(suma / divisor);
}

export function calcularDatosCentralizador(db, idCol, idCur) {
  const areasTodas = obtenerAreasOrdenadas(db, idCur);
  const divisorTrimestres = obtenerDivisorTrimestresCurso(db, idCur, areasTodas);

  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && String(e.ESTADO || 'EFECTIVO').toUpperCase() !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));

  const mapaNotas = new Map();
  (db.asesorNotas || []).forEach(n => {
    mapaNotas.set(`${n.ID_EST}__${n.ID_AREA_ASESOR}`, {
      t1: tieneNumero(n.T1) ? Number(n.T1) : '',
      t2: tieneNumero(n.T2) ? Number(n.T2) : '',
      t3: tieneNumero(n.T3) ? Number(n.T3) : ''
    });
  });

  const filas = estudiantes.map(est => {
    const porArea = {};
    const notasPorPeriodo = { t1: [], t2: [], t3: [], pa: [] };

    areasTodas.forEach(area => {
      const reg = mapaNotas.get(`${est.ID_EST}__${area.ID_AREA_ASESOR}`) || { t1: '', t2: '', t3: '' };
      const pa = calcularPA(reg.t1, reg.t2, reg.t3, divisorTrimestres);
      porArea[area.ID_AREA_ASESOR] = { ...reg, pa };

      ['t1', 't2', 't3'].forEach(k => {
        if (tieneNumero(reg[k])) notasPorPeriodo[k].push(Number(reg[k]));
      });
      if (tieneNumero(pa)) notasPorPeriodo.pa.push(Number(pa));
    });

    const resumenPeriodosEst = {};
    ['t1', 't2', 't3'].forEach(k => {
      const arr = notasPorPeriodo[k];
      if (!arr.length) {
        resumenPeriodosEst[k] = { prom: '', rep: '' };
      } else {
        const promRedondeado = Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
        const cantRep = arr.filter(v => v < 51).length;
        resumenPeriodosEst[k] = {
          prom: promRedondeado,
          rep: cantRep > 0 ? cantRep : ''
        };
      }
    });

    const p1 = tieneNumero(resumenPeriodosEst.t1.prom) ? Number(resumenPeriodosEst.t1.prom) : 0;
    const p2 = tieneNumero(resumenPeriodosEst.t2.prom) ? Number(resumenPeriodosEst.t2.prom) : 0;
    const p3 = tieneNumero(resumenPeriodosEst.t3.prom) ? Number(resumenPeriodosEst.t3.prom) : 0;
    const hayPromTrimestral = tieneNumero(resumenPeriodosEst.t1.prom)
      || tieneNumero(resumenPeriodosEst.t2.prom)
      || tieneNumero(resumenPeriodosEst.t3.prom);

    const sumaPromTrim = divisorTrimestres >= 3
      ? (p1 + p2 + p3)
      : (divisorTrimestres === 2 ? (p1 + p2) : p1);

    if (!hayPromTrimestral) {
      resumenPeriodosEst.pa = { prom: '', rep: '' };
    } else {
      const promAnualEst = Math.round(sumaPromTrim / divisorTrimestres);
      const cantRepAnual = notasPorPeriodo.pa.filter(v => v < 51).length;
      resumenPeriodosEst.pa = {
        prom: promAnualEst,
        rep: cantRepAnual > 0 ? cantRepAnual : ''
      };
    }

    // Cálculo exclusivo para Mejores Promedios usando únicamente PROM T1, PROM T2 y PROM T3
    const promedioHonorNum = hayPromTrimestral
      ? redondearDosDecimales(sumaPromTrim / divisorTrimestres)
      : '';

    return {
      estudiante: est,
      porArea,
      resumenPeriodosEst,
      promedioHonorNum
    };
  });

  const promediosPorArea = {};
  areasTodas.forEach(area => {
    const calcCol = (campo) => {
      const nums = filas
        .map(f => f.porArea[area.ID_AREA_ASESOR]?.[campo])
        .filter(tieneNumero)
        .map(Number);
      return nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : '—';
    };
    promediosPorArea[area.ID_AREA_ASESOR] = {
      t1: calcCol('t1'),
      t2: calcCol('t2'),
      t3: calcCol('t3'),
      pa: calcCol('pa')
    };
  });

  const promediosResumenCurso = {};
  ['t1', 't2', 't3', 'pa'].forEach(k => {
    const nums = filas
      .map(f => f.resumenPeriodosEst[k]?.prom)
      .filter(tieneNumero)
      .map(Number);
    promediosResumenCurso[k] = nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : '—';
  });

  const promsEstudiantes = filas
    .map(f => f.resumenPeriodosEst.pa?.prom)
    .filter(tieneNumero)
    .map(Number);
  const promedioGeneralCurso = promsEstudiantes.length
    ? Math.round(promsEstudiantes.reduce((a, b) => a + b, 0) / promsEstudiantes.length)
    : '—';

  const mejoresPromedios = [...filas]
    .filter(f => tieneNumero(f.promedioHonorNum) && Number(f.promedioHonorNum) > 0)
    .sort((a, b) => Number(b.promedioHonorNum) - Number(a.promedioHonorNum))
    .slice(0, 10);

  return {
    areasTodas,
    divisorTrimestres,
    filas,
    promediosPorArea,
    promediosResumenCurso,
    promedioGeneralCurso,
    mejoresPromedios
  };
}

// ---------------------------------------------------------------------------
// Entrada de notas (0 a 100)
// ---------------------------------------------------------------------------

/**
 * Mientras se escribe: se dejan solo dígitos, coma, punto y un "-" (para poder avisar si alguien escribe un negativo).
 * No corrige nada por su cuenta: la validación y el redondeo los hace normalizarNotaCien al terminar de escribir.
 */
export function limpiarEntradaNota(raw) {
  return String(raw ?? '').replace(/[^\d.,-]/g, '').slice(0, 6);
}

/**
 * Valida una nota ya escrita o pegada. Acepta enteros y decimales con coma o punto (se redondea: 75,5 → 76).
 * Devuelve { valido, valor }: valor '' = celda vacía. Un texto que no es nota (abc, -5, 150) NO es válido:
 * nunca se convierte en otra nota en silencio.
 */
export function normalizarNotaCien(raw) {
  const texto = String(raw ?? '').trim().replace(/\s+/g, '').replace(',', '.');
  if (texto === '') return { valido: true, valor: '' };
  if (!/^\d{1,3}(\.\d+)?$/.test(texto)) return { valido: false, valor: '' };
  const n = Math.round(Number(texto));
  if (!(n >= 0 && n <= 100)) return { valido: false, valor: '' };
  return { valido: true, valor: n };
}

// ---------------------------------------------------------------------------
// Importar desde la sábana del docente (botón ⚡), sin pisar lo escrito a mano
// ---------------------------------------------------------------------------

/**
 * Compara las notas de la sábana con las del área y propone qué hacer, celda por celda:
 *  - llenar: la celda del área está vacía y la sábana tiene nota → se puede llenar sin riesgo.
 *  - distintas: la celda ya tiene otra nota → solo se reemplaza si el docente lo confirma.
 *  - Solo cuentan los periodos que ya tienen notas en la sábana (un periodo vacío no trae ceros falsos);
 *    un 0 real de un periodo con notas sí se importa.
 * resumenAnual: resultado de calcularResumenAnualCurso (con .periodos, .resumen y .conDatos).
 */
export function proponerImportacionSabana(db, idArea, resumenAnual) {
  const periodos = [...resumenAnual.periodos].sort((a, b) =>
    String(a.FECHA_INICIO || '').localeCompare(String(b.FECHA_INICIO || '')));
  const usados = periodos.slice(0, 3);
  const llaves = ['T1', 'T2', 'T3'];
  const actuales = new Map((db.asesorNotas || [])
    .filter(n => String(n.ID_AREA_ASESOR) === String(idArea))
    .map(n => [String(n.ID_EST), n]));

  const llenar = [];
  const distintas = [];
  let iguales = 0;

  resumenAnual.resumen.forEach(r => {
    const idEst = String(r.estudiante.ID_EST);
    const reg = actuales.get(idEst) || {};
    usados.forEach((per, i) => {
      if (!resumenAnual.conDatos || !resumenAnual.conDatos[per.ID_PERIODO]) return;
      const nuevo = r.notasPeriodos[per.ID_PERIODO];
      const actual = reg[llaves[i]];
      if (!tieneNumero(actual)) {
        llenar.push({ idEst, trimestre: llaves[i], valor: nuevo });
      } else if (Number(actual) !== Number(nuevo)) {
        distintas.push({ idEst, trimestre: llaves[i], actual: Number(actual), valor: nuevo });
      } else {
        iguales++;
      }
    });
  });

  return { llenar, distintas, iguales, periodosIgnorados: Math.max(0, periodos.length - 3) };
}
