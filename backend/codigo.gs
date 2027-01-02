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
    cols: ['ID_COLEGIO', 'NOMBRE', 'GESTION', 'TIPO_PERIODO', 'MANEJA_SUBAREAS']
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
    cols: ['ID_CURSO', 'ID_COLEGIO', 'CURSO', 'AREA', 'DIAS_CLASE', 'SUBAREAS_JSON']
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
    cols: ['ID_AREA_ASESOR', 'ID_CURSO', 'NOMBRE', 'SIGLA', 'ORDEN', 'SUBAREAS_JSON']
  },
  AsesorNotas: {
    prefijo: '14_ASESOR_NOTAS',
    cols: ['ID_EST', 'ID_AREA_ASESOR', 'T1', 'T2', 'T3', 'T4', 'ACTUALIZADO']
  },
  Borrados: { prefijo: '17_CONTROL_BORRADOS', cols: ['TABLA', 'CLAVE', 'ACTUALIZADO'] }
};

function doGet(e) {
  // No aceptar credenciales ni consultas de familias en URLs.
  return responderJSON({ ok: true, mensaje: 'API Cuaderno Pedagógico activa' });
}

// Cachés sólo de la ejecución actual: jamás conservar filas, nombres ni fechas entre solicitudes.
let contextoPeticionF4 = null;
function doPost(e) {
  contextoPeticionF4 = { indice:null, fechas:new Map(), zona:null };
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
      return responderJSON(conCandado(() => bloqueoRestauracion() || consultarPortalEstudiante(params)));
    }
    if (accion === 'verificarInforme') {
      return responderJSON(conCandado(() => verificarInforme(params)));
    }
    if (accion === 'emitirInforme' && params.ci) {
      return responderJSON(conCandado(() => bloqueoRestauracion() || emitirInforme(params, false)));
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
      return responderJSON(conCandado(() => {
        if (!validarSesion(tokenRecibido)) return {ok:false,sesionInvalida:true,error:'Sesión vencida.'};
        const bloqueo = bloqueoRestauracion(); if (bloqueo) return bloqueo;
        asegurarHojasYCabeceras(ss);
        return obtenerTodoElSistema(ss, params.syncDelta, params.medicionSync === true);
      }));
    }
    if (accion === 'emitirInforme') {
      return responderJSON(conCandado(() => {
        if (!validarSesion(tokenRecibido)) return {ok:false,sesionInvalida:true,error:'Sesión vencida.'};
        return bloqueoRestauracion() || emitirInforme(params, true);
      }));
    }

    return responderJSON(conCandado(() => {
      if (!validarSesion(tokenRecibido)) return {ok:false,sesionInvalida:true,error:'Sesión vencida.'};
      const bloqueo = bloqueoRestauracion(); if (bloqueo) return bloqueo;
      const rev = revisionDatos();
      if (/^(guardar|eliminar|importar|vaciar|restaurar)/.test(accion) && accion !== 'guardarConfigPortal' && String(body.revisionDatos || params.revisionDatos || '') !== rev) {
        return {ok:false, error:'La base fue restaurada en otro dispositivo. Sincronice antes de editar; conserve el cambio rechazado para revisión.', revisionObsoleta:true};
      }
      asegurarHojasYCabeceras(ss);
      return ejecutarAccionDocente(ss, accion, params);
    }));
  } catch (err) {
    console.error('Error interno:', err.message || String(err));
    return responderJSON({ ok: false, transitorio:true, error: 'Error interno del servidor. No se confirmó el guardado; reintente la sincronización.' });
  } finally {
    contextoPeticionF4 = null;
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
      return guardarEntidadValidada(ss, 'Colegios', params.payload || params);
    case 'eliminarColegio':
      return eliminarConCascada(ss, 'colegio', [params.id || params.ID_COLEGIO]);

    case 'guardarPeriodo':
      return guardarEntidadValidada(ss, 'Periodos', params.payload || params);
    case 'eliminarPeriodo':
      return eliminarConCascada(ss, 'periodo', [params.id || params.ID_PERIODO]);

    case 'guardarDimension':
      return guardarEntidadValidada(ss, 'Dimensiones', params.payload || params);
    case 'eliminarDimension':
      return eliminarConCascada(ss, 'dimension', [params.id || params.ID_DIM]);

    case 'guardarCurso':
      return guardarEntidadValidada(ss, 'Cursos', params.payload || params);
    case 'eliminarCurso':
      return eliminarConCascada(ss, 'curso', [params.id || params.ID_CURSO]);

    case 'guardarEstudiante':
      return guardarEntidadValidada(ss, 'Estudiantes', params.payload || params);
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
      return guardarEntidadValidada(ss, 'Actividades', params.payload || params);
    case 'eliminarActividad':
      return eliminarActividadYCascada(ss, params.id || params.ID_ACT);
    case 'guardarCalificacionesLote':
      return guardarCalificacionesLote(ss, params.notas || []);

    case 'guardarAuxGrupo':
      return guardarEntidadValidada(ss, 'AuxGrupos', params.payload || params);
    case 'eliminarAuxGrupo':
      return eliminarAuxGrupoYCascada(ss, params.id || params.ID_GRUPO, params.subIds || []);
    case 'guardarAuxNotasLote':
      return guardarAuxNotasLote(ss, params.notas || []);

    case 'guardarAsistenciaLote':
      return guardarAsistenciaLote(ss, params.registros || []);

    case 'guardarComportamiento':
      return guardarEntidadValidada(ss, 'Comportamiento', params.payload || params);
    case 'eliminarComportamiento':
      return eliminarFila(ss, 'Comportamiento', 'ID_COMP', params.id || params.ID_COMP);

    case 'guardarAsesorArea':
      return guardarEntidadValidada(ss, 'AsesorAreas', params.payload || params);
    case 'eliminarAsesorArea':
      eliminarFila(ss, 'AsesorNotas', 'ID_AREA_ASESOR', params.id || params.ID_AREA_ASESOR);
      eliminarFila(ss, 'AsesorAreas', 'ID_AREA_ASESOR', params.id || params.ID_AREA_ASESOR);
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
      hoja = crearHojaF4(ss, ESTRUCTURA_HOJAS.Auditoria.prefijo);
      hoja.getRange(1, 1, 1, 3).setValues([ESTRUCTURA_HOJAS.Auditoria.cols]);
      hoja.setFrozenRows(1);
    }
    hoja.appendRow([new Date().toISOString(), evento, String(referencia || '').replace(/^[=+@-]/, '_')]);
  } catch (err) { console.error('No se pudo registrar evento de seguridad.'); }
}

// Cada ejecución consulta el inventario real una sola vez por spreadsheet.
// Conserva la precedencia del nombre canónico y, después, el primer alias histórico.
function indiceHojasF4(ss) {
  if (contextoPeticionF4 && contextoPeticionF4.indice?.ss === ss) return contextoPeticionF4.indice;
  const indice={ss, entradas:ss.getSheets().map(hoja=>({hoja,nombre:hoja.getName().trim().toUpperCase()}))};
  if(contextoPeticionF4) contextoPeticionF4.indice=indice;
  return indice;
}
function crearHojaF4(ss,nombre,indice) {
  const hoja=ss.insertSheet(nombre);
  const actual=indice || (contextoPeticionF4?.indice?.ss===ss ? contextoPeticionF4.indice : null);
  if(actual) actual.entradas.push({hoja,nombre:hoja.getName().trim().toUpperCase()});
  return hoja;
}
function obtenerHojaReal(ss, clave, indice) {
  const entradas=(indice||indiceHojasF4(ss)).entradas;
  const prefijo=ESTRUCTURA_HOJAS[clave]?.prefijo;
  if(prefijo) {
    const exacta=entradas.find(e=>e.nombre===prefijo.toUpperCase());
    if(exacta) return exacta.hoja;
  }
  const objetivo=String(clave).trim().toUpperCase();
  return entradas.find(e=>e.nombre===objetivo||e.nombre.endsWith('_'+objetivo))?.hoja || null;
}
function asegurarHojasYCabeceras(ss) {
  const indice=indiceHojasF4(ss);
  Object.keys(ESTRUCTURA_HOJAS).forEach(clave => {
    const def=ESTRUCTURA_HOJAS[clave];
    let hoja=obtenerHojaReal(ss,clave,indice);
    if(!hoja) {
      hoja=crearHojaF4(ss,def.prefijo,indice);
      hoja.getRange(1,1,1,def.cols.length).setValues([def.cols]);
      hoja.setFrozenRows(1);
    } else if(hoja.getLastRow()===0) {
      hoja.getRange(1,1,1,def.cols.length).setValues([def.cols]);
      hoja.setFrozenRows(1);
    }
  });
}

function normalizarFechaIso(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    const c=contextoPeticionF4;
    if(!c) return Utilities.formatDate(val,Session.getScriptTimeZone()||'America/La_Paz','yyyy-MM-dd');
    const ms=val.getTime();
    if(c.fechas.has(ms)) return c.fechas.get(ms);
    if(c.zona===null) c.zona=Session.getScriptTimeZone()||'America/La_Paz';
    const fecha=Utilities.formatDate(val,c.zona,'yyyy-MM-dd');
    c.fechas.set(ms,fecha);
    return fecha;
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

function leerTablaCompleta(ss, clave, indice) {
  const hoja = obtenerHojaReal(ss, clave, indice);
  if (!hoja) return [];
  // getDataRange abarca el rectángulo con contenido, incluidos encabezados y columnas extra.
  const datos = hoja.getDataRange().getValues();
  if(datos.length<2 || !datos[0]?.length) return [];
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

// Sincronización F3. No se confía en marcas de última modificación: se compara
// el contenido leído, incluyendo cambios directos en la hoja y registros eliminados.
const NUM_BLOQUES_SYNC_F3=16;
function indiceBloqueSyncF3(fila,campos) {
  const clave=JSON.stringify(campos.map(c=>String(fila[c]??'').trim()));
  let hash=2166136261;
  for(let i=0;i<clave.length;i++) hash=Math.imul(hash^clave.charCodeAt(i),16777619);
  return (hash>>>0)%NUM_BLOQUES_SYNC_F3;
}
function partesSyncF3(db) {
  const partes={};
  Object.keys(TABLAS_RESPALDO).forEach(k=>{
    const cfg=CONFIG_LOTES[TABLAS_RESPALDO[k]];
    if(!cfg) {partes[k]=db[k];return;}
    for(let i=0;i<NUM_BLOQUES_SYNC_F3;i++) partes[k+':'+i]=[];
    db[k].forEach(f=>partes[k+':'+indiceBloqueSyncF3(f,cfg.claves)].push(f));
  });
  return partes;
}
function huellaSyncF3(filas) {
  const bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(filas),Utilities.Charset.UTF_8);
  return bytes.map(b=>(b&255).toString(16).padStart(2,'0')).join('');
}
function obtenerTodoElSistema(ss, solicitud, medir=false) {
  const inicio=Date.now();
  const hojas=indiceHojasF4(ss);
  const revision=revisionDatos();
  const base={
    ok:true,seguridadVersion:2,revisionDatos:revision,
    versionesBorradas:Object.fromEntries(leerTablaCompleta(ss,'Borrados',hojas).filter(r=>CONFIG_LOTES[r.TABLA]).map(r=>[r.TABLA+'|'+r.CLAVE,String(r.ACTUALIZADO)]))
  };
  // Sólo tablas pedagógicas: excluye auditoría, informes y accesos familiares.
  const db=Object.fromEntries(Object.entries(TABLAS_RESPALDO).map(([k,tabla])=>[k,leerTablaCompleta(ss,tabla,hojas)]));
  const lecturaMs=Math.max(0,Date.now()-inicio);
  const finalizar=r=>medir?{...r,medicionSync:{version:1,lecturaMs,comparacionMs:Math.max(0,Date.now()-inicio-lecturaMs)}}:r;
  if(!solicitud||solicitud.version!==1||solicitud.revision!==revision||!solicitud.huellas||typeof solicitud.huellas!=='object') return finalizar({...base,modoSync:'completa',db});
  const partes=partesSyncF3(db), claves=Object.keys(partes);
  if(Object.keys(solicitud.huellas).length!==claves.length||!claves.every(k=>typeof solicitud.huellas[k]==='string'&&/^[a-f0-9]{64}$/.test(solicitud.huellas[k]))) return finalizar({...base,modoSync:'completa',db});
  const huellas={}, cambios={}, vacia=huellaSyncF3([]);
  claves.forEach(k=>{
    const hash=partes[k].length?huellaSyncF3(partes[k]):vacia;
    huellas[k]=hash;
    if(hash!==solicitud.huellas[k]) cambios[k]=partes[k];
  });
  const incremental={...base,modoSync:'incremental',huellas,partes:cambios};
  const completa={...base,modoSync:'completa',db};
  // Con una base pequeña o muchos cambios, una fotografía completa puede ser más eficiente.
  return finalizar(JSON.stringify(incremental).length<JSON.stringify(completa).length ? incremental : completa);
}

function cabecerasReales(hoja, clave) {
  const esperadas = ESTRUCTURA_HOJAS[clave].cols;
  const lastCol = Math.max(hoja.getLastColumn(), 1);
  let headers = hoja.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim().toUpperCase());
  const faltan = esperadas.filter(c => headers.indexOf(c) === -1);
  if (faltan.length) {
    asegurarCapacidadHoja(hoja,1,headers.length+faltan.length);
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

function asegurarCapacidadHoja(hoja,filas,cols) {
  if(typeof hoja.getMaxRows==='function'&&hoja.getMaxRows()<filas) hoja.insertRowsAfter(hoja.getMaxRows(),filas-hoja.getMaxRows());
  if(typeof hoja.getMaxColumns==='function'&&hoja.getMaxColumns()<cols) hoja.insertColumnsAfter(hoja.getMaxColumns(),cols-hoja.getMaxColumns());
}
function reescribirTabla(hoja, filasFinales, numCols, lastRowAnterior) {
  if (filasFinales.length > 0) {
    asegurarCapacidadHoja(hoja,filasFinales.length+1,numCols);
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
  if (esEntidadProtegida(clave) && ids.includes(String(idBuscado).trim())) guardarMarcasBorrado(ss, [{TABLA:clave,CLAVE:String(idBuscado).trim(),ACTUALIZADO:Date.now()}]);
  for (let i = ids.length - 1; i >= 0; i--) {
    if (ids[i] === String(idBuscado).trim()) {
      hoja.deleteRow(i + 2);
    }
  }
  return { ok: true };
}

function eliminarActividadYCascada(ss, idAct) {
  eliminarFila(ss, 'Calificaciones', 'ID_ACT', idAct);
  eliminarFila(ss, 'Actividades', 'ID_ACT', idAct);
  return { ok: true };
}

function eliminarAuxGrupoYCascada(ss, idGrupo, subIds) {
  const grupo = leerTablaCompleta(ss,'AuxGrupos').find(g => String(g.ID_GRUPO).trim() === String(idGrupo).trim());
  if (!grupo) return {ok:true}; // no confiar en identificadores de subcriterios enviados por el cliente
  const subs = leerSubcriterios(grupo);
  if (!subs) return {ok:false,error:'La rúbrica tiene subcriterios dañados; revise sus datos antes de eliminarla.'};
  const ids = new Set(subs.map(sc=>String(sc.id).trim()));
  guardarMarcasBorrado(ss, Array.from(ids).map(id=>({TABLA:'Subcriterios',CLAVE:id,ACTUALIZADO:Date.now()})));
  borrarFilasSi(ss,'AuxNotas',r=>ids.has(String(r.ID_SUB).trim()));
  return eliminarFila(ss,'AuxGrupos','ID_GRUPO',idGrupo);
}

function importarEstudiantesLote(ss, params) {
  const lista = params.estudiantes || [];
  if (!Array.isArray(lista)) return {ok:false,error:'La importación debe ser una lista.'};
  const ctx = contextoIntegridad(ss);
  const vistos = new Set();
  const rudesAsesor = params.altaAsesoria === true ? indiceRudeAsesoria(ctx.tabla('Estudiantes')) : null;
  for (const est of lista) {
    const v = validarEntidad('Estudiantes',est,ctx);
    if (!v.ok) return v;
    const id = String(est.ID_EST).trim();
    if (vistos.has(id)) return {ok:false,error:'Importación: identificador de estudiante repetido.'};
    vistos.add(id);
    if (rudesAsesor && !ctx.buscar('Estudiantes',id) && !registrarRudeAsesoria(rudesAsesor,est)) {
      return errorDatos('Estudiantes','RUDE repetido en el curso. Sincronice y revise el registro existente.');
    }
  }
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
    asegurarCapacidadHoja(hoja,startRow+nuevasFilas.length-1,headers.length);
    hoja.getRange(startRow, 1, nuevasFilas.length, headers.length).setValues(nuevasFilas);
  }
  return { ok: true, insertados: lista.length };
}

function vaciarCursoEstudiantes(ss, idCurso) {
  const id = String(idCurso || '').trim();
  if (!id) return {ok:false,error:'Falta el curso.'};
  const ids = leerTablaCompleta(ss, 'Estudiantes').filter(e=>String(e.ID_CURSO).trim()===id).map(e=>e.ID_EST);
  return eliminarConCascada(ss,'estudiante',ids);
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
  if (!Array.isArray(items)) return {ok:false,error:'El lote debe ser una lista.'};
  if (!items.length) return { ok: true, versiones: {}, conflictos: [] };
  const validacion = validarLoteIntegridad(ss, clave, items);
  if (!validacion.ok) return validacion;
  items = validacion.items;
  const marcas = mapaBorrados(ss, clave);
  const bajas = [];

  const hoja = obtenerHojaReal(ss, clave);
  const headers = cabecerasReales(hoja, clave);          // agrega ACTUALIZADO si falta
  const iAct = headers.indexOf('ACTUALIZADO');
  const iClaves = cfg.claves.map(c => headers.indexOf(c));
  const iValores = cfg.valores.map(c => headers.indexOf(c));
  const lastRow = hoja.getLastRow();

  const claveDeFila = r => cfg.claves.map((c, j) => valorClave(c, r[iClaves[j]])).join('__');
  const claveDeItem = it => cfg.claves.map(c => valorClave(c, it[c])).join('__');

  const mapa = new Map(), posiciones=new Map();
  let maxVersion = 0, estructuraLimpia=true, primera=Infinity, ultima=-1;
  if (lastRow >= 2) {
    hoja.getRange(2, 1, lastRow - 1, headers.length).getValues().forEach((r,idx) => {
      if (r.every(v => v === '' || v === null)) {estructuraLimpia=false;return;}
      const k=claveDeFila(r);
      if(mapa.has(k)) estructuraLimpia=false;
      posiciones.set(k,idx);
      mapa.set(k, r);
      maxVersion = Math.max(maxVersion, Number(r[iAct]) || 0);
    });
  }

  // La versión nueva SIEMPRE es mayor que cualquiera ya guardada (aunque dos guardados caigan en el mismo milisegundo).
  marcas.forEach(v => { maxVersion = Math.max(maxVersion, Number(v) || 0); });
  const marca = Math.max(Date.now(), maxVersion + 1);
  const versiones = {};
  const conflictos = [];

  items.forEach(it => {
    const k = claveDeItem(it);
    const existente = mapa.get(k);
    const vacio = cfg.vacio(it);
    const nuevos = vacio ? null : cfg.normalizar(it);

    // Una fila borrada conserva la versión en una hoja separada, sin generar notas ficticias.
    if (existente || marcas.has(k) || (it.BASE !== undefined && textoVersion(it.BASE) !== '')) {
      const verServidor = existente ? textoVersion(existente[iAct]) : textoVersion(marcas.get(k));
      if ((it.BASE !== undefined && textoVersion(it.BASE) !== verServidor) || (!existente && marcas.has(k) && it.BASE === undefined)) {
        const igual = cfg.valores.every((c, j) => mismoValor(existente ? existente[iValores[j]] : '', nuevos ? nuevos[c] : ''));
        if (!igual) {
          const servidor = {}, cliente = {}, clavesObj = {};
          cfg.valores.forEach((c, j) => { servidor[c] = existente ? existente[iValores[j]] : ''; cliente[c] = nuevos ? nuevos[c] : ''; });
          cfg.claves.forEach(c => { clavesObj[c] = valorClave(c, it[c]); });
          conflictos.push({ tabla: clave, clave: clavesObj, servidor: servidor, cliente: cliente, actualizadoServidor: verServidor });
          versiones[k] = verServidor;
          return; // no se modifica nada de esta fila
        }
      }
    }

    if (vacio) {
      mapa.delete(k);
      if (existente) { bajas.push({TABLA:clave,CLAVE:k,ACTUALIZADO:marca}); versiones[k] = String(marca); }
      else versiones[k] = textoVersion(marcas.get(k));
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
    const pos=existente?posiciones.get(k):mapa.size;
    primera=Math.min(primera,pos);ultima=Math.max(ultima,pos);
    mapa.set(k, fila);
    versiones[k] = String(marca);
  });

  guardarMarcasBorrado(ss, bajas);
  if (bajas.length || ultima>=0) {
    const filas=Array.from(mapa.values());
    if(bajas.length || !estructuraLimpia) reescribirTabla(hoja,filas,headers.length,lastRow);
    else {
      // Una única llamada setValues, aun en pegados masivos. No se reescribe la tabla completa.
      asegurarCapacidadHoja(hoja,filas.length+1,headers.length);
      hoja.getRange(primera+2,1,ultima-primera+1,headers.length).setValues(filas.slice(primera,ultima+1));
    }
  }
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
      const escala = esModoPonderado(dim.MODO_EVALUACION) ? 100 : Number(dim.PUNTAJE_MAX);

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
        notaDim = esModoPonderado(dim.MODO_EVALUACION)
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
  const marcas = [];
  const conservar = datos.filter(r => {
    const o = {};
    headers.forEach((h, i) => { o[h] = r[i]; });
    const borrar = pred(o);
    if (borrar && esEntidadProtegida(clave)) marcas.push({TABLA:clave, CLAVE:String(o[REGLAS_RESPALDO[clave].clave[0]]).trim(), ACTUALIZADO:Date.now()});
    return !borrar;
  });
  guardarMarcasBorrado(ss, marcas);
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

  guardarMarcasBorrado(ss,Array.from(subs).map(id=>({TABLA:'Subcriterios',CLAVE:id,ACTUALIZADO:Date.now()})));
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

// ============================================================================
// FASE 2: validación de escritura y marcas persistentes de eliminación.
// ============================================================================
function revisionDatos() { return PropertiesService.getScriptProperties().getProperty('REVISION_DATOS_F2') || ''; }
function bloqueoRestauracion() {
  return PropertiesService.getScriptProperties().getProperty('RESTAURACION_EN_CURSO_F2')
    ? {ok:false,error:'Restauración incompleta o en recuperación. Consulte al propietario antes de continuar.', recuperacionPendiente:true} : null;
}
function esEntidadProtegida(tabla) {
  return REGLAS_RESPALDO[tabla] && !REGLAS_RESPALDO[tabla].unificar;
}
function mapaBorrados(ss, tabla) {
  return new Map(leerTablaCompleta(ss,'Borrados').filter(r=>r.TABLA===tabla).map(r=>[String(r.CLAVE),String(r.ACTUALIZADO)]));
}
function guardarMarcasBorrado(ss, nuevas) {
  if (!nuevas.length) return;
  const hoja=obtenerHojaReal(ss,'Borrados');
  const headers=cabecerasReales(hoja,'Borrados'), n=hoja.getLastRow();
  const iT=headers.indexOf('TABLA'), iC=headers.indexOf('CLAVE'), iV=headers.indexOf('ACTUALIZADO');
  const filas=n>1 ? hoja.getRange(2,1,n-1,headers.length).getValues() : [];
  const mapa=new Map(filas.filter(r=>r[iT]&&r[iC]).map(r=>[String(r[iT])+'|'+String(r[iC]),r]));
  nuevas.forEach(o=>{
    const k=o.TABLA+'|'+o.CLAVE, anterior=mapa.get(k);
    const fila=anterior ? anterior.slice() : headers.map(()=>'');
    fila[iT]=o.TABLA; fila[iC]=o.CLAVE; fila[iV]=Math.max(Number(o.ACTUALIZADO)||Date.now(), Number(fila[iV])||0);
    mapa.set(k,fila);
  });
  reescribirTabla(hoja,Array.from(mapa.values()),headers.length,n);
}
function idValido(v) {
  return (typeof v==='string'||typeof v==='number') && String(v).trim().length>0 && String(v).trim().length<=200 && !/[|\r\n]|__|^\s*=/.test(String(v));
}
function fechaEstricta(v) {
  const raw=String(v??'').trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(raw)&&!/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(raw)) return '';
  const s=normalizarFechaIso(raw);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d=new Date(s+'T12:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0,10)===s ? s : '';
}
function esVacio(v) { return v===null || v===undefined || v===''; }
// El valor canónico del formulario es DIRECTO_PESO; DIRECTO y vacío provienen
// de versiones anteriores. El modo desconocido no se convierte silenciosamente.
function normalizarModoEvaluacion(valor) {
  const modo=String(valor??'').trim().toUpperCase();
  if(modo===''||modo==='DIRECTO'||modo==='DIRECTO_PESO') return 'DIRECTO_PESO';
  if(modo==='PONDERADO_100') return modo;
  return null;
}
function esModoPonderado(valor) { return normalizarModoEvaluacion(valor)==='PONDERADO_100'; }
function numeroNota(v,max) {
  if(esVacio(v)) return {ok:true,valor:''};
  if((typeof v!=='number'&&typeof v!=='string') || !/^\d+(\.\d+)?$/.test(String(v).trim().replace(',','.'))) return {ok:false};
  const n=Number(String(v).trim().replace(',','.'));
  return Number.isFinite(n)&&n>=0&&n<=max ? {ok:true,valor:n} : {ok:false};
}
function leerSubcriterios(grupo) {
  try {
    const subs=JSON.parse(grupo.SUBCRITERIOS_JSON || '[]');
    if(!Array.isArray(subs) || subs.some(s=>!s||typeof s!=='object'||!idValido(s.id))) return null;
    if(new Set(subs.map(s=>String(s.id).trim())).size!==subs.length) return null;
    return subs;
  } catch (_) {return null;}
}
function contextoIntegridad(ss, filas) {
  const tablas=new Map(), mapas=new Map(), bajas=new Map(), hojas=ss?indiceHojasF4(ss):null;
  const tabla=k=>{if(!tablas.has(k)) tablas.set(k,filas ? filas[k]||[] : leerTablaCompleta(ss,k,hojas)); return tablas.get(k);};
  const buscar=(k,id)=>{
    if(!mapas.has(k)) mapas.set(k,new Map(tabla(k).map(r=>[String(r[REGLAS_RESPALDO[k].clave[0]]).trim(),r])));
    return mapas.get(k).get(String(id).trim());
  };
  let subs;
  return {tabla,buscar,sub:id=>{
    if(!subs) {
      subs=new Map();
      tabla('AuxGrupos').forEach(g=>(leerSubcriterios(g)||[]).forEach(sc=>{
        const k=String(sc.id).trim(); subs.set(k,subs.has(k)?null:g);
      }));
    }
    return subs.get(String(id).trim());
  },borrados:k=>{if(!bajas.has(k)) bajas.set(k,ss&&!filas?mapaBorrados(ss,k):new Map());return bajas.get(k);}};
}
function errorDatos(tabla,msg) {return {ok:false,error:tabla+': '+msg};}
function validarForma(tabla,fila) {
  if(!fila || typeof fila!=='object'||Array.isArray(fila)) return errorDatos(tabla,'fila inválida.');
  const regla=REGLAS_RESPALDO[tabla];
  for(const k of regla.req) if(!idValido(fila[k])) return errorDatos(tabla,'falta '+k+' o es inválido.');
  for(const k of ESTRUCTURA_HOJAS[tabla].cols) {
    const v=fila[k];
    if(v===undefined||v===null) continue;
    if(!['number','string','boolean'].includes(typeof v)||typeof v==='number'&&!Number.isFinite(v) || typeof v==='string'&&/^\s*=/.test(v)&&k!=='SUBCRITERIOS_JSON') return errorDatos(tabla,'valor inválido en '+k+'.');
  }
  for(const k of ['FECHA','FECHA_INICIO','FECHA_FIN','FECHA_NAC']) if(!esVacio(fila[k])&&!fechaEstricta(fila[k])) return errorDatos(tabla,'fecha inválida en '+k+'.');
  return {ok:true};
}
// Fase 6A: configuraciones opcionales, compatibles con hojas y respaldos históricos.
function colegioUsaSubareas(c) { return !!c && c.MANEJA_SUBAREAS==='SI'; }
function leerSubareasConfig(valor) {
  if(valor===undefined||valor===null||valor==='') return [];
  if(typeof valor!=='string'||valor.length>10000) return null;
  let lista;
  try { lista=JSON.parse(valor); } catch { return null; }
  if(!Array.isArray(lista)||lista.length===1||lista.length>20) return null;
  const ids=new Set(), nombres=new Set(), siglas=new Set();
  const norm=v=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toUpperCase();
  for(const sub of lista) {
    if(!sub||typeof sub.id!=='string'||! /^[A-Za-z0-9_-]{1,100}$/.test(sub.id)||
       typeof sub.nombre!=='string'||typeof sub.sigla!=='string') return null;
    const nombre=sub.nombre.trim(), sigla=sub.sigla.trim(), n=norm(nombre), g=norm(sigla);
    if(!n||!g||nombre.toUpperCase().replace(/\s+/g,' ').length>80||sigla.toUpperCase().replace(/\s+/g,' ').length>10||
       /^[=+@-]/.test(nombre)||/^[=+@-]/.test(sigla)||/[\u0000-\u001f\u007f]/.test(sub.nombre+sub.sigla)||
       ids.has(sub.id)||nombres.has(n)||siglas.has(g)) return null;
    ids.add(sub.id); nombres.add(n); siglas.add(g);
  }
  return lista;
}
function validarConfigSubareas(tabla,fila,ctx,curso,previa) {
  if(tabla==='Colegios') {
    const flag=fila.MANEJA_SUBAREAS;
    if(flag!==undefined&&flag!==null&&flag!==''&&flag!=='SI'&&flag!=='NO')
      return errorDatos(tabla,'opción de subáreas inválida.');
    if(!colegioUsaSubareas(fila)&&(colegioUsaSubareas(previa)||flag==='NO')) {
      const cursos=ctx.tabla('Cursos').filter(c=>String(c.ID_COLEGIO).trim()===String(fila.ID_COLEGIO).trim());
      const ids=new Set(cursos.map(c=>String(c.ID_CURSO).trim()));
      const registros=cursos.concat(ctx.tabla('AsesorAreas').filter(a=>ids.has(String(a.ID_CURSO).trim())));
      if(registros.some(r=>{const lista=leerSubareasConfig(r.SUBAREAS_JSON);return lista===null||lista.length>0;}))
        return errorDatos(tabla,'quite primero las estructuras de subáreas configuradas.');
    }
  }
  if(tabla==='Cursos'||tabla==='AsesorAreas') {
    const subs=leerSubareasConfig(fila.SUBAREAS_JSON);
    if(subs===null) return errorDatos(tabla,'subáreas inválidas; configure ninguna o entre 2 y 20, con nombres y siglas únicos.');
    if(subs.length&&!colegioUsaSubareas(ctx.buscar('Colegios',tabla==='Cursos'?fila.ID_COLEGIO:curso.ID_COLEGIO)))
      return errorDatos(tabla,'la unidad educativa no tiene habilitadas las subáreas.');
  }
  return {ok:true};
}
function validarEntidad(tabla,fila,ctx,restaurando) {
  const forma=validarForma(tabla,fila); if(!forma.ok) return forma;
  const idCampo=REGLAS_RESPALDO[tabla].clave[0], id=String(fila[idCampo]).trim();
  const previa=restaurando?null:ctx.buscar(tabla,id);
  if(!previa&&!restaurando&&ctx.borrados(tabla).has(id)) return errorDatos(tabla,'el registro fue eliminado en otro dispositivo. Sincronice.');
  const b=ctx.buscar, igualdad=(a,b)=>String(a).trim()===String(b).trim();
  let padres=[];
  if(['Periodos','Dimensiones','Cursos'].includes(tabla)) padres=['ID_COLEGIO'];
  if(['Estudiantes','Actividades','Comportamiento','AuxGrupos','AsesorAreas'].includes(tabla)) padres=['ID_CURSO'];
  if(tabla==='Actividades') padres.push('ID_PERIODO','ID_DIM');
  if(tabla==='AuxGrupos') padres.push('ID_PERIODO');
  if(tabla==='Comportamiento') padres.push('ID_EST');
  if(previa && padres.some(k=>!igualdad(previa[k],fila[k]))) return errorDatos(tabla,'no se puede cambiar la vinculación de un registro existente; cree uno nuevo si corresponde.');
  if(padres.includes('ID_COLEGIO')&&!b('Colegios',fila.ID_COLEGIO)) return errorDatos(tabla,'unidad educativa inexistente.');
  const curso=padres.includes('ID_CURSO')?b('Cursos',fila.ID_CURSO):null;
  if(padres.includes('ID_CURSO')&&!curso) return errorDatos(tabla,'curso inexistente.');
  if(padres.includes('ID_PERIODO')) {
    const per=b('Periodos',fila.ID_PERIODO);
    if(!per||!igualdad(per.ID_COLEGIO,curso.ID_COLEGIO)) return errorDatos(tabla,'periodo inexistente o de otra unidad educativa.');
  }
  if(tabla==='Actividades'&&fila.ID_DIM!=='EXTRA_CURSO') {
    const dim=b('Dimensiones',fila.ID_DIM);
    if(!dim||!igualdad(dim.ID_COLEGIO,curso.ID_COLEGIO)) return errorDatos(tabla,'dimensión inexistente o de otra unidad educativa.');
  }
  if(tabla==='Comportamiento') {
    const est=b('Estudiantes',fila.ID_EST);
    if(!est||!igualdad(est.ID_CURSO,fila.ID_CURSO)||!fechaEstricta(fila.FECHA)) return errorDatos(tabla,'estudiante, curso o fecha inválidos.');
  }
  const configSubareas=validarConfigSubareas(tabla,fila,ctx,curso,previa); if(!configSubareas.ok) return configSubareas;
  if(tabla==='Periodos'&&(!fechaEstricta(fila.FECHA_INICIO)||!fechaEstricta(fila.FECHA_FIN)||fechaEstricta(fila.FECHA_INICIO)>fechaEstricta(fila.FECHA_FIN))) return errorDatos(tabla,'fechas del periodo inválidas.');
  if(tabla==='Dimensiones') {
    const n=numeroNota(fila.PUNTAJE_MAX,100), modo=normalizarModoEvaluacion(fila.MODO_EVALUACION);
    if(!n.ok||!n.valor||!modo) return errorDatos(tabla,'puntaje máximo o modo de evaluación inválido.');
    if(previa&&(String(previa.PUNTAJE_MAX)!==String(fila.PUNTAJE_MAX)||normalizarModoEvaluacion(previa.MODO_EVALUACION)!==modo)) {
      const limite=modo==='PONDERADO_100'?100:n.valor;
      const acts=new Set(ctx.tabla('Actividades').filter(a=>igualdad(a.ID_DIM,id)).map(a=>String(a.ID_ACT)));
      if(ctx.tabla('Calificaciones').some(r=>acts.has(String(r.ID_ACT))&&!numeroNota(r.NOTA,limite).ok)) return errorDatos(tabla,'hay notas existentes que superan el nuevo máximo; no se modificó la dimensión.');
    }
  }
  if(tabla==='AuxGrupos') {
    const subs=leerSubcriterios(fila);
    if(!subs||!['SUMA','PROMEDIO'].includes(fila.TIPO_CALCULO)) return errorDatos(tabla,'subcriterios o modo de cálculo inválidos.');
    const viejos=new Set((previa?leerSubcriterios(previa)||[]:[]).map(sc=>String(sc.id).trim()));
    const borrados=ctx.borrados('Subcriterios');
    for(const sc of subs) {
      const k=String(sc.id).trim();
      const duplicado=ctx.tabla('AuxGrupos').some(g=>!igualdad(g.ID_GRUPO,id)&&(leerSubcriterios(g)||[]).some(sub=>igualdad(sub.id,k)));
      if(!restaurando&&(duplicado||(!viejos.has(k)&&borrados.has(k)))) return errorDatos(tabla,'subcriterio duplicado o eliminado.');
    }
  }
  return {ok:true};
}
// Fase 5A: controles acotados a altas desde Asesoría, sin modificar registros anteriores.
function normalizarNombreAsesoria(v) {
  return String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toUpperCase();
}
function claveRudeAsesoria(fila) {
  const rude=String(fila.RUDE ?? '').trim().toUpperCase();
  return rude ? JSON.stringify([String(fila.ID_CURSO).trim(),rude]) : '';
}
function indiceRudeAsesoria(filas) {
  const claves=new Set();
  filas.forEach(f=>{const k=claveRudeAsesoria(f); if(k) claves.add(k);});
  return claves;
}
function registrarRudeAsesoria(claves,fila) {
  const k=claveRudeAsesoria(fila);
  if(!k) return true;
  if(claves.has(k)) return false;
  claves.add(k);
  return true;
}
function guardarEntidadValidada(ss,tabla,fila) {
  const ctx=contextoIntegridad(ss);
  const id=REGLAS_RESPALDO[tabla].clave[0], previa=ctx.buscar(tabla,fila?.[id]);
  // Las operaciones antiguas en cola no incluyen las nuevas propiedades.
  const campo=tabla==='Colegios'?'MANEJA_SUBAREAS':['Cursos','AsesorAreas'].includes(tabla)?'SUBAREAS_JSON':null;
  if(campo&&previa&&fila&&fila[campo]===undefined&&previa[campo]!==undefined) fila={...fila,[campo]:previa[campo]};
  const v=validarEntidad(tabla,fila,ctx); if(!v.ok) return v;
  if(!previa && fila.altaAsesoria === true) {
    if(tabla==='Cursos' && normalizarNombreAsesoria(fila.AREA)==='ASESORIA' &&
       ctx.tabla('Cursos').some(c=>String(c.ID_COLEGIO).trim()===String(fila.ID_COLEGIO).trim() &&
         normalizarNombreAsesoria(c.AREA)==='ASESORIA' && normalizarNombreAsesoria(c.CURSO)===normalizarNombreAsesoria(fila.CURSO))) {
      return errorDatos(tabla,'Ya existe un curso independiente de asesoría con ese nombre. Sincronice y seleccione el existente.');
    }
    if(tabla==='Estudiantes' && !registrarRudeAsesoria(indiceRudeAsesoria(ctx.tabla('Estudiantes')),fila)) {
      return errorDatos(tabla,'RUDE repetido en el curso. Sincronice y revise el registro existente.');
    }
  }
  if(tabla==='AuxGrupos'&&previa) {
    const anterior=leerSubcriterios(previa);
    if(!anterior) return errorDatos(tabla,'subcriterios anteriores dañados; revise la rúbrica.');
    const nuevos=new Set(leerSubcriterios(fila).map(sc=>String(sc.id).trim()));
    const bajas=new Set(anterior.map(sc=>String(sc.id).trim()).filter(k=>!nuevos.has(k)));
    guardarMarcasBorrado(ss,Array.from(bajas).map(k=>({TABLA:'Subcriterios',CLAVE:k,ACTUALIZADO:Date.now()})));
    borrarFilasSi(ss,'AuxNotas',r=>bajas.has(String(r.ID_SUB).trim()));
  }
  return upsertFila(ss,tabla,id,fila);
}
function hoyAsistenciaBolivia() {
  return Utilities.formatDate(new Date(), 'America/La_Paz', 'yyyy-MM-dd');
}
function validarNotaFila(tabla,it,ctx,hoyAsis) {
  const forma=validarForma(tabla,it); if(!forma.ok) return forma;
  const est=ctx.buscar('Estudiantes',it.ID_EST);
  if(!est) return errorDatos(tabla,'estudiante inexistente o eliminado.');
  let limite=100, ref;
  if(tabla==='Calificaciones') {
    ref=ctx.buscar('Actividades',it.ID_ACT);
    if(ref) {
      const curso=ctx.buscar('Cursos',ref.ID_CURSO), per=ctx.buscar('Periodos',ref.ID_PERIODO);
      if(!curso) return errorDatos(tabla,'la actividad no tiene un curso válido.');
      if(!per) return errorDatos(tabla,'el periodo de la actividad no existe.');
      if(String(per.ID_COLEGIO).trim()!==String(curso.ID_COLEGIO).trim()) return errorDatos(tabla,'el periodo pertenece a otra unidad educativa.');
    }
    if(ref&&ref.ID_DIM!=='EXTRA_CURSO') {
      const dim=ctx.buscar('Dimensiones',ref.ID_DIM);
      const curso=ctx.buscar('Cursos',ref.ID_CURSO);
      if(!dim) return errorDatos(tabla,'la dimensión de la actividad no existe.');
      if(String(dim.ID_COLEGIO).trim()!==String(curso.ID_COLEGIO).trim()) return errorDatos(tabla,'la dimensión pertenece a otra unidad educativa.');
      // Borrar una nota no requiere comprobar un rango numérico, pero sí sus referencias.
      if(!esVacio(it.NOTA)) {
        const modo=normalizarModoEvaluacion(dim.MODO_EVALUACION);
        if(modo==='DIRECTO_PESO') limite=Number(String(dim.PUNTAJE_MAX).trim().replace(',','.'));
        else if(modo!=='PONDERADO_100') return errorDatos(tabla,'modo de evaluación inválido: revise la dimensión.');
        if(!Number.isFinite(limite)||limite<=0||limite>100) return errorDatos(tabla,'límite de dimensión inválido.');
      }
    }
  } else if(tabla==='AuxNotas') ref=ctx.sub(it.ID_SUB);
  else if(tabla==='AsesorNotas') ref=ctx.buscar('AsesorAreas',it.ID_AREA_ASESOR);
  else if(tabla==='Asistencia') ref=ctx.buscar('Cursos',it.ID_CURSO);
  if(!ref||String(ref.ID_CURSO).trim()!==String(est.ID_CURSO).trim()) return errorDatos(tabla,'referencia inexistente, eliminada o de otro curso.');
  const limpio={...it};
  if(tabla==='Asistencia') {
    if(!fechaEstricta(it.FECHA)||!['','P','F','R','L'].includes(it.ESTADO)) return errorDatos(tabla,'fecha o estado de asistencia inválido.');
    limpio.FECHA=fechaEstricta(it.FECHA);
    if(it.ESTADO!=='' && limpio.FECHA>(hoyAsis||hoyAsistenciaBolivia())) return errorDatos(tabla,'no se permite registrar asistencia de una fecha futura ('+limpio.FECHA+'). Sólo se permite eliminar registros existentes.');
  } else {
    const campos=tabla==='AsesorNotas'?['T1','T2','T3','T4']:['NOTA'];
    if(!campos.some(c=>Object.prototype.hasOwnProperty.call(it,c))) return errorDatos(tabla,'falta el valor de la nota.');
    for(const c of campos) {
      const val=numeroNota(it[c],limite);
      if(!val.ok) return errorDatos(tabla,c+' debe estar entre 0 y '+limite+' (o vacío).');
      limpio[c]=val.valor;
    }
  }
  return {ok:true,item:limpio};
}
function validarLoteIntegridad(ss,tabla,items) {
  if(items.length>MAX_FILAS_RESPALDO) return errorDatos(tabla,'lote demasiado grande.');
  const ctx=contextoIntegridad(ss), resultado=[], vistos=new Set();
  const hoyAsis=tabla==='Asistencia'?hoyAsistenciaBolivia():null;
  for(let i=0;i<items.length;i++) {
    const v=validarNotaFila(tabla,items[i],ctx,hoyAsis);
    if(!v.ok) return {ok:false,error:'Fila '+(i+1)+': '+v.error};
    const k=CONFIG_LOTES[tabla].claves.map(c=>valorClave(c,v.item[c])).join('__');
    if(vistos.has(k)) return errorDatos(tabla,'registro repetido en el mismo lote.');
    vistos.add(k); resultado.push(v.item);
  }
  return {ok:true,items:resultado};
}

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
  return conCandado(()=>bloqueoRestauracion() || crearRespaldoDrive(true));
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
      const forma=validarForma(clave,fila); if(!forma.ok) return forma;
      if(clave==='Asistencia') fila.FECHA=fechaEstricta(fila.FECHA);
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

  const ctx = contextoIntegridad(null,filas);
  const descartados={};
  filas.Comportamiento=filas.Comportamiento.filter(f=>{
    if(ctx.buscar('Estudiantes',f.ID_EST)&&ctx.buscar('Cursos',f.ID_CURSO)) return true;
    descartados.Comportamiento=(descartados.Comportamiento||0)+1; return false;
  });
  for (const clave of Object.keys(filas).filter(k=>esEntidadProtegida(k))) {
    for(const fila of filas[clave]) {
      const v=validarEntidad(clave,fila,ctx,true);
      if(!v.ok) return v;
    }
  }
  // Subcriterios globalmente únicos (una nota debe identificar una sola rúbrica).
  const subs=new Set();
  for(const g of filas.AuxGrupos) for(const sc of leerSubcriterios(g)) {
    const k=String(sc.id).trim();
    if(subs.has(k)) return errorDatos('AuxGrupos','subcriterio repetido entre rúbricas.');
    subs.add(k);
  }
  const hoyAsis=hoyAsistenciaBolivia();
  const mismoCurso=(est,ref)=>est&&ref&&String(est.ID_CURSO).trim()===String(ref.ID_CURSO).trim();
  for(const clave of ['Calificaciones','Asistencia','AuxNotas','AsesorNotas']) {
    const limpias=[];
    for(const f of filas[clave]) {
      const est=ctx.buscar('Estudiantes',f.ID_EST);
      const ref=clave==='Calificaciones'?ctx.buscar('Actividades',f.ID_ACT):clave==='Asistencia'?ctx.buscar('Cursos',f.ID_CURSO):clave==='AuxNotas'?ctx.sub(f.ID_SUB):ctx.buscar('AsesorAreas',f.ID_AREA_ASESOR);
      // Compatibilidad: descartar huérfanos históricos; nunca ocultar notas de otro curso.
      if(!est||!ref) {descartados[clave]=(descartados[clave]||0)+1;continue;}
      if(!mismoCurso(est,ref)) return errorDatos(clave,'registro asociado a otro curso.');
      const v=validarNotaFila(clave,f,ctx,hoyAsis);
      if(!v.ok) return v;
      limpias.push(v.item);
    }
    filas[clave]=limpias;
  }

  return { ok: true, filas: filas, descartados: descartados, unificados: unificados };
}

function capturarHoja(hoja) {
  const nr=hoja.getLastRow(), nc=hoja.getLastColumn();
  if(!nr||!nc) return {hoja,nr,nc,valores:[]};
  const rango=hoja.getRange(1,1,nr,nc), valores=rango.getValues();
  if(typeof rango.getFormulas==='function') {
    const formulas=rango.getFormulas();
    for(let i=0;i<nr;i++) for(let j=0;j<nc;j++) {
      if(formulas[i][j]) valores[i][j]=formulas[i][j];
      else if(typeof valores[i][j]==='string'&&valores[i][j].startsWith('=')) valores[i][j]="'"+valores[i][j];
    }
  }
  return {hoja,nr,nc,valores};
}
function revertirHoja(foto) {
  const h=foto.hoja, nr=h.getLastRow(), nc=h.getLastColumn();
  if(foto.nr&&foto.nc) asegurarCapacidadHoja(h,foto.nr,foto.nc);
  if(foto.nr&&foto.nc) h.getRange(1,1,foto.nr,foto.nc).setValues(foto.valores);
  if(nr>foto.nr&&nc) h.getRange(foto.nr+1,1,nr-foto.nr,nc).clearContent();
  if(nc>foto.nc&&foto.nr) h.getRange(1,foto.nc+1,foto.nr,nc-foto.nc).clearContent();
}
function restaurarRespaldo(ss, params) {
  const v=validarRespaldo(params.db);
  if(!v.ok) return {ok:false,error:v.error+' No se restauró nada.'};
  let copia;
  try { copia=crearRespaldoDrive(false,true); }
  catch(err) {return {ok:false,error:'No se pudo crear la copia de seguridad previa en Drive. No se restauró nada.'};}
  // Prepara las fotos antes de cualquier escritura. La copia de Drive es el respaldo
  // duradero si Apps Script termina abruptamente (no hay transacciones ACID en Sheets).
  const fotos=Object.keys(v.filas).concat('AccesosFamilia').map(k=>capturarHoja(obtenerHojaReal(ss,k)));
  const props=PropertiesService.getScriptProperties(), revAnterior=revisionDatos();
  const revNueva=Utilities.getUuid();
  const ci=e=>String(e.CI||'').replace(/\s+/g,'').toUpperCase();
  const anteriores=new Map(leerTablaCompleta(ss,'Estudiantes').map(e=>[String(e.ID_EST),ci(e)]));
  const nuevos=new Map(v.filas.Estudiantes.map(e=>[String(e.ID_EST),ci(e)]));
  props.setProperty('RESTAURACION_EN_CURSO_F2',JSON.stringify({copia:copia.nombre,url:copia.url,fecha:new Date().toISOString()}));
  const restaurado={};
  try {
    Object.keys(v.filas).forEach(clave=>{
      const hoja=obtenerHojaReal(ss,clave), esperadas=ESTRUCTURA_HOJAS[clave].cols, headers=cabecerasReales(hoja,clave);
      const matriz=v.filas[clave].map(o=>headers.map(h=>esperadas.includes(h)?(o[h]??''):''));
      reescribirTabla(hoja,matriz,headers.length,hoja.getLastRow());
      restaurado[clave]=matriz.length;
    });
    // Los accesos de IDs ausentes o asociados a un CI diferente se revocan.
    const revocados=borrarFilasSi(ss,'AccesosFamilia',r=>!nuevos.has(String(r.ID_EST))||!anteriores.has(String(r.ID_EST))||nuevos.get(String(r.ID_EST))!==anteriores.get(String(r.ID_EST)));
    if(typeof SpreadsheetApp.flush==='function') SpreadsheetApp.flush();
    props.setProperty('REVISION_DATOS_F2',revNueva);
    props.deleteProperty('RESTAURACION_EN_CURSO_F2');
    return {ok:true,restaurado,descartados:v.descartados,unificados:v.unificados,revocados,revisionDatos:revNueva,copiaPrevia:{nombre:copia.nombre,url:copia.url}};
  } catch(err) {
    try {
      fotos.forEach(revertirHoja);
      if(typeof SpreadsheetApp.flush==='function') SpreadsheetApp.flush();
      if(revAnterior) props.setProperty('REVISION_DATOS_F2',revAnterior); else props.deleteProperty('REVISION_DATOS_F2');
      props.deleteProperty('RESTAURACION_EN_CURSO_F2');
      return {ok:false,error:'La restauración falló. Se revirtieron las escrituras y se conservó la copia previa en Drive.',revertido:true,copiaPrevia:{nombre:copia.nombre,url:copia.url}};
    } catch(errRollback) {
      return {ok:false,error:'Restauración interrumpida y recuperación automática incompleta. Acceso bloqueado; el propietario debe recuperar la copia previa en Drive.',recuperacionPendiente:true,copiaPrevia:{nombre:copia.nombre,url:copia.url}};
    }
  }
}
// Solo desde el editor, después de recuperar y revisar manualmente las hojas
// del respaldo previo si hubo una interrupción que impidió el rollback.
function confirmarRecuperacionRestauracion() {
  return conCandado(()=>{
    const props=PropertiesService.getScriptProperties();
    if(!props.getProperty('RESTAURACION_EN_CURSO_F2')) return {ok:false,error:'No hay una recuperación pendiente.'};
    props.setProperty('REVISION_DATOS_F2',Utilities.getUuid());
    props.deleteProperty('RESTAURACION_EN_CURSO_F2');
    return {ok:true};
  });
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
  const resultado = conCandado(() => bloqueoRestauracion() || unificarDuplicadosEnHojas(SpreadsheetApp.getActiveSpreadsheet()));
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
