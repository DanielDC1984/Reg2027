// Protocolo v1: fotografías por tabla (metadatos) o por 16 bloques (tablas grandes).
// Las huellas se calculan sobre la copia LOCAL REAL, no sobre un cursor guardado.
// Si un usuario modifica/elimina filas directamente en Sheets, cambia la huella.
export const TABLAS_SYNC = ['colegios','periodos','dimensiones','cursos','estudiantes','actividades',
  'calificaciones','asistencia','comportamiento','auxGrupos','auxNotas','asesorAreas','asesorNotas'];
export const CLAVES_BLOQUES = {
  calificaciones: ['ID_EST','ID_ACT'],
  asistencia: ['ID_EST','ID_CURSO','FECHA'],
  auxNotas: ['ID_EST','ID_SUB'],
  asesorNotas: ['ID_EST','ID_AREA_ASESOR']
};
const NUM_BLOQUES = 16;
function indiceBloque(fila, campos) {
  const clave = JSON.stringify(campos.map(c=>String(fila?.[c]??'').trim()));
  let hash = 2166136261;
  for(let i=0;i<clave.length;i++) hash=Math.imul(hash^clave.charCodeAt(i),16777619);
  return (hash>>>0)%NUM_BLOQUES;
}
export function particionarDB(db) {
  if(!db || !TABLAS_SYNC.every(t=>Array.isArray(db[t]))) throw new Error('Base incompleta');
  const partes = {};
  for(const tabla of TABLAS_SYNC) {
    const campos=CLAVES_BLOQUES[tabla];
    if(!campos) { partes[tabla]=db[tabla]; continue; }
    for(let i=0;i<NUM_BLOQUES;i++) partes[tabla+':'+i]=[];
    for(const fila of db[tabla]) partes[tabla+':'+indiceBloque(fila,campos)].push(fila);
  }
  return partes;
}
export async function huellasPartes(partes) {
  if(!globalThis.crypto?.subtle) throw new Error('SHA-256 no disponible');
  const enc=new TextEncoder();
  const calcular=async ([k,filas])=>{
    const hash=await globalThis.crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify(filas)));
    return [k,Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')];
  };
  return Object.fromEntries(await Promise.all(Object.entries(partes).map(calcular)));
}
export function ensamblarDB(partes, anterior) {
  const db={...anterior};
  for(const tabla of TABLAS_SYNC) {
    if(!CLAVES_BLOQUES[tabla]) db[tabla]=partes[tabla];
    else {
      const filas=[];
      for(let i=0;i<NUM_BLOQUES;i++) for(const fila of partes[tabla+':'+i]) filas.push(fila);
      db[tabla]=filas;
    }
  }
  return db;
}
export function esDBCompleta(db) {
  return Boolean(db && TABLAS_SYNC.every(t=>Array.isArray(db[t])));
}
const huellaValida=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const objeto=v=>v&&typeof v==='object'&&!Array.isArray(v);
export async function aplicarDelta(resp, base, partesBase, huellasBase, revision) {
  if(resp.modoSync!=='incremental'||!objeto(resp.partes)||!objeto(resp.huellas)||!objeto(resp.versionesBorradas)||!Object.hasOwn(resp,'revisionDatos')||String(resp.revisionDatos||'')!==revision) throw new Error('Delta incompatible');
  const claves=Object.keys(partesBase);
  if(Object.keys(resp.huellas).length!==claves.length||!claves.every(k=>huellaValida(resp.huellas[k]))) throw new Error('Huellas incompletas');
  if(Object.keys(resp.partes).some(k=>!Object.hasOwn(partesBase,k)||!Array.isArray(resp.partes[k]))) throw new Error('Bloque desconocido');
  const cambios=claves.filter(k=>resp.huellas[k]!==huellasBase[k]);
  if(cambios.length!==Object.keys(resp.partes).length||cambios.some(k=>!Object.hasOwn(resp.partes,k))) throw new Error('Bloque faltante');
  if(cambios.length) {
    const verificadas=await huellasPartes(resp.partes);
    if(cambios.some(k=>verificadas[k]!==resp.huellas[k])) throw new Error('Huella de bloque incorrecta');
  }
  if(!cambios.length) return {db:base,cambios:0};
  // No reordenar tablas grandes que no cambiaron; dentro de un bloque se conserva el orden.
  const nuevas={...partesBase,...resp.partes};
  const db=ensamblarDB(nuevas,base);
  const tablasCambiadas=new Set(cambios.map(k=>k.split(':')[0]));
  for(const tabla of TABLAS_SYNC) if(!tablasCambiadas.has(tabla)) db[tabla]=base[tabla];
  return {db,cambios:cambios.length};
}
