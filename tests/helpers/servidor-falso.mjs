// Simulador mínimo de Google Apps Script: ejecuta backend/codigo.gs REAL con hojas,
// caché, propiedades y candado falsos. Permite probar el servidor sin tocar Google.
import vm from 'node:vm';
import fs from 'node:fs';
import crypto from 'node:crypto';

const RUTA_GS = new URL('../../backend/codigo.gs', import.meta.url);

function hojaFalsa(nombre, cols, filas, estado) {
  const m = [cols.slice(), ...filas.map(f => cols.map(c => (f[c] === undefined ? '' : f[c])))];
  return {
    nombre, m,
    getName() { estado?.llamadas.push("getName"); return this.nombre; },
    getLastRow() { estado?.llamadas.push("getLastRow"); return this.m.length; },
    getLastColumn() { estado?.llamadas.push("getLastColumn"); return this.m[0]?.length||0; },
    getDataRange() { estado?.llamadas.push("getDataRange"); return this.getRange(1,1,Math.max(1,this.m.length),this.m.reduce((max,r)=>Math.max(max,r.length),1)); },
    setFrozenRows() {},
    appendRow(fila) { this.m.push(fila.slice()); },
    deleteRow(n) { this.m.splice(n - 1, 1); },
    getRange(r, c, nr = 1, nc = 1) {
      const self = this;
      return {
        getValues() {
          estado?.llamadas.push("getValues");
          const out = [];
          for (let i = 0; i < nr; i++) {
            const fila = [];
            for (let j = 0; j < nc; j++) fila.push((self.m[r - 1 + i] || [])[c - 1 + j] ?? '');
            out.push(fila);
          }
          return out;
        },
        getValue() { return this.getValues()[0][0]; },
        setValues(v) {
          if (estado?.fallarEscritura && estado.fallarEscritura(nombre, r, c)) throw new Error('Fallo de escritura simulado');
          estado?.escrituras.push({hoja:nombre,fila:r,columna:c,filas:nr,columnas:nc});
          for (let i = 0; i < nr; i++) {
            self.m[r - 1 + i] = self.m[r - 1 + i] || [];
            for (let j = 0; j < nc; j++) self.m[r - 1 + i][c - 1 + j] = v[i][j];
          }
        },
        clearContent() {
          for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (self.m[r - 1 + i]) self.m[r - 1 + i][c - 1 + j] = '';
        }
      };
    }
  };
}

function formatearFecha(d, patron, tz) {
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));
  return patron.replace('yyyy',p.year).replace('MM',p.month).replace('dd',p.day).replace('HH',p.hour).replace('mm',p.minute);
}

export function crearServidor({ tablas = {}, propiedades = {}, ahora = null, codigo = null } = {}) {
  const cache = new Map();
  const estado = { driveFalla: false, copias: [], escrituras:[], llamadas:[] };
  const props = new Map(Object.entries(propiedades));
  const hojas = [];
  const ss = {
    getSheets: () => { estado.llamadas.push("getSheets"); return hojas; },
    getId: () => 'ss-falso',
    insertSheet(nombre) { const h = hojaFalsa(nombre, [], [], estado); h.m = []; hojas.push(h); return h; }
  };

  // Si se indica 'ahora' (p. ej. '2027-06-15'), el servidor cree que hoy es ese día.
  const RealDate = Date;
  const instante = ahora && (/^\d{4}-\d{2}-\d{2}$/.test(ahora) ? ahora+'T12:00:00-04:00' : ahora);
  const FechaServidor = ahora
    ? class extends RealDate { constructor(...a) { if (a.length === 0) super(instante); else super(...a); } static now() { return new RealDate(instante).getTime(); } }
    : RealDate;

  const ctx = {
    console, Set, Map, JSON, Number, String, Array, Object, Date: FechaServidor, Math, isNaN, Boolean, RegExp, Error,
    Session: { getScriptTimeZone: () => 'America/La_Paz' },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8:'UTF-8' },
      computeDigest: (_alg, txt) => Array.from(crypto.createHash('sha256').update(String(txt)).digest()),
      computeHmacSha256Signature: (txt, clave) => Array.from(crypto.createHmac('sha256', String(clave)).update(String(txt)).digest()),
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes).toString('base64url'),
      formatDate: (d, tz, patron) => { estado.llamadas.push("formatDate"); return formatearFecha(d, patron, tz); }
    },
    CacheService: { getScriptCache: () => ({
      get: k => (cache.has(k) ? cache.get(k) : null),
      put: (k, v) => { cache.set(k, String(v)); },
      remove: k => { cache.delete(k); }
    }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (props.has(k) ? props.get(k) : null),
      setProperty: (k, v) => { props.set(k, String(v)); },
      deleteProperty: k => { props.delete(k); }
    }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (txt) => ({ txt, setMimeType() { return this; }, getContent() { return this.txt; } })
    },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    DriveApp: {
      getFileById: () => {
        if (estado.driveFalla) throw new Error('Drive no disponible');
        return { makeCopy: (nombre) => { estado.copias.push(nombre); return { getName: () => nombre, getUrl: () => 'https://drive.test/' + nombre }; } };
      },
      getFoldersByName: () => ({ hasNext: () => false }),
      createFolder: () => ({ getFiles: () => ({ hasNext: () => false }) })
    }
  };
  vm.createContext(ctx);
  vm.runInContext(codigo??fs.readFileSync(RUTA_GS, 'utf8'), ctx);

  const estructura = vm.runInContext('ESTRUCTURA_HOJAS', ctx);
  for (const [clave, def] of Object.entries(estructura)) {
    hojas.push(hojaFalsa(def.prefijo, def.cols, tablas[clave] || [], estado));
  }

  const tabla = (clave) => {
    const def = estructura[clave];
    const h = hojas.find(x => x.nombre === def.prefijo);
    return h.m.slice(1)
      .filter(r => r.some(v => v !== ''))
      .map(r => Object.fromEntries(def.cols.map((c, i) => [c, r[i]])));
  };

  const llamar = (cuerpo) => JSON.parse(
    ctx.doPost({ postData: { contents: JSON.stringify({seguridadCliente:2,...cuerpo}) }, parameter: {} }).getContent()
  );

  return { ctx, ss, hojas, tabla, llamar, props, cache, drive: estado };
}
