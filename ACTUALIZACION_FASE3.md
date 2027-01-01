# Cuaderno Pedagógico Digital 2027 — Fase 3: rendimiento y sincronización

Versión: **2027-fase3-rendimiento-v1** (GitHub Actions puede sustituir la etiqueta por fecha y commit).
Base: Fase 2 v4, incluidas contraseñas, acceso familiar, promedios de Asesoría, correcciones de calificaciones, desplazamiento de encabezados y bloqueo de asistencia futura en hora boliviana.

## 1. Qué cambia

### Sincronización incremental
- La primera descarga y las recuperaciones siguen descargando una base completa.
- En sincronizaciones posteriores, el cliente calcula huellas SHA-256 sobre sus datos reales. El servidor lee las tablas bajo el control de concurrencia existente y compara su contenido.
- Las tablas de calificaciones, asistencia, notas auxiliares y Asesoría se dividen en 16 bloques deterministas por tabla. Los metadatos restantes se comparan por tabla. Sólo viajan los bloques o tablas distintos, incluidos los bloques que se quedaron vacíos por eliminación. El servidor conserva y envía las versiones de borrado.
- Si una restauración cambia la revisión de datos, si el navegador no tiene SHA-256, si el protocolo es incompatible o si una respuesta parcial es inválida, se usa la descarga completa. También se prefiere la completa cuando sería menor que una respuesta incremental.
- Se detectan cambios de contenido realizados directamente en Sheets, aunque no cambie ACTUALIZADO. Esto **no convierte las ediciones directas en operaciones versionadas** ni garantiza que una edición manual concurrente respete el control de conflictos.
- El nuevo cliente es compatible con el servidor Fase 2 (recibe la base completa); el servidor Fase 3 también responde con la descarga completa a los clientes anteriores.
- Las solicitudes de sincronización y escrituras del cliente se serializan. Si llegan cambios locales mientras viaja la respuesta, o quedan operaciones pendientes, se conserva la copia local y se solicita repetir la sincronización. El botón manual muestra «Reintentar» si la descarga se difiere. No se reemplaza la base ni se redibuja innecesariamente la tabla cuando no hay cambios. Si se está editando una celda, el botón manual difiere la aplicación de la descarga para no interrumpir la edición.
- Administración → Respaldos → **Sincronización completa** permite verificar toda la base a petición. También respeta las operaciones locales pendientes.

### Escrituras de Google Sheets
- Una nota editada normalmente se escribe con una sola llamada setValues para la fila afectada. Los lotes escriben un único rango que abarca los cambios; las altas consecutivas se anexan. No se reescribe una tabla si el valor no cambió.
- Si hay borrados, filas vacías intermedias o duplicados históricos, se utiliza la compactación segura de Fase 2 en vez de confiar en posiciones antiguas. No se alteran las versiones ni se eliminan datos sin petición.
- Se reutiliza la lista de hojas dentro de la solicitud, reduciendo búsquedas repetidas.
- Los registros pendientes de una misma tabla y misma revisión de datos se agrupan sólo cuando son consecutivos y sus claves no se repiten (hasta 100 registros). Las operaciones de una misma celda conservan su orden. Un lote combinado rechazado por validación se separa para rescatar los válidos y archivar los errores individuales. Si ocurre un error temporal, se conservan las operaciones en cola.
- Se mantienen los lotes de Fase 2, el control de referencias, rangos y concurrencia, y los bloqueos por recuperación. No se debilita el control de acceso ni la bóveda cifrada.

### Rendimiento de interfaz
- Se reutilizan índices de calificaciones, listas de actividades evaluadas e índices de asistencia dentro de un cálculo. No cambian las reglas de evaluación ni los redondeos.
- Cuando aparece la primera nota de una actividad o se borra su última nota, puede cambiar el promedio de todos los estudiantes por cambiar el conjunto de actividades evaluadas. Se actualizan los subtotales, resultados, resumen anual y estado visual de todas las filas visibles afectadas sin reconstruir la grilla ni mover el foco.
- La asistencia consolidada y el panel de Inicio aprovechan un índice común por curso y periodo, en vez de volver a recorrer la asistencia para cada estudiante.

## 2. Medición de tamaño de respuesta (simulador)

Base sintética: 4.816 calificaciones (100 estudiantes de prueba adicionales, 48 actividades adicionales), más tablas de metadatos. Se midieron bytes de JSON sin comprimir; no son tiempos de respuesta, tráfico HTTP completo ni una garantía de rendimiento en producción.

| Escenario | Respuesta JSON | Observación |
|---|---:|---|
| Descarga completa | 414.136 bytes | Base íntegra |
| Sincronizar sin cambios | 6.162 bytes | No se envían filas |
| Cambiar una nota y sincronizar | 30.829 bytes | Un bloque |
| Editar una nota | 1 fila escrita | En vez de reescribir las 4.816 filas |

La solicitud incremental de esa prueba medía 6.190 bytes adicionales (huellas, no calificaciones). La descarga completa suele ser preferible cuando cambian muchos bloques o la base es pequeña.

## 3. Instalación (sobre Fase 2 v4)
1. Verifique que Fase 2 v4 funcione correctamente en sus datos y descargue un respaldo JSON y una copia en Drive. Revise y exporte también el historial de rechazos y resuelva conflictos. No borre almacenamiento ni propiedades del script.
2. Ensaye primero en una copia de Google Sheets y un despliegue de prueba. Cierre las pestañas anteriores antes de la actualización definitiva.
3. Reemplace el código de Apps Script por backend/codigo.gs del ZIP o el archivo GS separado. Guarde y cree una nueva versión de la misma implementación; conserve la URL /exec configurada.
4. Publique los archivos web del ZIP en GitHub (incluye js/sync-incremental.js y los cambios de caché), espere la publicación y vuelva a abrir la PWA. Compruebe la versión en Administración.
5. Sincronice. No se requieren tablas nuevas, configuración de propiedades, cambio de PIN ni migración de datos. La hoja 17 de control de borrados de Fase 2 se mantiene.

## 4. Pruebas de aceptación sugeridas
- Sincronice dos veces sin cambios: la segunda no debería alterar valores ni redibujar formularios. Pruebe también el botón Sincronización completa en Respaldos.
- En una actividad de prueba, registre una nota válida, cambie su valor, guarde 0, elimínela y verifique Google Sheets. Introduzca la primera nota de una actividad vacía, observe los promedios de otros estudiantes, y elimine esa última nota: las filas afectadas deben actualizarse inmediatamente sin perder foco.
- Desconecte internet, registre varias notas en celdas diferentes, cambie una de ellas otra vez y vuelva a conectar. Revise que la cola se envíe y que el último cambio llegue.
- En dos dispositivos, sincronice ambos; cambie la misma nota en ambos. Resuelva el conflicto como en Fase 2. No debe ganar silenciosamente una edición atrasada.
- Verifique que no se permita registrar asistencia de mañana, que se pueda marcar hoy y ayer, y que se conserve el calendario boliviano.
- Compare exportaciones de Excel/PDF, notas de Asesoría, promedios y portal familiar con Fase 2 v4. No deben variar por esta actualización.
- En una copia de prueba, elimine una actividad y luego sincronice el segundo dispositivo: sus notas deben desaparecer. Pruebe restauración y compare antes/después. No pruebe fallos destructivos sobre producción.

## 5. Límites y precauciones
- El servidor aún lee las tablas completas para detectar ediciones externas y borrados, aunque sólo transmita cambios. Se reduce el tráfico de sincronización y las escrituras habituales; no se promete una reducción fija del tiempo de Apps Script ni de las cuotas.
- Las ediciones individuales en línea siguen enviándose en serie, para preservar el control de versiones. El agrupamiento de hasta 100 registros se aplica a la cola pendiente; no existe un envío masivo automático de todas las ediciones en línea.
- Las marcas de borrado se conservan completas, no se purgan. Las operaciones pendientes y rechazadas mantienen su almacenamiento y cifrado.
- Las filas de notas pueden quedar agrupadas internamente por bloque después de una sincronización incremental; su identidad y valores se mantienen. No se cambia el orden de las filas de Google Sheets por sincronizar.
- Las dos suites de IndexedDB no se pudieron ejecutar por ausencia del paquete fake-indexeddb en el entorno. Se probó con servidor simulado y DOM simulado, no en Google Sheets real ni navegador real. Pruebe en una copia antes de desplegar.
