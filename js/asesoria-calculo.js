// Cálculo del centralizador de Asesoría, sin pantalla (se prueba con pruebas automáticas).
// Se usa desde js/asesor.js.

// Valor que se muestra cuando faltan notas: el promedio no se calcula hasta completarlas.
export const NO_APLICA = 'N/A';
export const esNoAplica = (v) => v === NO_APLICA;

/**
 * Periodos del centralizador según el régimen del colegio (Trimestral 3, Bimestral 4, Semestral 2, Anual 1).
 * Si el régimen no es reconocible se usa la cantidad de periodos creados (hasta 4) o 3.
 * claves: columnas t1..tN; etiquetas: 1T/2T/3T, 1B..4B, 1S/2S...
 */
export function configurarPeriodosAsesor(db, idCol) {
  const col = (db.colegios || []).find(c => c.ID_COLEGIO === idCol);
  const tipo = String(col?.TIPO_PERIODO || '').trim().toLowerCase();
  const porTipo = tipo.startsWith('trim') ? 3 : tipo.startsWith('bim') ? 4 : tipo.startsWith('sem') ? 2 : tipo.startsWith('anual') ? 1 : 0;
  const creados = (db.periodos || []).filter(p => p.ID_COLEGIO === idCol).length;
  const n = porTipo || (creados >= 1 ? Math.min(4, creados) : 3);
  const letra = tipo.startsWith('bim') ? 'B' : tipo.startsWith('sem') ? 'S' : tipo.startsWith('trim') ? 'T'
    : tipo.startsWith('anual') ? 'A' : (n === 4 ? 'B' : n === 2 ? 'S' : 'T');
  const claves = ['t1', 't2', 't3', 't4'].slice(0, n);
  return { n, claves, etiquetas: claves.map((_, i) => `${i + 1}${letra}`), letra };
}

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

export function obtenerDivisorTrimestresCurso(db, idCur, areasCurso, n = 4) {
  const idsArea = new Set(areasCurso.map(a => String(a.ID_AREA_ASESOR)));
  const idsEst = new Set(
    db.estudiantes
      .filter(e => e.ID_CURSO === idCur && String(e.ESTADO || 'EFECTIVO').toUpperCase() !== 'RETIRADO')
      .map(e => String(e.ID_EST))
  );

  let ultimo = 1;
  (db.asesorNotas || []).forEach(nota => {
    if (!idsArea.has(String(nota.ID_AREA_ASESOR)) || !idsEst.has(String(nota.ID_EST))) return;
    for (let k = n; k > ultimo; k--) {
      if (tieneNumero(nota[`T${k}`])) { ultimo = k; break; }
    }
  });
  return ultimo;
}

// (Heredada: el centralizador ya no la usa; ahora el PA solo se calcula con TODAS las notas de los periodos en curso.)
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
  const cfg = configurarPeriodosAsesor(db, idCol);
  const claves = cfg.claves;
  const areasTodas = obtenerAreasOrdenadas(db, idCur);
  const nAreas = areasTodas.length;
  const divisorTrimestres = obtenerDivisorTrimestresCurso(db, idCur, areasTodas, cfg.n);
  const clavesActivas = claves.slice(0, divisorTrimestres);

  const estudiantes = db.estudiantes
    .filter(e => e.ID_CURSO === idCur && String(e.ESTADO || 'EFECTIVO').toUpperCase() !== 'RETIRADO')
    .sort((a, b) => String(a.APELLIDOS_NOMBRES).localeCompare(String(b.APELLIDOS_NOMBRES)));
  const idsEst = new Set(estudiantes.map(e => String(e.ID_EST)));

  const vacioReg = () => Object.fromEntries(claves.map(k => [k, '']));
  const mapaNotas = new Map();
  (db.asesorNotas || []).forEach(n => {
    mapaNotas.set(`${n.ID_EST}__${n.ID_AREA_ASESOR}`,
      Object.fromEntries(claves.map(k => [k, tieneNumero(n[k.toUpperCase()]) ? Number(n[k.toUpperCase()]) : ''])));
  });

  // Qué áreas y qué periodos ya "están en uso" (alguien tiene notas): solo ahí se avisa N/A; lo que no se empezó queda en blanco.
  const areaEnUso = {};
  const periodoEnUso = Object.fromEntries(claves.map(k => [k, false]));
  areasTodas.forEach(area => {
    estudiantes.forEach(est => {
      const reg = mapaNotas.get(`${est.ID_EST}__${area.ID_AREA_ASESOR}`);
      if (!reg) return;
      claves.forEach(k => {
        if (tieneNumero(reg[k])) { areaEnUso[area.ID_AREA_ASESOR] = true; periodoEnUso[k] = true; }
      });
    });
  });

  const filas = estudiantes.map(est => {
    const porArea = {};
    const notasPorPeriodo = Object.fromEntries([...claves, 'pa'].map(k => [k, []]));
    let incompleto = false;
    let tieneAlgunaNota = false;

    areasTodas.forEach(area => {
      const reg = mapaNotas.get(`${est.ID_EST}__${area.ID_AREA_ASESOR}`) || vacioReg();
      if (claves.some(k => tieneNumero(reg[k]))) tieneAlgunaNota = true;

      // PA de cada área: siempre entero; solo se calcula con TODAS las notas de los periodos que ya corren.
      let pa = '';
      if (clavesActivas.every(k => tieneNumero(reg[k]))) {
        pa = Math.round(clavesActivas.reduce((a, k) => a + Number(reg[k]), 0) / divisorTrimestres);
      } else if (areaEnUso[area.ID_AREA_ASESOR]) {
        pa = NO_APLICA;
        incompleto = true;
      }
      porArea[area.ID_AREA_ASESOR] = { ...reg, pa };

      claves.forEach(k => { if (tieneNumero(reg[k])) notasPorPeriodo[k].push(Number(reg[k])); });
      if (tieneNumero(pa)) notasPorPeriodo.pa.push(Number(pa));
    });

    // Promedio general de cada periodo = suma de las notas de todas las áreas ÷ cantidad de áreas.
    const resumenPeriodosEst = {};
    claves.forEach(k => {
      const arr = notasPorPeriodo[k];
      const rep = arr.filter(v => v < 51).length;
      let prom = '';
      if (nAreas > 0 && arr.length === nAreas) {
        prom = Math.round(arr.reduce((a, b) => a + b, 0) / nAreas);
      } else if (nAreas > 0 && periodoEnUso[k]) {
        prom = NO_APLICA;
        incompleto = true;
      }
      resumenPeriodosEst[k] = { prom, rep: rep > 0 ? rep : '' };
    });

    // Promedio general anual = promedio de los promedios generales de los periodos.
    const generales = clavesActivas.map(k => resumenPeriodosEst[k].prom);
    const repAnual = notasPorPeriodo.pa.filter(v => v < 51).length;
    let promedioHonorNum = '';
    if (generales.length && generales.every(tieneNumero)) {
      const suma = generales.reduce((a, b) => a + Number(b), 0);
      resumenPeriodosEst.pa = { prom: Math.round(suma / divisorTrimestres), rep: repAnual > 0 ? repAnual : '' };
      promedioHonorNum = redondearDosDecimales(suma / divisorTrimestres);
    } else {
      const sinCompletar = tieneAlgunaNota || incompleto;
      resumenPeriodosEst.pa = { prom: sinCompletar ? NO_APLICA : '', rep: repAnual > 0 ? repAnual : '' };
      if (sinCompletar) incompleto = true;
    }

    return { estudiante: est, porArea, resumenPeriodosEst, promedioHonorNum, incompleto };
  });

  const promedioDe = (valores) => {
    const nums = valores.filter(tieneNumero).map(Number);
    return nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : '—';
  };

  const promediosPorArea = {};
  areasTodas.forEach(area => {
    promediosPorArea[area.ID_AREA_ASESOR] = Object.fromEntries(
      [...claves, 'pa'].map(k => [k, promedioDe(filas.map(f => f.porArea[area.ID_AREA_ASESOR]?.[k]))])
    );
  });

  const promediosResumenCurso = Object.fromEntries(
    [...claves, 'pa'].map(k => [k, promedioDe(filas.map(f => f.resumenPeriodosEst[k]?.prom))])
  );
  const promedioGeneralCurso = promedioDe(filas.map(f => f.resumenPeriodosEst.pa?.prom));

  const mejoresPromedios = [...filas]
    .filter(f => tieneNumero(f.promedioHonorNum) && Number(f.promedioHonorNum) > 0)
    .sort((a, b) => Number(b.promedioHonorNum) - Number(a.promedioHonorNum))
    .slice(0, 10);

  return {
    config: cfg,
    claves,
    areasTodas,
    divisorTrimestres,
    filas,
    estudiantesIncompletos: filas.filter(f => f.incompleto).length,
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
export function proponerImportacionSabana(db, idArea, resumenAnual, n = 3) {
  const periodos = [...resumenAnual.periodos].sort((a, b) =>
    String(a.FECHA_INICIO || '').localeCompare(String(b.FECHA_INICIO || '')));
  const usados = periodos.slice(0, n);
  const llaves = ['T1', 'T2', 'T3', 'T4'].slice(0, n);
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

  return { llenar, distintas, iguales, periodosIgnorados: Math.max(0, periodos.length - n) };
}
