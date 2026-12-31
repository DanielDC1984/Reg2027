# Validación de Fase 2

Ejecución de `npm test`: **217 pruebas superadas**; 2 archivos de prueba no ejecutados (`almacenamiento.test.mjs`, `almacenamiento-integracion.test.mjs`) por ausencia del paquete de desarrollo `fake-indexeddb`. No se modificaron las pruebas de almacenamiento para ocultar ese problema.

19 pruebas añadidas: 16 de integridad y 3 de cliente/sincronización. Las pruebas de Fase 1 se mantienen; se completaron fixtures que previamente usaban IDs de rúbricas y áreas inexistentes, se ajustó un caso de bloqueo de lectura y la restauración sucesiva al control de revisión, y el caso «7 5» de Asesoría ahora se rechaza en vez de convertirse en 75.

Casos comprobados con datos sintéticos:
- Nota directa, ponderada, auxiliar, extracurricular, Asesoría; entrada decimal, cero y rechazo de texto/negativos/fuera de rango.
- Lotes inválidos íntegros, estados y fechas de asistencia, referencias a otro curso, duplicados en lote y datos de importación.
- Conflictos de borrado persistentes para las cuatro tablas versionadas; sincronización conserva versiones sin crear notas vacías.
- No se recrean IDs de actividades/estudiantes eliminados; subcriterios borrados y vaciado en cascada.
- Backup inválido rechazado antes de copiar; fallo simulado de escritura y reversión completa; fallo de reversión y bloqueo persistente.
- Restauración con revisión nueva, revocación de acceso familiar si cambia CI, archivo de colas obsoletas y rechazos directos.
- Regresión de Fase 1, cálculos, familias, sesiones, QR y service worker.
- Sintaxis JS y Apps Script, IDs HTML, recursos de service worker y ZIP comprobados.

No se accedió al servidor de producción ni se ejecutó un navegador real. Se requiere prueba de aceptación con una copia del Google Sheet. No se afirma validación del conjunto completo de pruebas de IndexedDB.

## Corrección v2: avisos y navegación

- 225 pruebas superadas. Continúan pendientes únicamente los dos archivos de almacenamiento por ausencia de fake-indexeddb.
- 8 pruebas nuevas: geometría de encabezado fijo/columna congelada, enfoque sin desplazamiento automático, indicador de rechazos, retención y reintento de errores internos, compatibilidad con dimensiones históricas y borrado independiente del rango.
- Se agregó una prueba manual HTML en `tests/navegacion-grilla.browser.html`. No pudo ejecutarse Chromium porque existe el lanzador pero falta el binario real. Comprobar la navegación en el navegador instalado.
- En v2 aún no se conocía el motivo específico del rechazo. El historial recibido posteriormente identificó la incompatibilidad corregida en v3.


## Corrección v3: modo de evaluación

- El campo `error` del historial reportado fue «Calificaciones: modo de evaluación inválido». Se identificó una incompatibilidad entre las opciones del HTML y las del validador de servidor. Los fixtures anteriores también usaban el alias DIRECTO en lugar de DIRECTO_PESO.
- 4 pruebas adicionales superadas: alta/edición/cero/borrado con DIRECTO_PESO; actualización de la dimensión histórica; restauración compatible; concordancia entre opciones HTML y normalizadores. Se conservan todas las pruebas de v1 y v2.
- Total: 229 pruebas superadas; siguen pendientes los dos archivos de IndexedDB por falta de fake-indexeddb. No se efectuó una actualización ni una prueba en producción.
