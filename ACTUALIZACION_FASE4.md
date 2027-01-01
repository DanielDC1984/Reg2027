# Cuaderno Pedagógico Digital 2027 — Fase 4: optimización del rendimiento
Versión: **2027-fase4-optimizacion-v1** (GitHub Actions puede mostrar fecha y commit).
Base: Fase 3 v1. No hay migración de datos, hojas nuevas, cambio de contraseña ni activación de servicios adicionales.

## 1. Cambios y alcance

### Google Apps Script
- Índice de hojas por ejecución. Se consulta una vez el inventario de hojas y sus nombres cuando se reutiliza la misma instancia de spreadsheet. Se conserva la búsqueda por nombre canónico y, en su ausencia, el primer alias histórico válido. Si se crea una hoja faltante, se incorpora al índice. Al terminar la petición se descarta el índice; la próxima petición vuelve a consultar el Sheet.
- Lectura de tablas a través de getDataRange().getValues(), sin volver a consultar las dos dimensiones para construir el rango. Se conservan columnas adicionales, filas con cero, celdas vacías, normalización de encabezados y validación de relaciones. Las tablas vacías también se leen para comprobar su contenido.
- Se reutiliza la conversión de fechas Date repetidas durante una misma ejecución, con la misma zona horaria que usaba el servidor. Las fechas de asistencia futura siguen bloqueadas según America/La_Paz. No se modifica ninguna fecha existente.
- Se mantienen la lectura real de los datos, el candado, la doble comprobación de sesión, el cálculo SHA-256, control de restauraciones, marcas de borrado y validación de notas. No se introduce un caché de filas, calificaciones, contraseñas ni datos personales en el servidor entre peticiones.
- No se agrupan automáticamente las ediciones individuales en línea ni se debilita el control de conflictos para ganar velocidad.

### Interfaz
- Los módulos de Notas, Asistencia, Conducta, Informes, Asesoría y Administración se inicializan al abrirlos por primera vez; al volver, leen los datos locales actuales.
- Tras una sincronización con cambios, se reconstruye el módulo visible, no los seis módulos ocultos. Al entrar en cualquiera de ellos, su contenido se actualiza. Inicio, banner del periodo y estado de conexión mantienen su lógica.
- No es carga diferida de archivos JS: los recursos continúan disponibles sin internet. La primera entrada de cada módulo puede requerir un cálculo que antes se hacía al iniciar sesión. La lectura de configuración del portal familiar se realiza al abrir Administración por primera vez.

### Diagnóstico de sincronización (sin F12)
En **Administración/Ajustes → 5.0.2 Respaldos de Seguridad → Última sincronización** se muestra:
- Incremental o Completa (si un servidor anterior no informa el modo, se identifica una descarga completa del servidor anterior).
- Resultado: sin cambios, actualizada, diferida, sin conexión o no confirmada.
- Duración de la sincronización (desde que se inicia su ejecución en la cola serial hasta el resultado; incluye reenvío de pendientes y validación local si corresponde, no incluye el redibujado posterior) y cantidad de solicitudes de descarga. Estas solicitudes no incluyen las escrituras pendientes que se reenvían.
- Tamaño en KiB del JSON de respuesta recibido y leído. **No equivale al tráfico HTTP comprimido de F12**: no incluye solicitudes, encabezados ni redirecciones. Si se recupera un delta inválido con una descarga completa, suma las dos respuestas. Si una descarga falla y el tamaño total no se puede confirmar, no se muestra un tamaño.
- Número de bloques/tablas actualizados cuando un delta se aplica.
- Tiempos informados por el backend Fase 4: lectura de tablas y preparación de la respuesta/huellas. No incluyen la espera por el candado ni toda la ejecución de Apps Script, autenticación, comprobación/creación inicial de hojas o el transporte. Son componentes parciales de la duración.
- Sólo se conserva la última medición en memoria de la sesión; no se guardan identificadores, valores de notas, credenciales, URL, huellas ni respuestas completas en ese diagnóstico.
- Compatible con Fase 3 (sin datos de tiempo del servidor anterior).

## 2. Comparación controlada
Simulador local: 4.816 calificaciones y 1.200 registros de asistencia sintéticos con 12 fechas repetidas (más registros base). Los conteos son invocaciones a métodos del simulador, **no llamadas HTTP ni mediciones reales de latencia**. Los servicios de Google pueden cachear operaciones internamente; una reducción de invocaciones no equivale a un mismo porcentaje de ahorro de tiempo.

| Operación de sincronización | Fase 3 | Fase 4 |
|---|---:|---:|
| getSheets | 2 | 1 |
| getName | 267 | 17 |
| getLastRow | 31 | 17 |
| getLastColumn | 14 | 0 |
| getDataRange | 0 | 14 |
| getValues | 8 | 14 |
| Utilities.formatDate | 1.200 | 12 |
| JSON completo, sin medición | 521.307 B | 521.307 B |
| JSON incremental sin cambios, sin medición | 6.162 B | 6.162 B |

En un guardado simulado de nota: getSheets 4→1, getName 197→17, getLastRow 24→18, getLastColumn 7→1; getValues 7→8. Los valores de las respuestas completas e incrementales sin medición coincidieron exactamente antes y después. Leer las hojas vacías puede añadir lecturas de rango frente a Fase 3; no se omite ninguna tabla por suponer que no cambió.

## 3. Instalación
1. En la Fase 3, sincronice y confirme que no hay pendientes. Descargue respaldo JSON y copia Drive. Revise los rechazos. Conserve los archivos de Fase 3 para poder volver al código anterior sin restaurar la BD.
2. Ensaye en una copia de Google Sheets y en un despliegue de prueba; una configuración separada puede requerir configurar su propia credencial. Nunca publique los datos de estudiantes en GitHub.
3. En Apps Script, reemplace el código completo por codigo_fase4.gs o backend/codigo.gs del ZIP. Guarde. En Implementar → Administrar implementaciones → editar → Nueva versión, vuelva a implementar conservando la misma URL /exec.
4. Publique los archivos del ZIP en el repositorio GitHub. Incluya los nuevos js/diagnostico-sync.js y js/gestor-vistas.js y sw.js. No cambie la URL del servidor configurada ni la propiedad del PIN. No borre datos del navegador.
5. Espere la publicación y cierre/reabra la PWA (o pulse el aviso de actualización). Verifique versión y el nuevo panel en Respaldos.
6. Sincronice dos veces y abra Respaldos. Si el servidor ya es Fase 4 se muestran, además del modo, los tiempos de lectura y comparación.
7. Si necesita volver al código Fase 3, sincronice y respalde antes; republíquela junto con el código de su backend conservando datos y URL. No restaure una base antigua para revertir sólo el software.

## 4. Pruebas de aceptación
Use una copia o curso de prueba para modificar datos. No elimine cursos ni restaure respaldos en producción sólo para probar.

| Nº | Pasos | Resultado esperado |
|---|---|---|
| 1 | Ajustes → Respaldos y anotar versión. Pulsar Sincronizar desde el botón general dos veces sin cambios. Abrir Última sincronización. | Incremental · sin cambios (salvo base pequeña o recuperación; modo Completa también es válido cuando conviene). Bloques 0 si incremental, tiempo y KiB visibles, sin pendientes nuevos. |
| 2 | En Respaldos, pulsar Sincronización completa. | Completa, base íntegra, normalmente más KiB. No se pierden notas ni asistencia. |
| 3 | Medir tres a cinco sincronizaciones normales sin modificar datos, con la misma conexión y sin pendientes; dejar que termine cada una y registrar tiempos. | El modo/tamaño son coherentes, no hay errores. Comparar mediana con Fase 3 si hay varias mediciones. No exigir un segundo fijo: Google y la red varían. Una única medición de 8,5 s no es una referencia estadística. |
| 4 | Ingresar y recorrer Inicio, Notas, Asistencia, Conducta, Informes, Asesoría y Ajustes desde menú y barra inferior. Volver a los módulos varias veces y cambiar curso/periodo. | Todos abren, los controles responden, no se duplican botones/eventos y el módulo muestra los datos locales vigentes. Una primera entrada puede tardar más que las siguientes. |
| 5 | En una actividad de prueba, registrar nota válida, editarla, registrar 0, borrarla y volver a registrar. Cambiar a Inicio y luego volver a Notas. | La nube coincide, no aparecen nuevos rechazos, los promedios reflejan cada cambio, se conserva la navegación. |
| 6 | Con dos dispositivos: sincronizar ambos, modificar una nota en B y sincronizar en A mientras está en Inicio; abrir Notas. Repetir con asistencia/Asesoría. | Los módulos recién abiertos reflejan datos actualizados, sin recargar manualmente. |
| 7 | Desconectar internet, abrir por primera vez un módulo, registrar varias notas y editar una repetida; reconectar y sincronizar. | Funciona sin red, conserva pendientes, se envía el valor final. Si no hay red, la medición no puede afirmar éxito. |
| 8 | Cambiar la misma nota en dos dispositivos partiendo de la misma versión, registrar una nota válida y provocar una edición de versión desactualizada en copia de prueba. | Conflicto visible; no se sobrescribe silenciosamente. |
| 9 | Asistencia de hoy/ayer/mañana; promedios de Asesoría (área con 1T iniciado y luego 2T, huecos = 0 según regla acordada); exportar Excel/PDF y consultar portal familiar CI+código. | Reglas académicas, fechas y acceso familiar iguales a la Fase 3. |
| 10 | En copia de prueba, corregir una nota directamente en Google Sheets y después realizar una sincronización. | Detecta el contenido cambiado. Las ediciones manuales siguen sin ofrecer control de versiones seguro; no son el flujo recomendado para producción. |

### Si algo no coincide
- **No aparece el panel**: confirmar publicación GitHub y recargar usando el aviso de nueva versión. No borrar IndexedDB ni los datos del sitio.
- **Modo completo**: la base puede ser pequeña, muchos bloques cambiaron o hubo recuperación; repetir sin cambios. Si siempre aparece completa con base grande, comprobar versión de cliente y servidor.
- **No hay tiempos parciales del servidor**: revisar que Apps Script guardó e implementó la nueva versión. Con el backend anterior, el resto del diagnóstico puede seguir funcionando.
- **Diferida / Reintentar**: conservar la copia local, salir de la celda, esperar pendientes y repetir sincronización.
- **No confirmada**: revisar conexión y operaciones en Respaldos; no reingresar datos pendientes sin comprobarlos.
- **Tiempo alto pero pocos KiB**: el cuello puede estar en Google Apps Script, lectura de hojas, bloqueo o la red. Envíe sólo modo, tiempo, tamaño y tiempos parciales; no comparta datos de estudiantes o credenciales.
- **Datos inconsistentes, conflictos silenciosos o pérdida de registros**: no avance de fase. Conserve las copias, registre el error y consulte antes de restaurar.

## 5. Criterio de aprobación
La fase queda aprobada si las pruebas de instalación, integridad, módulos, sincronización completa/incremental, offline y regresión son satisfactorias, no aumentan los rechazos inexplicados y las notas/otros registros coinciden. El tiempo debe evaluarse con varias mediciones; si no mejora o empeora, investigar antes de prometer una ganancia de rendimiento.

## 6. Pruebas locales y límites
- 270 pruebas satisfactorias (13 nuevas de Fase 4 incluidas).
- Dos archivos de prueba de IndexedDB no pudieron ejecutarse por falta de la dependencia fake-indexeddb en el entorno. No se modificó ni desactivó esa dependencia; el workflow de GitHub instala dependencias y debe comprobarlas.
- Se verificó paridad de datos y respuestas con servidor simulado, no una ejecución real de Google Apps Script. El entorno no dispone de un navegador ejecutable para probar la interfaz final; se probó el gestor de vistas con métodos simulados y se requieren las pruebas de navegación arriba.
- Las consultas reales aún leen el contenido de todas las tablas pedagógicas y marcas de borrado para detectar cambios, por diseño. No se promete una reducción fija de latencia o cuota. No se modificó producción.
