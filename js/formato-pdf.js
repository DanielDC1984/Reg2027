import { dibujarLogoPDF } from './logo.js';

// 8,5 × 13 pulgadas exactas en milímetros. La orientación la elige cada informe.
export const OFICIO_MM = Object.freeze([215.9, 330.2]);
export function papelPDF(formato, oficioHabitual = false) {
  return formato === 'oficio' || formato === 'a3' || oficioHabitual ? [...OFICIO_MM] : 'letter';
}
export function sufijoPapelPDF(formato, oficioHabitual = false) {
  return Array.isArray(papelPDF(formato, oficioHabitual)) ? '_Oficio' : '';
}
const NIVELES = {
  secundaria: 'SECUNDARIA COMUNITARIA PRODUCTIVA',
  primaria: 'PRIMARIA COMUNITARIA VOCACIONAL',
  inicial: 'INICIAL EN FAMILIA COMUNITARIA',
  omitir: ''
};
const CLAVE_NIVEL = 'reg2027_nivel_pdf';
export function leerNivelPDF() {
  try { const n=localStorage.getItem(CLAVE_NIVEL); return Object.hasOwn(NIVELES,n) ? n : 'secundaria'; }
  catch { return 'secundaria'; }
}
let nivelMemoria = null;
export function obtenerNivelPDF(nivelExplicito) {
  const n=String(nivelExplicito ?? '').trim();
  if (n) return Object.hasOwn(NIVELES,n) ? NIVELES[n] : n.toUpperCase();
  return NIVELES[nivelMemoria ?? leerNivelPDF()];
}
export function configurarNivelPDF() {
  const el=document.getElementById('nivelInformesPDF');
  if(!el) return;
  el.value=nivelMemoria ?? leerNivelPDF();
  el.addEventListener('change',()=>{
    if(!Object.hasOwn(NIVELES,el.value)) return;
    nivelMemoria=el.value;
    try { localStorage.setItem(CLAVE_NIVEL,el.value); } catch { /* preferencia en memoria */ }
  });
}
export function expandirAnioEscolaridad(cursoStr) {
  const limpio=String(cursoStr ?? '').trim().toUpperCase().replace(/\s+/g,' ');
  const partes=limpio.split(/[\s-]+/).filter(Boolean);
  const mapa={
    '1RO':'PRIMERO','1°':'PRIMERO','1':'PRIMERO','PRIMERO':'PRIMERO',
    '2DO':'SEGUNDO','2°':'SEGUNDO','2':'SEGUNDO','SEGUNDO':'SEGUNDO',
    '3RO':'TERCERO','3°':'TERCERO','3':'TERCERO','TERCERO':'TERCERO',
    '4TO':'CUARTO','4°':'CUARTO','4':'CUARTO','CUARTO':'CUARTO',
    '5TO':'QUINTO','5°':'QUINTO','5':'QUINTO','QUINTO':'QUINTO',
    '6TO':'SEXTO','6°':'SEXTO','6':'SEXTO','SEXTO':'SEXTO'
  };
  return partes.length && mapa[partes[0]] ? [mapa[partes[0]],partes.slice(1).join(' ')].filter(Boolean).join(' - ') : limpio;
}

// Encabezados con alturas adaptadas a los textos; ninguna cápsula supera el ancho de página.
export function crearEncabezadoPDF(doc,titulo,filasDatos,marginX,anchoUtil) {
  const pageWidth=doc.internal.pageSize.getWidth();
  const top=6,gap=2,padding=2,fontMeta=7.2;
  doc.setFont('helvetica','normal');doc.setFontSize(fontMeta);
  const filas=filasDatos.map(f=>f.filter(Boolean)).filter(f=>f.length).map(f=>{
    const ancho=(anchoUtil-2*padding-gap*(f.length-1))/f.length;
    const celdas=f.map(([k,v])=>doc.splitTextToSize(`${k}: ${String(v ?? '')}`,ancho-3));
    const alto=Math.max(...celdas.map(lineas=>lineas.length))*3.2+2.4;
    return {ancho,celdas,alto};
  });
  const altoTotal=9+filas.reduce((sum,f)=>sum+f.alto,0)+gap*Math.max(0,filas.length-1)+padding;
  const startY=top+altoTotal+3;
  const dibujar=()=>{
    doc.saveGraphicsState();
    doc.setFillColor(241,245,249);doc.setDrawColor(100,116,139);doc.setLineWidth(0.2);
    doc.roundedRect(marginX,top,anchoUtil,altoTotal,1.8,1.8,'FD');
    doc.setFont('helvetica','bold');doc.setFontSize(11);doc.setTextColor(15,23,42);
    doc.text(titulo,pageWidth/2,11.1,{align:'center'});
    dibujarLogoPDF(doc,marginX+2,top+1,5.4,16);
    let y=top+9;
    filas.forEach(({ancho,celdas,alto})=>{
      celdas.forEach((lineas,i)=>{
        const x=marginX+padding+i*(ancho+gap);
        doc.setFillColor(255,255,255);doc.setDrawColor(203,213,225);
        doc.roundedRect(x,y,ancho,alto,1,1,'FD');
        doc.setFont('helvetica','normal');doc.setFontSize(fontMeta);doc.setTextColor(30,41,59);
        lineas.forEach((linea,j)=>doc.text(linea,x+1.5,y+3.2+j*3.2));
      });
      y+=alto+gap;
    });
    doc.restoreGraphicsState();
  };
  return {startY,dibujar};
}
