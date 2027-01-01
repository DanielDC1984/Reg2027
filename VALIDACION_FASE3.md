# Validación Fase 3 — rendimiento y sincronización

## Pruebas añadidas
20 casos automáticos de regresión:
- Primera sincronización completa y autenticada; exclusión de tablas privadas.
- Concordancia de huellas del servidor y del cliente; descarga sin cambios.
- Escritura de una fila y transferencia de un bloque; reintegración de todos los datos y nueva sincronización sin cambios.
- No-op, anexado, borrado y versiones de borrado; compactación de duplicados históricos.
- Detección de edición y eliminación directa en Sheets; transmisión de bloque vacío.
- Cambio de revisión, solicitud inválida, bloques faltantes o corruptos, fallback completo y compatibilidad con servidor Fase 2.
- Ninguna escritura local innecesaria cuando la base no cambia; descarga completa manual.
- Cambio local durante descarga demorada; protección de entrada activa.
- Agrupación de cola sin conexión, separación ante rechazo, orden de cambios sobre la misma nota y conservación de lote ante error temporal.
- Paridad de asistencia indexada (duplicados históricos, sin marca, porcentaje) y actualización inmediata de otras filas por la primera/última nota de una actividad sin reconstruir la grilla.

Las pruebas de Fase 1 y Fase 2, incluidas asistencia futura, validación de notas, promedios de Asesoría, seguridad, conflictos y restauración, siguen presentes.

## Medición reproducible (datos artificiales)
4.816 calificaciones: base completa 414.136 bytes JSON, respuesta sin cambios 6.162, cambio de una nota 30.829, solicitud incremental 6.190. La edición escribió una fila. El simulador no mide latencia ni cuotas de Apps Script, ni compresión HTTP.

## Resultado
257 pruebas superadas; dos archivos no ejecutados por falta de fake-indexeddb (almacenamiento-integracion.test.mjs y almacenamiento.test.mjs). No se omitieron los fallos de infraestructura ni se modificó el código de producción para evitarlos. La interfaz se comprobó con DOM simulado; no se verificó en navegador real ni se desplegó en producción.
