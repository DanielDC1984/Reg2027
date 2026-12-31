// ============================================================================
// CUADERNO PEDAGÓGICO DIGITAL — BACKEND GOOGLE APPS SCRIPT (Código.gs)
// ============================================================================

// No existe clave predeterminada. El propietario configura una contraseña en las propiedades del script.
const MIN_CLAVE_DOCENTE = 7;
const MAX_INTENTOS = 5;        // intentos fallidos antes de bloquear
const BLOQUEO_SEG = 900;       // 15 minutos
const TTL_SESION_SEG = 1200;   // 20 minutos sin uso
const MAX_SESION_MS = 8 * 60 * 60 * 1000;

const ESTRUCTURA_HOJAS = {
  Colegios: {
    prefijo: '1_COLEGIOS',
    cols: ['ID_COLEGIO', 'NOMBRE', 'GESTION', 'TIPO_PERIODO']
  },
  Periodos: {
    prefijo: '2_PERIODOS',
    cols: ['ID_PERIODO', 'ID_COLEGIO', 'NOMBRE', 'FECHA_INICIO', 'FECHA_FIN']
  },
  Dimensiones: {
    prefijo: '3_DIMENSIONES',
    cols: ['ID_DIM', 'ID_COLEGIO', 'NOMBRE', 'PUNTAJE_MAX', 'MODO_EVALUACION', 'ES_EXTRACURRICULAR', 'ORDEN']
  },
  Cursos: {
    prefijo: '4_CURSOS',
    cols: ['ID_CURSO', 'ID_COLEGIO', 'CURSO', 'AREA', 'DIAS_CLASE']
  },
  Estudiantes: {
    prefijo: '5_ESTUDIANTES',
    cols: ['ID_EST', 'ID_CURSO', 'RUDE', 'APELLIDOS_NOMBRES', 'GENERO', 'CI', 'FECHA_NAC', 'ESTADO']
  },
  Actividades: {
    prefijo: '6_ACTIVIDADES',
    cols: ['ID_ACT', 'ID_CURSO', 'ID_PERIODO', 'ID_DIM', 'TITULO', 'FECHA']
  },
  Calificaciones: {
    prefijo: '7_CALIFICACIONES',
    cols: ['ID_EST', 'ID_ACT', 'NOTA', 'ACTUALIZADO']
  },
  Asistencia: {
    prefijo: '8_ASISTENCIA',
    cols: ['ID_EST', 'ID_CURSO', 'FECHA', 'ESTADO', 'ACTUALIZADO']
  },
  Comportamiento: {
    prefijo: '9_COMPORTAMIENTO',
    cols: ['ID_COMP', 'ID_EST', 'ID_CURSO', 'FECHA', 'TIPO', 'DETALLE']
  },
  AuxGrupos: {
    prefijo: '10_AUX_GRUPOS',
    cols: ['ID_GRUPO', 'ID_CURSO', 'ID_PERIODO', 'TITULO', 'TIPO_CALCULO', 'SUBCRITERIOS_JSON']
  },
  AuxNotas: {
    prefijo: '11_AUX_NOTAS',
    cols: ['ID_EST', 'ID_SUB', 'NOTA', 'ACTUALIZADO']
  },
  Informes: {
    prefijo: '12_INFORMES',
    cols: ['COD', 'ID_EST', 'EMITIDO', 'SNAPSHOT_JSON', 'REVOCADO']
  },
  AccesosFamilia: {
    prefijo: '15_ACCESOS_FAMILIA',
    cols: ['ID_EST', 'HASH_CODIGO', 'ACTUALIZADO']
  },
  Auditoria: {
    prefijo: '16_AUDITORIA_SEGURIDAD',
    cols: ['FECHA', 'EVENTO', 'REFERENCIA']
  },
  AsesorAreas: {
    prefijo: '13_ASESOR_AREAS',
    cols: ['ID_AREA_ASESOR', 'ID_CURSO', 'NOMBRE', 'SIGLA', 'ORDEN']
  },
  AsesorNotas: {
    prefijo: '14_ASESOR_NOTAS',
    cols: ['ID_EST', 'ID_AREA_ASESOR', 'T1', 'T2', 'T3', 'T4', 'ACTUALIZADO']
  }
};

function doGet(e) {
  // No aceptar credenciales ni consultas de familias en URLs.
  return responderJSON({ ok: true, mensaje: 'API Cuaderno Pedagógico activa' });
}

function doPost(e) {
  try {
    const rawText = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    let body = {};
    try {
      body = JSON.parse(rawText);
    } catch {
      body = {};
    }

    const accion = String(body.accion || body.action || '').trim();
    const pin = body.pin || '';
    const params = body.params || body.payload || body.data || body;

    if (accion === 'consultarPortalEstudiante') {
      return responderJSON(conCandado(() => consultarPortalEstudiante(params)));
    }
    if (accion === 'verificarInforme') {
      return responderJSON(conCandado(() => verificarInforme(params)));
    }
    if (accion === 'emitirInforme' && params.ci) {
      return responderJSON(conCandado(() => emitirInforme(params, false)));
    }

    // ---- Inicio de sesión: el PIN solo se envía aquí; después se usa un token temporal.
    if (accion === 'iniciarSesion') {
      if (body.seguridadCliente !== 2) return responderJSON({ok:false,error:'Actualice el Cuaderno Pedagógico a la versión de seguridad 2.'});
      return responderJSON(conCandado(() => {
        const chequeo = comprobarPinConLimite(pin);
        if (!chequeo.ok) return chequeo;
        registrarEventoSeguridad('SESION_INICIADA', 'DOCENTE');
        return { ok: true, token: crearSesion(), seguridadVersion: 2 };
      }));
    }

    // ---- Resto de acciones docentes: requieren una sesión válida
    const tokenRecibido = body.token || '';
    const acceso = comprobarAcceso(tokenRecibido, pin);
    if (!acceso.ok) return responderJSON(acceso);

    if (accion === 'cerrarSesion') {
      cerrarSesionServidor(tokenRecibido);
      return responderJSON({ ok: true });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (accion === 'sincronizarTodo' || accion === 'obtenerTodo' || accion === 'cargarTodo') {
      asegurarHojasYCabeceras(ss);
      return responderJSON(obtenerTodoElSistema(ss));
    }
    if (accion === 'emitirInforme') {
      return responderJSON(conCandado(() => {
        if (!validarSesion(tokenRecibido)) return {ok:false,sesionInvalida:true,error:'Sesión vencida.'};
        return emitirInforme(params, true);
      }));
    }

    return responderJSON(conCandado(() => {
      if (!validarSesion(tokenRecibido)) return {ok:false,sesionInvalida:true,error:'Sesión vencida.'};
      asegurarHojasYCabeceras(ss);
      return ejecutarAccionDocente(ss, accion, params);
    }));
  } catch (err) {
    console.error('Error interno:', err.message || String(err));
    return responderJSON({ ok: false, error: 'Error interno del servidor. Consulte al administrador.' });
  }
}

function conCandado(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) {
    return { ok: false, error: 'Servidor ocupado, reintente en unos segundos.' };
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// SESIONES: el PIN se envía una sola vez; el servidor entrega un token aleatorio
// que vence a los 20 minutos sin uso (máximo absoluto de 8 horas).
// ============================================================================
function claveSesion(token) {
  const hash = Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token))
  );
  return 'ses_v2_' + hash;
}

function versionSesiones() {
  return PropertiesService.getScriptProperties().getProperty('SESION_VERSION') || '1';
}

function crearSesion() {
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put(claveSesion(token), JSON.stringify({version: versionSesiones(), inicio: Date.now()}), TTL_SESION_SEG);
  return token;
}

function validarSesion(token) {
  if (!/^[0-9a-f]{64}$/i.test(String(token || ''))) return false;
  const cache = CacheService.getScriptCache();
  const clave = claveSesion(token);
  const v = cache.get(clave);
  if (!v) return false;
  try {
    const ses = JSON.parse(v);
    if (ses.version !== versionSesiones() || Date.now() - ses.inicio >= MAX_SESION_MS) return false;
  } catch { return false; }
  cache.put(clave, v, TTL_SESION_SEG); // renueva el vencimiento (sesión deslizante)
  return true;
}

function cerrarSesionServidor(token) {
  if (token) CacheService.getScriptCache().remove(claveSesion(token));
}

function invalidarTodasLasSesiones() {
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SESION_VERSION', String(Number(versionSesiones()) + 1));
}

function comprobarAcceso(token, pin) {
  if (validarSesion(token)) return { ok: true };
  return {
    ok: false,
    sesionInvalida: true,
    error: 'Sesión vencida o no válida. Ingrese nuevamente su PIN.'
  };
}

function comprobarPinConLimite(pin) {
  const cache = CacheService.getScriptCache();
  const clave = 'fallos_pin_docente';
  if (!credencialDisponible()) return { ok: false, error: 'Acceso docente todavía no configurado. El propietario debe establecer una contraseña segura en Apps Script.' };
  const fallos = Number(cache.get(clave) || 0);
  if (fallos >= MAX_INTENTOS) {
    return { ok: false, error: 'Demasiados intentos fallidos de PIN. Espere 15 minutos.' };
  }
  if (validarPinDocente(pin)) {
    if (fallos) cache.remove(clave);
    return { ok: true };
  }
  cache.put(clave, String(fallos + 1), BLOQUEO_SEG);
  return { ok: false, error: 'PIN de acceso docente incorrecto.' };
}

function ejecutarAccionDocente(ss, accion, params) {
  switch (accion) {
    case 'cambiarPinDocente':
      return cambiarPinDocenteServidor(params);

    case 'guardarColegio':
      return upsertFila(ss, 'Colegios', 'ID_COLEGIO', params.payload || params);
    case 'eliminarColegio':
      return eliminarConCascada(ss, 'colegio', [params.id || params.ID_COLEGIO]);

    case 'guardarPeriodo':
      return upsertFila(ss, 'Periodos', 'ID_PERIODO', params.payload || params);
    case 'eliminarPeriodo':
      return eliminarConCascada(ss, 'periodo', [params.id || params.ID_PERIODO]);

    case 'guardarDimension':
      return upsertFila(ss, 'Dimensiones', 'ID_DIM', params.payload || params);
    case 'eliminarDimension':
      return eliminarConCascada(ss, 'dimension', [params.id || params.ID_DIM]);

    case 'guardarCurso':
      return upsertFila(ss, 'Cursos', 'ID_CURSO', params.payload || params);
    case 'eliminarCurso':
      return eliminarConCascada(ss, 'curso', [params.id || params.ID_CURSO]);

    case 'guardarEstudiante':
      return upsertFila(ss, 'Estudiantes', 'ID_EST', params.payload || params);
    case 'eliminarEstudiante':
      return eliminarConCascada(ss, 'estudiante', [params.id || params.ID_EST]);
    case 'eliminarEstudiantesLote':
      return eliminarConCascada(ss, 'estudiante', params.ids || []);
    case 'obtenerConfigPortal':
      return { ok: true, config: leerConfigPortal() };
    case 'guardarConfigPortal':
      return guardarConfigPortal(params);
    case 'generarCodigoFamilia':
      return gestionarCodigoFamilia(ss, params, false);
    case 'revocarCodigoFamilia':
      return gestionarCodigoFamilia(ss, params, true);
    case 'revocarInforme':
      return revocarInforme(ss, params);
    case 'consultarInformeDocente':
      return consultarInformeDocente(ss, params);
    case 'crearRespaldoDrive':
      return crearRespaldoDrive(false);
    case 'restaurarRespaldo':
      return restaurarRespaldo(ss, params);
    case 'importarEstudiantesLote':
    case 'guardarEstudiantesLote':
      return importarEstudiantesLote(ss, params);
    case 'vaciarCursoEstudiantes':
    case 'vaciarEstudiantesCurso':
      return vaciarCursoEstudiantes(ss, params.idCurso || params.ID_CURSO);

    case 'guardarActividad':
      return upsertFila(ss, 'Actividades', 'ID_ACT', params.payload || params);
    case 'eliminarActividad':
      return eliminarActividadYCascada(ss, params.id || params.ID_ACT);
    case 'guardarCalificacionesLote':
      return guardarCalificacionesLote(ss, params.notas || []);

    case 'guardarAuxGrupo':
      return upsertFila(ss, 'AuxGrupos', 'ID_GRUPO', params.payload || params);
    case 'eliminarAuxGrupo':
      return eliminarAuxGrupoYCascada(ss, params.id || params.ID_GRUPO, params.subIds || []);
    case 'guardarAuxNotasLote':
      return guardarAuxNotasLote(ss, params.notas || []);

    case 'guardarAsistenciaLote':
      return guardarAsistenciaLote(ss, params.registros || []);

    case 'guardarComportamiento':
      return upsertFila(ss, 'Comportamiento', 'ID_COMP', params.payload || params);
    case 'eliminarComportamiento':
      return eliminarFila(ss, 'Comportamiento', 'ID_COMP', params.id || params.ID_COMP);

    case 'guardarAsesorArea':
      return upsertFila(ss, 'AsesorAreas', 'ID_AREA_ASESOR', params.payload || params);
    case 'eliminarAsesorArea':
      eliminarFila(ss, 'AsesorAreas', 'ID_AREA_ASESOR', params.id || params.ID_AREA_ASESOR);
      eliminarFila(ss, 'AsesorNotas', 'ID_AREA_ASESOR', params.id || params.ID_AREA_ASESOR);
      return { ok: true };
    case 'guardarAsesorNotasLote':
      return guardarAsesorNotasLote(ss, params.notas || []);

    default:
      return { ok: false, error: `Acción no reconocida: ${accion}` };
  }
}

function responderJSON(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function claveDocenteSegura(clave) {
  const c = String(clave || '');
  return c.length >= MIN_CLAVE_DOCENTE && c.length <= 128 && /[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(c) && /[^A-Za-zÁÉÍÓÚáéíóúÑñ\s]/.test(c) && !/^(.+)\1+$/.test(c);
}
function hashSeguridad(texto) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(texto)));
}
function igualdadSegura(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function credencialDisponible() {
  const p = PropertiesService.getScriptProperties();
  return Boolean(p.getProperty('CREDENCIAL_DOCENTE_V2') || claveDocenteSegura(p.getProperty('PIN_DOCENTE')));
}
function guardarCredencialDocente(clave) {
  const props = PropertiesService.getScriptProperties();
  const sal = Utilities.getUuid() + Utilities.getUuid();
  props.setProperty('CREDENCIAL_DOCENTE_V2', JSON.stringify({ sal, hash: hashSeguridad(sal + ':' + clave) }));
  props.deleteProperty('PIN_DOCENTE');
}
function validarPinDocente(pinRecibido) {
  const pin = String(pinRecibido || '').trim();
  if (!claveDocenteSegura(pin)) return false;
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty('CREDENCIAL_DOCENTE_V2');
  if (raw) {
    try {
      const c = JSON.parse(raw);
      return igualdadSegura(c.hash, hashSeguridad(c.sal + ':' + pin));
    } catch { return false; }
  }
  const anterior = props.getProperty('PIN_DOCENTE');
  if (!anterior || !igualdadSegura(anterior, pin)) return false;
  guardarCredencialDocente(pin);
  invalidarTodasLasSesiones();
  return true;
}
// Ejecutar manualmente desde el editor de Apps Script tras definir PIN_DOCENTE
// en Configuración del proyecto > Propiedades del script. No escribir la clave en el código.
function configurarCredencialDocente() {
  return conCandado(() => {
    const pin = String(PropertiesService.getScriptProperties().getProperty('PIN_DOCENTE') || '').trim();
    if (!claveDocenteSegura(pin)) throw new Error('Configure PIN_DOCENTE con 7 a 128 caracteres, letras y números o símbolos.');
    guardarCredencialDocente(pin);
    invalidarTodasLasSesiones();
    desbloquearPinDocente();
    registrarEventoSeguridad('CREDENCIAL_CONFIGURADA', 'PROPIETARIO');
    return { ok: true };
  });
}
function registrarEventoSeguridad(evento, referencia) {
  // No guardar contraseñas, CI, fecha de nacimiento, códigos completos ni boletines.
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let hoja = obtenerHojaReal(ss, 'Auditoria');
    if (!hoja) {
      hoja = ss.insertSheet(ESTRUCTURA_HOJAS.Auditoria.prefijo);
      hoja.getRange(1, 1, 1, 3).setValues([ESTRUCTURA_HOJAS.Auditoria.cols]);
      hoja.setFrozenRows(1);
    }
    hoja.appendRow([new Date().toISOString(), evento, String(referencia || '').replace(/^[=+@-]/, '_')]);
  } catch (err) { console.error('No se pudo registrar evento de seguridad.'); }
}

function obtenerHojaReal(ss, clave) {
  const def = ESTRUCTURA_HOJAS[clave];
  const nombrePrefijo = def ? def.prefijo : '';
  const todas = ss.getSheets();

  if (nombrePrefijo) {
    const hPref = todas.find(h => h.getName().trim().toUpperCase() === nombrePrefijo.toUpperCase());
    if (hPref) return hPref;
  }

  const objetivo = String(clave).trim().toUpperCase();
  const hMatch = todas.find(h => {
    const n = h.getName().trim().toUpperCase();
    return n === objetivo || n.endsWith('_' + objetivo);
  });

  return hMatch || null;
}

function asegurarHojasYCabeceras(ss) {
  Object.keys(ESTRUCTURA_HOJAS).forEach(clave => {
    const def = ESTRUCTURA_HOJAS[clave];
    let hoja = obtenerHojaReal(ss, clave);
    if (!hoja) {
      hoja = ss.insertSheet(def.prefijo);
      hoja.getRange(1, 1, 1, def.cols.length).setValues([def.cols]);
      hoja.setFrozenRows(1);
    } else if (hoja.getLastRow() === 0) {
      hoja.getRange(1, 1, 1, def.cols.length).setValues([def.cols]);
      hoja.setFrozenRows(1);
    }
  });
}

function normalizarFechaIso(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone() || 'America/La_Paz', 'yyyy-MM-dd');
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return s;
}

function parsearFechaFlexible(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(val).trim();
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const latMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (latMatch) {
    return `${latMatch[3]}-${latMatch[2].padStart(2, '0')}-${latMatch[1].padStart(2, '0')}`;
  }
  return normalizarFechaIso(s);
}

function leerTablaCompleta(ss, clave) {
  const hoja = obtenerHojaReal(ss, clave);
  if (!hoja) return [];
  const lastRow = hoja.getLastRow();
  const lastCol = hoja.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];

  const datos = hoja.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = datos[0].map(h => String(h).trim().toUpperCase());
  const camposFecha = ['FECHA', 'FECHA_INICIO', 'FECHA_FIN', 'FECHA_NAC'];

  const filas = [];
  for (let i = 1; i < datos.length; i++) {
    const row = datos[i];
    if (row.every(celda => celda === '' || celda === null)) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      let val = row[idx];
      if (camposFecha.includes(h)) val = normalizarFechaIso(val);
      obj[h] = val;
    });
    filas.push(obj);
  }
  return filas;
}

function obtenerTodoElSistema(ss) {
  return {
    ok: true,
    seguridadVersion: 2,
    db: {
      colegios: leerTablaCompleta(ss, 'Colegios'),
      periodos: leerTablaCompleta(ss, 'Periodos'),
      dimensiones: leerTablaCompleta(ss, 'Dimensiones'),
      cursos: leerTablaCompleta(ss, 'Cursos'),
      estudiantes: leerTablaCompleta(ss, 'Estudiantes'),
      actividades: leerTablaCompleta(ss, 'Actividades'),
      calificaciones: leerTablaCompleta(ss, 'Calificaciones'),
      asistencia: leerTablaCompleta(ss, 'Asistencia'),
      comportamiento: leerTablaCompleta(ss, 'Comportamiento'),
      auxGrupos: leerTablaCompleta(ss, 'AuxGrupos'),
      auxNotas: leerTablaCompleta(ss, 'AuxNotas'),
      asesorAreas: leerTablaCompleta(ss, 'AsesorAreas'),
      asesorNotas: leerTablaCompleta(ss, 'AsesorNotas')
    }
  };
}

function cabecerasReales(hoja, clave) {
  const esperadas = ESTRUCTURA_HOJAS[clave].cols;
  const lastCol = Math.max(hoja.getLastColumn(), 1);
  let headers = hoja.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim().toUpperCase());
  const faltan = esperadas.filter(c => headers.indexOf(c) === -1);
  if (faltan.length) {
    hoja.getRange(1, headers.length + 1, 1, faltan.length).setValues([faltan]);
    headers = headers.concat(faltan);
  }
  return headers;
}

function armarFila(headers, esperadas, payload, actual) {
  return headers.map((h, i) => {
    if (esperadas.indexOf(h) === -1) return actual ? actual[i] : '';
    const v = payload[h];
    return (v !== undefined && v !== null) ? v : '';
  });
}

function reescribirTabla(hoja, filasFinales, numCols, lastRowAnterior) {
  if (filasFinales.length > 0) {
    hoja.getRange(2, 1, filasFinales.length, numCols).setValues(filasFinales);
  }
  const sobrantes = (lastRowAnterior - 1) - filasFinales.length;
  if (sobrantes > 0) {
    hoja.getRange(2 + filasFinales.length, 1, sobrantes, numCols).clearContent();
  }
}

function upsertFila(ss, clave, campoId, payload) {
  const hoja = obtenerHojaReal(ss, clave);
  const esperadas = ESTRUCTURA_HOJAS[clave].cols;
  const headers = cabecerasReales(hoja, clave);
  const idVal = String(payload[campoId] || '').trim();
  if (!idVal) return { ok: false, error: `Falta el identificador ${campoId}.` };

  const lastRow = hoja.getLastRow();
  if (lastRow >= 2) {
    const colIdx = headers.indexOf(campoId) + 1;
    const ids = hoja.getRange(2, colIdx, lastRow - 1, 1).getValues().map(r => String(r[0]).trim());
    const pos = ids.indexOf(idVal);
    if (pos >= 0) {
      const rowNum = pos + 2;
      const actual = hoja.getRange(rowNum, 1, 1, headers.length).getValues()[0];
      hoja.getRange(rowNum, 1, 1, headers.length).setValues([armarFila(headers, esperadas, payload, actual)]);
      return { ok: true };
    }
  }

  hoja.appendRow(armarFila(headers, esperadas, payload, null));
  return { ok: true };
}

function eliminarFila(ss, clave, campoId, idBuscado) {
  const hoja = obtenerHojaReal(ss, clave);
  if (!hoja) return { ok: true };
  const cabeceras = cabecerasReales(hoja, clave);
  const lastRow = hoja.getLastRow();
  if (lastRow < 2) return { ok: true };

  const colIdx = cabeceras.indexOf(campoId) + 1;
  const ids = hoja.getRange(2, colIdx, lastRow - 1, 1).getValues().map(r => String(r[0]).trim());
  for (let i = ids.length - 1; i >= 0; i--) {
    if (ids[i] === String(idBuscado).trim()) {
      hoja.deleteRow(i + 2);
    }
  }
  return { ok: true };
}

function eliminarActividadYCascada(ss, idAct) {
  eliminarFila(ss, 'Actividades', 'ID_ACT', idAct);
  eliminarFila(ss, 'Calificaciones', 'ID_ACT', idAct);
  return { ok: true };
}

function eliminarAuxGrupoYCascada(ss, idGrupo, subIds) {
  eliminarFila(ss, 'AuxGrupos', 'ID_GRUPO', idGrupo);
  if (Array.isArray(subIds) && subIds.length > 0) {
    const setSubs = new Set(subIds.map(String));
    borrarFilasSi(ss, 'AuxNotas', r => setSubs.has(String(r.ID_SUB).trim()));
  }
  return { ok: true };
}

function importarEstudiantesLote(ss, params) {
  const lista = params.estudiantes || [];
  if (!lista.length) return { ok: true, insertados: 0 };

  const hoja = obtenerHojaReal(ss, 'Estudiantes');
  const esperadas = ESTRUCTURA_HOJAS.Estudiantes.cols;
  const headers = cabecerasReales(hoja, 'Estudiantes');
  const colId = headers.indexOf('ID_EST') + 1;

  const lastRow = hoja.getLastRow();
  const mapaIds = new Map();
  if (lastRow >= 2) {
    hoja.getRange(2, colId, lastRow - 1, 1).getValues()
      .forEach((r, idx) => mapaIds.set(String(r[0]).trim(), idx + 2));
  }

  const nuevasFilas = [];
  lista.forEach(est => {
    const rowNum = mapaIds.get(String(est.ID_EST).trim());
    if (rowNum) {
      const actual = hoja.getRange(rowNum, 1, 1, headers.length).getValues()[0];
      hoja.getRange(rowNum, 1, 1, headers.length).setValues([armarFila(headers, esperadas, est, actual)]);
    } else {
      nuevasFilas.push(armarFila(headers, esperadas, est, null));
    }
  });

  if (nuevasFilas.length > 0) {
    const startRow = hoja.getLastRow() + 1;
    hoja.getRange(startRow, 1, nuevasFilas.length, headers.length).setValues(nuevasFilas);
  }
  return { ok: true, insertados: lista.length };
}

function vaciarCursoEstudiantes(ss, idCurso) {
  const hoja = obtenerHojaReal(ss, 'Estudiantes');
  if (!hoja) return { ok: true };
  const lastRow = hoja.getLastRow();
  if (lastRow < 2) return { ok: true };

  const numCols = ESTRUCTURA_HOJAS.Estudiantes.cols.length;
  const datos = hoja.getRange(2, 1, lastRow - 1, numCols).getValues();
  const conservadas = datos.filter(r => String(r[1]).trim() !== String(idCurso).trim());
  reescribirTabla(hoja, conservadas, numCols, lastRow);
  return { ok: true };
}

// ============================================================================
// GUARDADO POR LOTE CON CONTROL DE CONFLICTOS
// Cada fila lleva ACTUALIZADO (marca de tiempo de su última modificación). El cliente envía
// BASE = la marca que vio al editar. Si en el servidor la marca es otra (alguien más la cambió)
// y el valor es distinto, NO se sobrescribe: se devuelve como conflicto para que el docente decida.
// Sin BASE (apps antiguas o cambios en cola de antes) se guarda como siempre.
// ============================================================================
const CONFIG_LOTES = {
  Calificaciones: {
    claves: ['ID_EST', 'ID_ACT'], valores: ['NOTA'],
    vacio: it => it.NOTA === '' || it.NOTA === null || it.NOTA === undefined,
    normalizar: it => ({ NOTA: Number(it.NOTA) })
  },
  AuxNotas: {
    claves: ['ID_EST', 'ID_SUB'], valores: ['NOTA'],
    vacio: it => it.NOTA === '' || it.NOTA === null || it.NOTA === undefined,
    normalizar: it => ({ NOTA: Number(it.NOTA) })
  },
  Asistencia: {
    claves: ['ID_EST', 'ID_CURSO', 'FECHA'], valores: ['ESTADO'],
    vacio: it => !it.ESTADO,
    normalizar: it => ({ ESTADO: it.ESTADO })
  },
  AsesorNotas: {
    claves: ['ID_EST', 'ID_AREA_ASESOR'], valores: ['T1', 'T2', 'T3', 'T4'],
    vacio: it => ['T1', 'T2', 'T3', 'T4'].every(c => it[c] === '' || it[c] === undefined || it[c] === null),
    normalizar: it => ({ T1: it.T1 ?? '', T2: it.T2 ?? '', T3: it.T3 ?? '', T4: it.T4 ?? '' })
  }
};

function valorClave(campo, v) {
  return campo === 'FECHA' ? normalizarFechaIso(v) : String(v === undefined || v === null ? '' : v).trim();
}

function mismoValor(a, b) {
  const sa = String(a === undefined || a === null ? '' : a).trim();
  const sb = String(b === undefined || b === null ? '' : b).trim();
  if (sa === sb) return true;
  return sa !== '' && sb !== '' && !isNaN(Number(sa)) && !isNaN(Number(sb)) && Number(sa) === Number(sb);
}

function textoVersion(v) {
  return String(v === undefined || v === null ? '' : v);
}

function guardarLoteVersionado(ss, clave, items) {
  const cfg = CONFIG_LOTES[clave];
  if (!items || !items.length) return { ok: true, versiones: {}, conflictos: [] };

  const hoja = obtenerHojaReal(ss, clave);
  const headers = cabecerasReales(hoja, clave);          // agrega ACTUALIZADO si falta
  const iAct = headers.indexOf('ACTUALIZADO');
  const iClaves = cfg.claves.map(c => headers.indexOf(c));
  const iValores = cfg.valores.map(c => headers.indexOf(c));
  const lastRow = hoja.getLastRow();

  const claveDeFila = r => cfg.claves.map((c, j) => valorClave(c, r[iClaves[j]])).join('__');
  const claveDeItem = it => cfg.claves.map(c => valorClave(c, it[c])).join('__');

  const mapa = new Map();
  let maxVersion = 0;
  if (lastRow >= 2) {
    hoja.getRange(2, 1, lastRow - 1, headers.length).getValues().forEach(r => {
      if (r.every(v => v === '')) return;
      mapa.set(claveDeFila(r), r);
      maxVersion = Math.max(maxVersion, Number(r[iAct]) || 0);
    });
  }

  // La versión nueva SIEMPRE es mayor que cualquiera ya guardada (aunque dos guardados caigan en el mismo milisegundo).
  const marca = Math.max(Date.now(), maxVersion + 1);
  const versiones = {};
  const conflictos = [];

  items.forEach(it => {
    const k = claveDeItem(it);
    const existente = mapa.get(k);
    const vacio = cfg.vacio(it);
    const nuevos = vacio ? null : cfg.normalizar(it);

    if (existente && it.BASE !== undefined) {
      const verServidor = textoVersion(existente[iAct]);
      if (textoVersion(it.BASE) !== verServidor) {
        const igual = cfg.valores.every((c, j) => mismoValor(existente[iValores[j]], nuevos ? nuevos[c] : ''));
        if (!igual) {
          const servidor = {}, cliente = {}, clavesObj = {};
          cfg.valores.forEach((c, j) => { servidor[c] = existente[iValores[j]]; cliente[c] = nuevos ? nuevos[c] : ''; });
          cfg.claves.forEach(c => { clavesObj[c] = valorClave(c, it[c]); });
          conflictos.push({ tabla: clave, clave: clavesObj, servidor: servidor, cliente: cliente, actualizadoServidor: verServidor });
          versiones[k] = verServidor;
          return; // no se modifica nada de esta fila
        }
      }
    }

    if (vacio) {
      mapa.delete(k);
      versiones[k] = '';
      return;
    }

    if (existente && cfg.valores.every((c, j) => mismoValor(existente[iValores[j]], nuevos[c]))) {
      versiones[k] = textoVersion(existente[iAct]);
      return; // sin cambios reales: se conserva su versión
    }

    const fila = existente ? existente.slice() : headers.map(() => '');
    while (fila.length < headers.length) fila.push('');
    cfg.claves.forEach((c, j) => { fila[iClaves[j]] = c === 'FECHA' ? valorClave(c, it[c]) : it[c]; });
    cfg.valores.forEach((c, j) => { fila[iValores[j]] = nuevos[c]; });
    fila[iAct] = marca;
    mapa.set(k, fila);
    versiones[k] = String(marca);
  });

  reescribirTabla(hoja, Array.from(mapa.values()), headers.length, lastRow);
  return { ok: true, versiones: versiones, conflictos: conflictos };
}

function guardarCalificacionesLote(ss, notas) { return guardarLoteVersionado(ss, 'Calificaciones', notas); }
function guardarAuxNotasLote(ss, notas) { return guardarLoteVersionado(ss, 'AuxNotas', notas); }
function guardarAsistenciaLote(ss, registros) { return guardarLoteVersionado(ss, 'Asistencia', registros); }
function guardarAsesorNotasLote(ss, notas) { return guardarLoteVersionado(ss, 'AsesorNotas', notas); }

// ============================================================================
// CONFIGURACIÓN DEL PORTAL DE FAMILIAS (la decide el docente desde Administración)
//  - portalActivo: si es false, las familias no pueden consultar ni descargar informes en línea.
//  - mostrarConducta: si es false, el boletín en línea no incluye los reportes de conducta.
// Por defecto la consulta y la conducta están desactivadas. La consulta QR es pública y mínima.
// ============================================================================
function leerConfigPortal() {
  let c = {};
  try {
    const raw = PropertiesService.getScriptProperties().getProperty('PORTAL_CONFIG');
    c = raw ? JSON.parse(raw) : {};
  } catch { c = {}; }
  return { portalActivo: c.portalActivo === true, mostrarConducta: c.mostrarConducta === true };
}

function guardarConfigPortal(params) {
  const esVerdadero = v => v === true || v === 'true';
  const config = { portalActivo: esVerdadero(params.portalActivo), mostrarConducta: esVerdadero(params.mostrarConducta) };
  PropertiesService.getScriptProperties().setProperty('PORTAL_CONFIG', JSON.stringify(config));
  registrarEventoSeguridad('CONFIG_PORTAL', config.portalActivo ? 'ACTIVO' : 'INACTIVO');
  return { ok: true, config: config };
}

// Los códigos cortos se guardan como HMAC con una clave privada de este proyecto.
const ALFABETO_FAMILIA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PREFIJO_FAMILIA = 'v3:';
function hashCodigoFamilia(codigo, secreto) {
  return PREFIJO_FAMILIA + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(codigo, secreto));
}
function generarCodigoCortoFamilia() {
  // 25 bits aleatorios del UUID, fuera de los bits fijos de versión/variante.
  let bits = parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 7), 16) & 0x1ffffff;
  let codigo = '';
  for (let i = 0; i < 5; i++) {
    codigo += ALFABETO_FAMILIA[bits & 31];
    bits >>>= 5;
  }
  return codigo;
}

function gestionarCodigoFamilia(ss, params, revocar) {
  const id = String(params.idEst || '').trim();
  const est = leerTablaCompleta(ss, 'Estudiantes').find(e => String(e.ID_EST) === id);
  if (!est) return { ok: false, error: 'Estudiante inexistente.' };
  if (revocar) {
    eliminarFila(ss, 'AccesosFamilia', 'ID_EST', id);
    registrarEventoSeguridad('ACCESO_FAMILIA_REVOCADO', id);
    return { ok: true };
  }
  if (String(est.ESTADO).trim().toUpperCase() === 'RETIRADO') return { ok: false, error: 'Estudiante retirado.' };
  const hashes = new Set(leerTablaCompleta(ss, 'AccesosFamilia').map(a => String(a.HASH_CODIGO)));
  const props = PropertiesService.getScriptProperties();
  let secreto = props.getProperty('SECRETO_FAMILIAS_V3');
  if (!secreto) {
    if (Array.from(hashes).some(h => h.startsWith(PREFIJO_FAMILIA))) {
      return { ok: false, error: 'Falta la clave privada de familias. Restáurela antes de renovar códigos.' };
    }
    secreto = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('SECRETO_FAMILIAS_V3', secreto);
  }
  // No duplicar ningún código vigente, incluido el del estudiante que se renueva.
  for (let i = 0; i < 50; i++) {
    const codigo = generarCodigoCortoFamilia();
    const hash = hashCodigoFamilia(codigo, secreto);
    if (hashes.has(hash)) continue;
    upsertFila(ss, 'AccesosFamilia', 'ID_EST', { ID_EST: id, HASH_CODIGO: hash, ACTUALIZADO: new Date().toISOString() });
    registrarEventoSeguridad('ACCESO_FAMILIA_GENERADO', id);
    return { ok: true, codigo };
  }
  return { ok: false, error: 'No se pudo generar un código único. Intente nuevamente.' };
}

function consultarPortalEstudiante(params) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const b = buscarEstudiantePortal(ss, params);
  if (!b.ok) return b;
  registrarEventoSeguridad('CONSULTA_FAMILIA', String(b.est.ID_EST));
  return construirFichaServidor(ss, b.est);
}

function buscarEstudiantePortal(ss, params) {
  if (!leerConfigPortal().portalActivo) return { ok: false, error: 'La consulta en línea está desactivada por el colegio. Consulte directamente con su docente.' };
  const ciBuscado = String(params.ci || '').replace(/\s+/g, '').trim().toUpperCase();
  const codigo = String(params.codigoFamilia || '').replace(/[\s-]/g, '').toUpperCase();
  if (!ciBuscado || ciBuscado.length > 40 || !codigo || codigo.length > 32) return { ok: false, error: 'Ingrese CI y código de acceso.' };

  // Persistente y bajo el candado del servidor: no depende de desalojos de caché.
  // Ventana fija de 15 minutos (máximo 60 entradas por ventana).
  const props = PropertiesService.getScriptProperties();
  const ahora = Date.now();
  const ventana = BLOQUEO_SEG * 1000;
  let intentos;
  try { intentos = JSON.parse(props.getProperty('INTENTOS_FAMILIAS_V3') || 'null'); } catch (_) {}
  if (!intentos || !intentos.porCi || ahora >= intentos.hasta) intentos = { hasta: ahora + ventana, global: 0, porCi: {} };
  const claveFallos = hashSeguridad(ciBuscado);
  const fallos = Number(intentos.porCi[claveFallos] || 0);
  if (fallos >= MAX_INTENTOS || intentos.global >= 60) return { ok: false, error: 'Demasiados intentos fallidos. Espere hasta 15 minutos e intente nuevamente.' };

  asegurarHojasYCabeceras(ss);
  const accesos = new Map(leerTablaCompleta(ss, 'AccesosFamilia').map(a => [String(a.ID_EST), String(a.HASH_CODIGO)]));
  const secreto = props.getProperty('SECRETO_FAMILIAS_V3');
  const hash = /^[A-HJ-NP-Z2-9]{5}$/.test(codigo) && secreto
    ? hashCodigoFamilia(codigo, secreto)
    : (/^[A-F0-9]{32}$/.test(codigo) ? hashSeguridad(codigo) : ''); // compatibilidad con accesos anteriores
  const candidatos = hash ? leerTablaCompleta(ss, 'Estudiantes').filter(e =>
    String(e.CI || '').replace(/\s+/g, '').trim().toUpperCase() === ciBuscado &&
    String(e.ESTADO || 'ACTIVO').trim().toUpperCase() !== 'RETIRADO' &&
    accesos.has(String(e.ID_EST)) && igualdadSegura(accesos.get(String(e.ID_EST)), hash)
  ) : [];
  if (candidatos.length !== 1) {
    intentos.porCi[claveFallos] = fallos + 1;
    intentos.global++;
    props.setProperty('INTENTOS_FAMILIAS_V3', JSON.stringify(intentos));
    return { ok: false, error: 'Datos de acceso incorrectos o código no habilitado.' };
  }
  if (fallos) {
    delete intentos.porCi[claveFallos];
    props.setProperty('INTENTOS_FAMILIAS_V3', JSON.stringify(intentos));
  }
  return { ok: true, est: candidatos[0] };
}

function promedioAnualDesdePeriodos(lista) {
  const evaluados = lista.filter(p => p.conDatos);
  if (evaluados.length === 0) return 0;
  const suma = evaluados.reduce((acc, p) => acc + Number(p.nota || 0), 0);
  return Math.round(suma / evaluados.length);
}

// Asistencia por periodo — MISMA regla que el módulo de Asistencia del docente (js/calculos.js):
// "clases" = fechas distintas con llamada de lista en el curso dentro del periodo; quien no tiene marca en
// una de esas fechas queda "sin registro" (cuenta como no asistido); % = (P + R + L) / clases.
function calcularAsistenciaPeriodoServidor(asistencia, idCurso, idEst, fIni, fFin) {
  const desde = fIni || '0000-01-01';
  const hasta = fFin || '9999-12-31';
  const delCurso = asistencia
    .filter(a => a.ID_CURSO === idCurso && a.ESTADO)
    .map(a => ({ ID_EST: a.ID_EST, FECHA: normalizarFechaIso(a.FECHA), ESTADO: a.ESTADO }))
    .filter(a => a.FECHA >= desde && a.FECHA <= hasta);
  const fechasClase = Array.from(new Set(delCurso.map(a => a.FECHA))).sort();

  const propios = new Map();
  delCurso.forEach(a => { if (a.ID_EST === idEst && !propios.has(a.FECHA)) propios.set(a.FECHA, a.ESTADO); });

  let p = 0, f = 0, r = 0, l = 0;
  const fechas = [];
  fechasClase.forEach(fecha => {
    const estado = propios.get(fecha) || '';
    if (estado === 'P') p++;
    else if (estado === 'F') f++;
    else if (estado === 'R') r++;
    else if (estado === 'L') l++;
    if (estado) fechas.push({ fecha: fecha, estado: estado });
  });
  const totalDias = fechasClase.length;
  return {
    totalDias: totalDias, p: p, f: f, r: r, l: l,
    sinRegistro: totalDias - (p + f + r + l),
    pct: totalDias > 0 ? Math.round(((p + r + l) / totalDias) * 100) : 100,
    fechas: fechas
  };
}

// Periodo que se muestra en DETALLE a las familias: el que corre hoy, o el último iniciado, o el primero.
// (mismo criterio que indicePeriodoDetalle en js/ficha.js)
function indicePeriodoDetalleServidor(periodos, hoy) {
  if (!periodos.length) return -1;
  const enCurso = periodos.findIndex(b => b.fechaInicio && b.fechaFin && hoy >= b.fechaInicio && hoy <= b.fechaFin);
  if (enCurso >= 0) return enCurso;
  let ultimo = -1;
  periodos.forEach((b, i) => {
    if (b.fechaInicio && b.fechaInicio <= hoy && (ultimo < 0 || b.fechaInicio >= periodos[ultimo].fechaInicio)) ultimo = i;
  });
  return ultimo >= 0 ? ultimo : 0;
}

// Conducta: detalle completo solo del periodo de detalle; el resto, conteo por tipo (js/ficha.js: agruparConducta).
function agruparConductaServidor(registros, periodos, idxDetalle) {
  const detalle = [];
  const resumen = periodos.map(b => ({ idPeriodo: b.idPeriodo, periodo: b.periodo, total: 0, porTipo: {} }));
  let fuera = 0;
  registros.forEach(c => {
    const i = periodos.findIndex(b => b.fechaInicio && b.fechaFin && c.FECHA >= b.fechaInicio && c.FECHA <= b.fechaFin);
    if (i < 0) { fuera++; return; }
    if (i === idxDetalle) { detalle.push(c); return; }
    resumen[i].total++;
    resumen[i].porTipo[c.TIPO] = (resumen[i].porTipo[c.TIPO] || 0) + 1;
  });
  detalle.sort((a, b) => String(b.FECHA).localeCompare(String(a.FECHA)));
  const porPeriodo = resumen
    .filter((r, i) => i !== idxDetalle && r.total > 0)
    .map(r => ({
      idPeriodo: r.idPeriodo, periodo: r.periodo, total: r.total,
      tipos: Object.keys(r.porTipo).map(t => ({ tipo: t, n: r.porTipo[t] }))
    }));
  return { detalle: detalle, porPeriodo: porPeriodo, fuera: fuera };
}

function construirFichaServidor(ss, est) {
  const cursos = leerTablaCompleta(ss, 'Cursos');
  const colegios = leerTablaCompleta(ss, 'Colegios');
  const periodos = leerTablaCompleta(ss, 'Periodos');
  const dimensiones = leerTablaCompleta(ss, 'Dimensiones');
  const actividades = leerTablaCompleta(ss, 'Actividades');
  const calificaciones = leerTablaCompleta(ss, 'Calificaciones');
  const asistencia = leerTablaCompleta(ss, 'Asistencia');
  const comportamiento = leerTablaCompleta(ss, 'Comportamiento');

  const curso = cursos.find(c => c.ID_CURSO === est.ID_CURSO);
  if (!curso) return { ok: false, error: 'El curso asignado al estudiante no existe.' };

  const colegio = colegios.find(c => c.ID_COLEGIO === curso.ID_COLEGIO);
  const periodosCol = periodos.filter(p => p.ID_COLEGIO === curso.ID_COLEGIO);
  const dimsCol = dimensiones
    .filter(d => d.ID_COLEGIO === curso.ID_COLEGIO)
    .sort((a, b) => Number(a.ORDEN) - Number(b.ORDEN));

  const hoy = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'America/La_Paz', 'yyyy-MM-dd');
  const mesesCortos = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const formatearCorta = (iso) => {
    const s = String(iso || '');
    if (s.length < 10) return s;
    return `${Number(s.slice(8, 10))}-${mesesCortos[Number(s.slice(5, 7)) - 1] || s.slice(5, 7)}`;
  };

  const mapaNotas = {};
  calificaciones.forEach(c => {
    if (c.NOTA !== '' && c.NOTA !== null && !isNaN(Number(c.NOTA))) {
      mapaNotas[`${c.ID_EST}__${c.ID_ACT}`] = Number(c.NOTA);
    }
  });

  const estudiantesCurso = leerTablaCompleta(ss, 'Estudiantes')
    .filter(e => e.ID_CURSO === curso.ID_CURSO && e.ESTADO !== 'RETIRADO');

  const boletinPeriodos = periodosCol.map(per => {
    const fIni = normalizarFechaIso(per.FECHA_INICIO);
    const fFin = normalizarFechaIso(per.FECHA_FIN);
    const enDesarrollo = Boolean(fIni && fFin && hoy >= fIni && hoy <= fFin);
    const actsPer = actividades.filter(a => a.ID_CURSO === curso.ID_CURSO && a.ID_PERIODO === per.ID_PERIODO);

    let sumaRegulares = 0;
    let sumaExtrasDim = 0;

    const activas = new Set(
      actsPer
        .filter(a => estudiantesCurso.some(e => mapaNotas[`${e.ID_EST}__${a.ID_ACT}`] !== undefined))
        .map(a => a.ID_ACT)
    );

    const detalleDims = dimsCol.map(dim => {
      const actsDim = actsPer.filter(a => a.ID_DIM === dim.ID_DIM);
      const escala = dim.MODO_EVALUACION === 'PONDERADO_100' ? 100 : Number(dim.PUNTAJE_MAX);

      const actividadesLista = actsDim.map(a => {
        const val = mapaNotas[`${est.ID_EST}__${a.ID_ACT}`];
        return {
          titulo: String(a.TITULO || '').trim().toUpperCase(),
          nota: val !== undefined ? Number(val) : null,
          max: escala
        };
      });

      const actsEvaluadas = actsDim.filter(a => activas.has(a.ID_ACT));
      let notaDim = 0;
      if (actsEvaluadas.length > 0) {
        const suma = actsEvaluadas.reduce((acc, a) => {
          const v = mapaNotas[`${est.ID_EST}__${a.ID_ACT}`];
          return acc + (v !== undefined ? v : 0);
        }, 0);
        const prom = suma / actsEvaluadas.length;
        notaDim = dim.MODO_EVALUACION === 'PONDERADO_100'
          ? Math.round((prom * Number(dim.PUNTAJE_MAX)) / 100)
          : Math.round(prom);
      }

      if (dim.ES_EXTRACURRICULAR === 'SI') sumaExtrasDim += notaDim;
      else sumaRegulares += notaDim;

      return {
        nombre: String(dim.NOMBRE || '').trim().toUpperCase(),
        puntajeMax: Number(dim.PUNTAJE_MAX),
        nota: notaDim,
        extra: dim.ES_EXTRACURRICULAR === 'SI',
        actividades: actividadesLista
      };
    });

    const actsExtraCurso = actsPer.filter(a => a.ID_DIM === 'EXTRA_CURSO');
    let extraCurso = 0;
    const actividadesExtra = [];

    actsExtraCurso.forEach(a => {
      const val = mapaNotas[`${est.ID_EST}__${a.ID_ACT}`];
      if (val === undefined) return;
      if (activas.has(a.ID_ACT)) extraCurso += Math.round(Number(val));
      if (val > 0) {
        actividadesExtra.push({
          titulo: String(a.TITULO || '').trim().toUpperCase(),
          nota: Number(val)
        });
      }
    });

    const totalExtra = sumaExtrasDim + extraCurso;
    const notaFinal = Math.min(100, Math.round(sumaRegulares + totalExtra));

    const ap = calcularAsistenciaPeriodoServidor(asistencia, curso.ID_CURSO, est.ID_EST, fIni, fFin);

    return {
      idPeriodo: per.ID_PERIODO,
      periodo: String(per.NOMBRE || '').trim().toUpperCase(),
      fechaInicio: fIni,
      fechaFin: fFin,
      enDesarrollo: enDesarrollo,
      dimensiones: detalleDims,
      actividadesExtra: actividadesExtra,
      extracurricular: totalExtra,
      notaFinal: notaFinal,
      conDatos: activas.size > 0,
      asistenciaPeriodo: {
        totalDias: ap.totalDias,
        p: ap.p,
        f: ap.f,
        r: ap.r,
        l: ap.l,
        sinRegistro: ap.sinRegistro,
        pct: ap.pct,
        fechas: ap.fechas.map(x => ({ fechaIso: x.fecha, fechaCorta: formatearCorta(x.fecha), estado: x.estado }))
      }
    };
  });

  const promedioAnual = promedioAnualDesdePeriodos(
    boletinPeriodos.map(b => ({ nota: b.notaFinal, conDatos: b.conDatos }))
  );

  // Asistencia anual = suma de los periodos (misma base que las filas por periodo).
  let p = 0, f = 0, r = 0, l = 0, totalDias = 0;
  boletinPeriodos.forEach(b => {
    p += b.asistenciaPeriodo.p; f += b.asistenciaPeriodo.f; r += b.asistenciaPeriodo.r; l += b.asistenciaPeriodo.l;
    totalDias += b.asistenciaPeriodo.totalDias;
  });
  const pctAsistencia = totalDias > 0 ? Math.round(((p + r + l) / totalDias) * 100) : 100;

  const configPortal = leerConfigPortal();
  const compEst = (!configPortal.mostrarConducta ? [] : comportamiento)
    .filter(c => c.ID_EST === est.ID_EST && c.ID_CURSO === curso.ID_CURSO)
    .map(c => ({ ...c, FECHA: normalizarFechaIso(c.FECHA) }))
    .sort((a, b) => String(b.FECHA).localeCompare(String(a.FECHA)));

  const periodoActivo = boletinPeriodos.find(b => b.enDesarrollo);

  // Las familias reciben el DETALLE solo del periodo en desarrollo (o el último iniciado); de los demás,
  // únicamente promedios, porcentajes y totales. Se recorta aquí, en el servidor: no solo se oculta en pantalla.
  const idxDetalle = indicePeriodoDetalleServidor(boletinPeriodos, hoy);
  const periodosFamilia = boletinPeriodos.map((b, i) => {
    const esDetalle = i === idxDetalle;
    return Object.assign({}, b, {
      detalle: esDetalle,
      dimensiones: b.dimensiones.map(d => Object.assign({}, d, { actividades: esDetalle ? d.actividades : [] })),
      actividadesExtra: esDetalle ? b.actividadesExtra : [],
      asistenciaPeriodo: Object.assign({}, b.asistenciaPeriodo, { fechas: esDetalle ? b.asistenciaPeriodo.fechas : [] })
    });
  });
  const conducta = configPortal.mostrarConducta ? agruparConductaServidor(compEst, boletinPeriodos, idxDetalle) : null;

  return {
    ok: true,
    ficha: {
      colegio: colegio ? `${String(colegio.NOMBRE).toUpperCase()} (${colegio.GESTION})` : '',
      colegioNombre: colegio ? String(colegio.NOMBRE).toUpperCase() : '',
      gestion: colegio ? String(colegio.GESTION || '') : '',
      curso: `${String(curso.CURSO).toUpperCase()} — ${String(curso.AREA).toUpperCase()}`,
      cursoNombre: String(curso.CURSO).toUpperCase(),
      areaNombre: String(curso.AREA).toUpperCase(),
      estudiante: String(est.APELLIDOS_NOMBRES).toUpperCase(),
      ci: String(est.CI || '').trim() || 'S/N',
      periodoEnDesarrollo: periodoActivo ? periodoActivo.periodo : null,
      boletinPeriodos: periodosFamilia,
      promedioAnual: promedioAnual,
      asistencia: { totalDias: totalDias, p: p, f: f, r: r, l: l, pctAsistencia: pctAsistencia },
      comportamiento: conducta ? conducta.detalle : [],
      resumenConducta: conducta ? { porPeriodo: conducta.porPeriodo, fuera: conducta.fuera } : null,
      conductaOculta: !configPortal.mostrarConducta
    }
  };
}

function generarCodigoInforme() {
  const hex = Utilities.getUuid().replace(/-/g, '').toUpperCase();
  return 'CP-' + hex.match(/.{4}/g).join('-');
}
function formatoCodigoInforme(cod) {
  return /^CP-(?:[0-9A-F]{4}-){2}[0-9A-F]{4}$/.test(cod) ||
    /^CP-(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/.test(cod);
}
function sanearSnapshot(s) {
  const txt = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 120);
  return {
    u: txt(s.u), g: txt(s.g, 20), e: txt(s.e), i: txt(s.i, 30), r: txt(s.r), d: txt(s.d),
    p: Number(s.p) || 0,
    s: (Array.isArray(s.s) ? s.s.slice(0, 12) : []).map(it => [txt(it[0], 60), Number(it[1]) || 0, it[2] ? 1 : 0, txt(it[3], 10)]),
    m: ''
  };
}
function emitirInforme(params, esDocente) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  asegurarHojasYCabeceras(ss);
  const props = PropertiesService.getScriptProperties();
  let est;
  if (esDocente) {
    est = leerTablaCompleta(ss, 'Estudiantes').find(e => String(e.ID_EST) === String(params.idEst || ''));
    if (!est) return { ok: false, error: 'Estudiante inexistente.' };
  } else {
    const b = buscarEstudiantePortal(ss, params);
    if (!b.ok) return b;
    est = b.est;
  }
  const r = construirFichaServidor(ss, est);
  if (!r.ok) return r;
  const f = r.ficha;
  const snapshot = sanearSnapshot({
    u: f.colegioNombre, g: f.gestion, e: f.estudiante, i: f.ci,
    r: f.cursoNombre + ' (' + f.areaNombre + ')',
    d: props.getProperty('NOMBRE_DOCENTE') || '',
    p: f.promedioAnual,
    s: (f.boletinPeriodos || []).map(bp => [bp.periodo, bp.notaFinal, bp.enDesarrollo ? 1 : 0, bp.asistenciaPeriodo ? bp.asistenciaPeriodo.pct + '%' : ''])
  });
  // El QR certifica únicamente lo que coincide con la nube; jamás una nota aportada por el cliente.
  if (params.snapshot) {
    const pedido = sanearSnapshot(params.snapshot);
    const comparable = x => JSON.stringify([x.u.toUpperCase(),x.g,x.e.toUpperCase(),x.i,x.r.toUpperCase(),x.p,x.s]);
    if (comparable(pedido) !== comparable(snapshot)) return { ok: false, error: 'El informe local no coincide con los datos en la nube. Sincronice antes de emitir el QR.' };
    if (esDocente && pedido.d) {
      snapshot.d = pedido.d;
      props.setProperty('NOMBRE_DOCENTE', pedido.d);
    }
  } else if (esDocente) {
    return { ok: false, error: 'Se requiere comprobar el resumen local antes de emitir el informe.' };
  }
  const emitido = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'America/La_Paz', 'dd/MM/yyyy HH:mm');
  snapshot.m = emitido;
  const cod = generarCodigoInforme();
  const hoja = obtenerHojaReal(ss, 'Informes');
  const headers = cabecerasReales(hoja, 'Informes');
  hoja.appendRow(armarFila(headers, ESTRUCTURA_HOJAS.Informes.cols, { COD: cod, ID_EST: est.ID_EST, EMITIDO: emitido, SNAPSHOT_JSON: JSON.stringify(snapshot), REVOCADO: '' }, null));
  registrarEventoSeguridad('INFORME_EMITIDO', String(est.ID_EST));
  return { ok: true, cod, emitido };
}
function verificarInforme(params) {
  const cod = String(params.cod || '').trim().toUpperCase();
  const cache = CacheService.getScriptCache();
  const fallos = Number(cache.get('fallos_verificar') || 0);
  if (fallos >= 30) return { ok: false, error: 'Demasiadas consultas. Intente nuevamente en unos minutos.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (formatoCodigoInforme(cod)) {
    const r = leerTablaCompleta(ss, 'Informes').find(f => String(f.COD).toUpperCase() === cod);
    if (r) {
      if (r.REVOCADO) return { ok: false, revocado: true, error: 'Este informe fue revocado por el docente.' };
      try { if (!JSON.parse(r.SNAPSHOT_JSON)) throw new Error('Registro inválido'); } catch { return {ok:false,error:'Registro no verificable.'}; }
      // La verificación pública NO devuelve nombre, CI, curso, notas o asistencia.
      return { ok: true, datos: { emitido: String(r.EMITIDO || ''), estado: 'VIGENTE', alcance: 'REGISTRO_DE_EMISION' } };
    }
  }
  cache.put('fallos_verificar', String(fallos + 1), BLOQUEO_SEG);
  return { ok: false, error: 'Código no correspondiente a un informe vigente.' };
}
function consultarInformeDocente(ss, params) {
  const cod = String(params.cod || '').trim().toUpperCase();
  if (!formatoCodigoInforme(cod)) return { ok:false, error:'Código inválido.' };
  const r = leerTablaCompleta(ss, 'Informes').find(f => String(f.COD).toUpperCase() === cod);
  if (!r) return { ok:false, error:'Informe inexistente.' };
  try {
    const datos = JSON.parse(r.SNAPSHOT_JSON);
    registrarEventoSeguridad('INFORME_CONSULTADO_DOCENTE', String(r.ID_EST));
    return { ok:true, datos, emitido:r.EMITIDO, revocado:Boolean(r.REVOCADO), historico:cod.length === 17 };
  } catch { return { ok:false, error:'Registro no verificable.' }; }
}
function revocarInforme(ss, params) {
  const cod = String(params.cod || '').trim().toUpperCase();
  if (!formatoCodigoInforme(cod)) return { ok: false, error: 'Código inválido.' };
  const r = leerTablaCompleta(ss, 'Informes').find(f => String(f.COD).toUpperCase() === cod);
  if (!r) return { ok: false, error: 'Informe inexistente.' };
  upsertFila(ss, 'Informes', 'COD', { ...r, REVOCADO: new Date().toISOString() });
  registrarEventoSeguridad('INFORME_REVOCADO', String(r.ID_EST));
  return { ok: true };
}

function borrarFilasSi(ss, clave, pred) {
  const hoja = obtenerHojaReal(ss, clave);
  if (!hoja) return 0;
  const headers = cabecerasReales(hoja, clave);
  const lastRow = hoja.getLastRow();
  if (lastRow < 2) return 0;
  const datos = hoja.getRange(2, 1, lastRow - 1, headers.length).getValues();
  const conservar = datos.filter(r => {
    const o = {};
    headers.forEach((h, i) => { o[h] = r[i]; });
    return !pred(o);
  });
  const borradas = datos.length - conservar.length;
  if (borradas > 0) reescribirTabla(hoja, conservar, headers.length, lastRow);
  return borradas;
}

function eliminarConCascada(ss, tipo, ids) {
  const lista = (ids || []).map(v => String(v === undefined || v === null ? '' : v).trim()).filter(Boolean);
  if (!lista.length) return { ok: true, borrados: 0 };
  const setIds = new Set(lista);
  const t = k => leerTablaCompleta(ss, k);
  const en = (set, v) => set.has(String(v).trim());

  const cursos = new Set(), periodos = new Set(), dims = new Set(), estudiantes = new Set();
  const acts = new Set(), grupos = new Set(), subs = new Set(), areasAsesor = new Set();
  const colegios = new Set();

  if (tipo === 'colegio') {
    lista.forEach(id => colegios.add(id));
    t('Cursos').filter(c => en(colegios, c.ID_COLEGIO)).forEach(c => cursos.add(String(c.ID_CURSO).trim()));
    t('Periodos').filter(p => en(colegios, p.ID_COLEGIO)).forEach(p => periodos.add(String(p.ID_PERIODO).trim()));
    t('Dimensiones').filter(d => en(colegios, d.ID_COLEGIO)).forEach(d => dims.add(String(d.ID_DIM).trim()));
  } else if (tipo === 'curso') {
    lista.forEach(id => cursos.add(id));
  } else if (tipo === 'periodo') {
    lista.forEach(id => periodos.add(id));
  } else if (tipo === 'dimension') {
    lista.forEach(id => dims.add(id));
  } else if (tipo === 'estudiante') {
    lista.forEach(id => estudiantes.add(id));
  } else {
    return { ok: false, error: 'Tipo de eliminación no reconocido.' };
  }

  t('Estudiantes').filter(e => en(cursos, e.ID_CURSO)).forEach(e => estudiantes.add(String(e.ID_EST).trim()));
  t('Actividades')
    .filter(a => en(cursos, a.ID_CURSO) || en(periodos, a.ID_PERIODO) || en(dims, a.ID_DIM))
    .forEach(a => acts.add(String(a.ID_ACT).trim()));
  t('AuxGrupos')
    .filter(g => en(cursos, g.ID_CURSO) || en(periodos, g.ID_PERIODO))
    .forEach(g => {
      grupos.add(String(g.ID_GRUPO).trim());
      try {
        JSON.parse(g.SUBCRITERIOS_JSON || '[]').forEach(sc => { if (sc && sc.id) subs.add(String(sc.id).trim()); });
      } catch (err) { /* JSON dañado */ }
    });
  t('AsesorAreas')
    .filter(a => en(cursos, a.ID_CURSO))
    .forEach(a => areasAsesor.add(String(a.ID_AREA_ASESOR).trim()));

  let borrados = 0;
  borrados += borrarFilasSi(ss, 'Calificaciones', r => en(estudiantes, r.ID_EST) || en(acts, r.ID_ACT));
  borrados += borrarFilasSi(ss, 'AuxNotas', r => en(estudiantes, r.ID_EST) || en(subs, r.ID_SUB));
  borrados += borrarFilasSi(ss, 'AsesorNotas', r => en(estudiantes, r.ID_EST) || en(areasAsesor, r.ID_AREA_ASESOR));
  borrados += borrarFilasSi(ss, 'AsesorAreas', r => en(areasAsesor, r.ID_AREA_ASESOR));
  borrados += borrarFilasSi(ss, 'Asistencia', r => en(estudiantes, r.ID_EST) || en(cursos, r.ID_CURSO));
  borrados += borrarFilasSi(ss, 'Comportamiento', r => en(estudiantes, r.ID_EST) || en(cursos, r.ID_CURSO));
  borrados += borrarFilasSi(ss, 'AuxGrupos', r => en(grupos, r.ID_GRUPO));
  borrados += borrarFilasSi(ss, 'Actividades', r => en(acts, r.ID_ACT));
  borrados += borrarFilasSi(ss, 'AccesosFamilia', r => en(estudiantes, r.ID_EST));
  borrados += borrarFilasSi(ss, 'Estudiantes', r => en(estudiantes, r.ID_EST));
  if (tipo === 'colegio' || tipo === 'curso') {
    borrados += borrarFilasSi(ss, 'Cursos', r => en(cursos, r.ID_CURSO));
  }
  if (tipo === 'colegio' || tipo === 'periodo') {
    borrados += borrarFilasSi(ss, 'Periodos', r => en(periodos, r.ID_PERIODO));
  }
  if (tipo === 'colegio' || tipo === 'dimension') {
    borrados += borrarFilasSi(ss, 'Dimensiones', r => en(dims, r.ID_DIM));
  }
  if (tipo === 'colegio') {
    borrados += borrarFilasSi(ss, 'Colegios', r => en(setIds, r.ID_COLEGIO));
  }
  return { ok: true, borrados: borrados };
}

const CARPETA_RESPALDOS = 'Respaldos Cuaderno Pedagógico';
const RESPALDOS_A_CONSERVAR = 8;

function obtenerCarpetaRespaldos() {
  const it = DriveApp.getFoldersByName(CARPETA_RESPALDOS);
  return it.hasNext() ? it.next() : DriveApp.createFolder(CARPETA_RESPALDOS);
}

function crearRespaldoDrive(automatico, previoARestaurar) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = Session.getScriptTimeZone() || 'America/La_Paz';
  const marca = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HHmm');
  const prefijo = automatico ? 'Respaldo Cuaderno (auto) '
    : (previoARestaurar ? 'Respaldo Cuaderno (previo a restaurar) ' : 'Respaldo Cuaderno ');
  const copia = DriveApp.getFileById(ss.getId()).makeCopy(prefijo + marca, obtenerCarpetaRespaldos());

  if (automatico) {
    const viejos = [];
    const it = obtenerCarpetaRespaldos().getFiles();
    while (it.hasNext()) {
      const f = it.next();
      if (f.getName().indexOf('Respaldo Cuaderno (auto) ') === 0) viejos.push(f);
    }
    viejos.sort((a, b) => b.getDateCreated() - a.getDateCreated());
    viejos.slice(RESPALDOS_A_CONSERVAR).forEach(f => f.setTrashed(true));
  }
  return { ok: true, nombre: copia.getName(), url: copia.getUrl() };
}

function respaldoAutomatico() {
  crearRespaldoDrive(true);
}

function instalarRespaldoAutomatico() {
  ScriptApp.getProjectTriggers()
    .filter(tr => tr.getHandlerFunction() === 'respaldoAutomatico')
    .forEach(tr => ScriptApp.deleteTrigger(tr));
  ScriptApp.newTrigger('respaldoAutomatico').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).create();
}

// ============================================================================
// RESTAURAR RESPALDO (JSON descargado desde la app): reemplaza TODOS los datos del Sheet.
// Seguridad: valida todo antes de tocar nada y crea una copia previa en Drive; si la
// copia falla, NO restaura. (Los códigos de informes/QR emitidos no se tocan.)
// ============================================================================
const TABLAS_RESPALDO = {
  colegios: 'Colegios', periodos: 'Periodos', dimensiones: 'Dimensiones', cursos: 'Cursos',
  estudiantes: 'Estudiantes', actividades: 'Actividades', calificaciones: 'Calificaciones',
  asistencia: 'Asistencia', comportamiento: 'Comportamiento', auxGrupos: 'AuxGrupos',
  auxNotas: 'AuxNotas', asesorAreas: 'AsesorAreas', asesorNotas: 'AsesorNotas'
};
const TABLAS_RESPALDO_OBLIGATORIAS = [
  'colegios', 'periodos', 'dimensiones', 'cursos', 'estudiantes',
  'actividades', 'calificaciones', 'asistencia', 'comportamiento'
];
// Campos obligatorios por tabla y combinación que identifica una fila.
// En las tablas con "unificar" (notas, asistencia) un registro repetido se unifica quedándose con el
// último (igual que al guardar desde la app); en las demás, un repetido es ambiguo y se rechaza.
const REGLAS_RESPALDO = {
  Colegios: { req: ['ID_COLEGIO'], clave: ['ID_COLEGIO'] },
  Periodos: { req: ['ID_PERIODO', 'ID_COLEGIO'], clave: ['ID_PERIODO'] },
  Dimensiones: { req: ['ID_DIM', 'ID_COLEGIO'], clave: ['ID_DIM'] },
  Cursos: { req: ['ID_CURSO', 'ID_COLEGIO'], clave: ['ID_CURSO'] },
  Estudiantes: { req: ['ID_EST', 'ID_CURSO'], clave: ['ID_EST'] },
  Actividades: { req: ['ID_ACT', 'ID_CURSO', 'ID_PERIODO', 'ID_DIM'], clave: ['ID_ACT'] },
  Calificaciones: { req: ['ID_EST', 'ID_ACT'], clave: ['ID_EST', 'ID_ACT'], unificar: true },
  Asistencia: { req: ['ID_EST', 'ID_CURSO', 'FECHA'], clave: ['ID_EST', 'ID_CURSO', 'FECHA'], unificar: true },
  Comportamiento: { req: ['ID_COMP', 'ID_EST', 'ID_CURSO'], clave: ['ID_COMP'] },
  AuxGrupos: { req: ['ID_GRUPO', 'ID_CURSO'], clave: ['ID_GRUPO'] },
  AuxNotas: { req: ['ID_EST', 'ID_SUB'], clave: ['ID_EST', 'ID_SUB'], unificar: true },
  AsesorAreas: { req: ['ID_AREA_ASESOR', 'ID_CURSO'], clave: ['ID_AREA_ASESOR'] },
  AsesorNotas: { req: ['ID_EST', 'ID_AREA_ASESOR'], clave: ['ID_EST', 'ID_AREA_ASESOR'], unificar: true }
};
const MAX_FILAS_RESPALDO = 50000;

// Devuelve { ok, filas: {Clave: [obj]}, descartados: {Clave: n} } o { ok:false, error }.
function validarRespaldo(db) {
  if (!db || typeof db !== 'object' || Array.isArray(db)) {
    return { ok: false, error: 'El respaldo no tiene el formato esperado.' };
  }
  for (const k of TABLAS_RESPALDO_OBLIGATORIAS) {
    if (!Array.isArray(db[k])) return { ok: false, error: `El respaldo no contiene la tabla "${k}".` };
  }

  const filas = {};
  const unificados = {};
  for (const k of Object.keys(TABLAS_RESPALDO)) {
    const clave = TABLAS_RESPALDO[k];
    const lista = db[k] === undefined ? [] : db[k];
    if (!Array.isArray(lista)) return { ok: false, error: `La tabla "${k}" del respaldo es inválida.` };
    if (lista.length > MAX_FILAS_RESPALDO) return { ok: false, error: `La tabla "${k}" tiene demasiadas filas.` };

    const regla = REGLAS_RESPALDO[clave];
    const vistos = new Set();
    const limpias = [];
    const porClave = new Map();
    for (let i = 0; i < lista.length; i++) {
      const fila = lista[i];
      if (!fila || typeof fila !== 'object' || Array.isArray(fila)) {
        return { ok: false, error: `Fila ${i + 1} de "${k}" inválida.` };
      }
      for (const campo of regla.req) {
        const v = fila[campo];
        if (v === undefined || v === null || String(v).trim() === '') {
          return { ok: false, error: `Fila ${i + 1} de "${k}": falta ${campo}.` };
        }
      }
      const id = regla.clave.map(c => String(fila[c]).trim()).join('||');
      if (regla.unificar) {
        porClave.set(id, fila); // gana el último registro
        continue;
      }
      if (vistos.has(id)) return { ok: false, error: `"${k}" tiene un registro repetido (${id.replace(/\|\|/g, ' / ')}).` };
      vistos.add(id);
      limpias.push(fila);
    }
    if (regla.unificar) {
      const unicas = Array.from(porClave.values());
      if (unicas.length !== lista.length) unificados[clave] = lista.length - unicas.length;
      filas[clave] = unicas;
    } else {
      filas[clave] = limpias;
    }
  }

  // Descarta registros "huérfanos" (hijos cuyo padre ya no existe: restos de borrados antiguos).
  const ids = (clave, campo) => new Set(filas[clave].map(f => String(f[campo]).trim()));
  const est = ids('Estudiantes', 'ID_EST');
  const cursos = ids('Cursos', 'ID_CURSO');
  const acts = ids('Actividades', 'ID_ACT');
  const areas = ids('AsesorAreas', 'ID_AREA_ASESOR');
  const subs = new Set();
  filas.AuxGrupos.forEach(g => {
    try { JSON.parse(g.SUBCRITERIOS_JSON || '[]').forEach(sc => { if (sc && sc.id) subs.add(String(sc.id).trim()); }); } catch (err) { /* ignorar */ }
  });
  const t = v => String(v).trim();
  const descartados = {};
  const filtrar = (clave, pred) => {
    const antes = filas[clave].length;
    filas[clave] = filas[clave].filter(pred);
    if (antes !== filas[clave].length) descartados[clave] = antes - filas[clave].length;
  };
  filtrar('Calificaciones', f => est.has(t(f.ID_EST)) && acts.has(t(f.ID_ACT)));
  filtrar('Asistencia', f => est.has(t(f.ID_EST)) && cursos.has(t(f.ID_CURSO)));
  filtrar('Comportamiento', f => est.has(t(f.ID_EST)) && cursos.has(t(f.ID_CURSO)));
  filtrar('AuxNotas', f => est.has(t(f.ID_EST)) && subs.has(t(f.ID_SUB)));
  filtrar('AsesorNotas', f => est.has(t(f.ID_EST)) && areas.has(t(f.ID_AREA_ASESOR)));

  return { ok: true, filas: filas, descartados: descartados, unificados: unificados };
}

function restaurarRespaldo(ss, params) {
  const v = validarRespaldo(params.db);
  if (!v.ok) return { ok: false, error: v.error + ' No se restauró nada.' };

  let copia;
  try {
    copia = crearRespaldoDrive(false, true);
  } catch (err) {
    return {
      ok: false,
      error: 'No se pudo crear la copia de seguridad previa en Drive (' + (err.message || err) + '). No se restauró nada.'
    };
  }

  const restaurado = {};
  Object.keys(v.filas).forEach(clave => {
    const hoja = obtenerHojaReal(ss, clave);
    const esperadas = ESTRUCTURA_HOJAS[clave].cols;
    const headers = cabecerasReales(hoja, clave);
    const matriz = v.filas[clave].map(o => headers.map(h => {
      if (esperadas.indexOf(h) === -1) return '';
      const val = o[h];
      return (val !== undefined && val !== null) ? val : '';
    }));
    reescribirTabla(hoja, matriz, headers.length, hoja.getLastRow());
    restaurado[clave] = matriz.length;
  });

  return { ok: true, restaurado: restaurado, descartados: v.descartados, unificados: v.unificados, copiaPrevia: { nombre: copia.nombre, url: copia.url } };
}

// ============================================================================
// LIMPIEZA: unifica registros repetidos (notas, asistencia, notas auxiliares y de asesoría)
// directamente en el Sheet, dejando el último de cada grupo. Ejecutar manualmente desde el
// editor de Apps Script (función limpiarDuplicados) o como parte de un mantenimiento.
// ============================================================================
function unificarDuplicadosEnHojas(ss) {
  const unificados = {};
  ['Calificaciones', 'Asistencia', 'AuxNotas', 'AsesorNotas'].forEach(clave => {
    const hoja = obtenerHojaReal(ss, clave);
    if (!hoja) return;
    const headers = cabecerasReales(hoja, clave);
    const lastRow = hoja.getLastRow();
    if (lastRow < 2) return;
    const campos = REGLAS_RESPALDO[clave].clave;
    const idx = campos.map(c => headers.indexOf(c));
    const datos = hoja.getRange(2, 1, lastRow - 1, headers.length).getValues()
      .filter(r => r.some(v => v !== ''));
    const mapa = new Map();
    datos.forEach(r => {
      const k = idx.map((i, j) => (campos[j] === 'FECHA' ? normalizarFechaIso(r[i]) : String(r[i]).trim())).join('||');
      mapa.set(k, r); // gana el último
    });
    if (mapa.size < datos.length) {
      reescribirTabla(hoja, Array.from(mapa.values()), headers.length, lastRow);
      unificados[clave] = datos.length - mapa.size;
    }
  });
  return { ok: true, unificados: unificados };
}

function limpiarDuplicados() {
  const resultado = conCandado(() => unificarDuplicadosEnHojas(SpreadsheetApp.getActiveSpreadsheet()));
  Logger.log(JSON.stringify(resultado));
  return resultado;
}

function cambiarPinDocenteServidor(params) {
  const nuevoPin = String(params.nuevoPin || '').trim();
  if (!claveDocenteSegura(nuevoPin)) return { ok: false, error: 'La nueva contraseña debe tener 7 a 128 caracteres, letras y números o símbolos.' };
  const chequeo = comprobarPinConLimite(params.pinActual);
  if (!chequeo.ok) return chequeo;
  guardarCredencialDocente(nuevoPin);
  invalidarTodasLasSesiones();
  registrarEventoSeguridad('CREDENCIAL_CAMBIADA', 'DOCENTE');
  return { ok: true, token: crearSesion() };
}
function desbloquearPinDocente() {
  CacheService.getScriptCache().remove('fallos_pin_docente');
}
// Recuperación: use configurarCredencialDocente; nunca se reactiva una clave pública.
function restablecerPinPorDefecto() {
  throw new Error('Restablecimiento inseguro deshabilitado. Configure PIN_DOCENTE y ejecute configurarCredencialDocente.');
}
