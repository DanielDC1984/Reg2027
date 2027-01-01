// Inicializa cada módulo una sola vez, sólo al abrirlo. Al volver siempre lee los datos actuales.
export function crearGestorVistas(vistas) {
  const iniciadas=new Set();
  return {
    mostrar(id){
      const v=vistas[id];
      if(!v) return;
      if(!iniciadas.has(id)){
        v.iniciar();
        iniciadas.add(id);
      } else v.refrescar();
    }
  };
}
