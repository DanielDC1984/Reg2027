# Cuaderno Pedagógico Digital 2027 — Fase 2: integridad de datos

## Corrección v4 — asistencia de fechas futuras

- Sábana semanal y Pase de Lista Diario usan el día civil de Bolivia (America/La_Paz), incluso en dispositivos con otra zona horaria; las semanas pueden cruzar el cambio de año sin adelantar el día.
- Las columnas futuras permanecen visibles, en gris; el día actual de clase se marca HOY en verde. Los botones individuales y masivos de fechas futuras quedan deshabilitados. Si había una asistencia futura, el botón de la sábana muestra su estado con × y, en el pase diario, aparece un botón ×: permiten eliminar únicamente ese registro. La fecha del pase diario puede seleccionarse para revisar y borrar esos registros, pero no para marcarlos. No se modifica nada automáticamente.
- Las fechas anteriores y el día actual aceptan el registro normal. Si la aplicación permanece abierta durante la medianoche, vuelva a abrir el módulo o recargue para actualizar los controles visuales.
- El servidor valida con su propio reloj en Bolivia: ningún estado P/F/R/L futuro se acepta, aun cuando el cliente esté desactualizado. Los lotes inválidos no escriben ninguna fila; el borrado explícito mantiene el control de conflictos.
- Un respaldo que contiene estados de asistencia futuros se rechaza sin escribir ni descartar filas. Conserve el original y revise una copia antes de restaurarlo; no se eliminan registros existentes durante la actualización.
- **Instalación:** descargue primero respaldo e historial de rechazos; actualice Apps Script y cree una nueva versión de la misma implementación. Publique la web del ZIP, recargue todos los dispositivos y sincronice.
- **Prueba:** en una copia de ensayo, seleccione el día siguiente; verifique bloqueo individual y de «Todos presentes» tanto en Sábana como en Pase diario. Registre y modifique asistencia de hoy y de ayer; compruebe en Google Sheets. Si tiene un registro futuro previo, elimínelo manualmente desde × mientras siga siendo futuro, sincronice y compruebe su desaparición. Si el día ya llegó y la marca era errónea, cicle el estado en la Sábana hasta dejarlo vacío.
- Versión de esta entrega: `2027-fase2-integridad-v4` (GitHub Actions puede reemplazar la etiqueta por fecha y commit).

## Corrección v3 — rechazo al guardar o borrar notas

**Causa identificada:** el formulario guarda `DIRECTO_PESO` para «Directo sobre peso», pero el servidor anterior validaba `DIRECTO`, no el valor real del formulario. El mensaje «Calificaciones: modo de evaluación inválido» es consecuencia de esa incompatibilidad, no de una nota necesariamente incorrecta.

- Se aceptan `DIRECTO_PESO`, el alias histórico `DIRECTO` y el modo histórico vacío como directo. Se mantiene `PONDERADO_100` y su escala de 0 a 100. Se rechazan modos desconocidos y notas fuera de rango. Cliente y servidor interpretan ambos modos de la misma manera.
- No es necesario modificar las dimensiones de Google Sheets ni migrar sus valores. La actualización no reescribe notas históricas.
- **Si tienes operaciones rechazadas:** descarga el respaldo y el historial antes de instalar. Actualiza primero el código de Apps Script y crea una nueva versión de la misma implementación; después publica la web actualizada. Sincroniza y verifica cada celda afectada con las notas originales. Si hubo varios cambios en una celda, verifica el último valor deseado y reingresa solo lo que realmente falte, sin sobrescribir cambios posteriores. No reenvíes todo el JSON en bloque.
- Versión de esta corrección anterior: `2027-fase2-integridad-v3` (GitHub Actions puede reemplazar la etiqueta por fecha y commit).

## Corrección v2 — avisos y navegación de la sábana

- Los rechazos ya no abren ventanas que interrumpen la escritura. El indicador de sincronización muestra el número de cambios pendientes y de operaciones por revisar. Al pulsar el indicador de revisión, se abre Administración → Respaldos, donde se muestra el último motivo de rechazo y puede descargarse el historial.
- No se reenvían automáticamente los rechazos históricos. Antes de actualizar, descarga un respaldo JSON y el historial de operaciones rechazadas; si tienes cambios sin guardar en la nube, revisa su motivo y repítelos únicamente cuando hayas confirmado los datos. No borres el historial ni el almacenamiento.
- Los fallos internos de servidor en los que no se puede confirmar el guardado quedan en la cola para reintentar; no se clasifican como rechazos permanentes. Se mantienen las validaciones de relaciones y rangos; se reconoce el modo directo histórico vacío y se permite borrar una nota con referencias válidas aunque la dimensión tenga un límite inválido.
- La navegación por flechas, Enter y Tab ajusta el desplazamiento a los encabezados y columnas fijas. La celda activa no debe quedar tapada al subir, bajar o moverse lateralmente, tanto en Sábana como en Asesoría.
- Actualiza el código GS y la web del ZIP, con la misma implementación y sin cambiar la contraseña. La versión de la aplicación es `2027-fase2-integridad-v4` (GitHub Actions puede reemplazar la etiqueta por fecha y commit). Comprueba que la actualización se cargue antes de probar.
- Si aparecen nuevos rechazos después de esta corrección, consulta «Último motivo» en Respaldos o el campo `error` del JSON. Facilita solamente ese texto, sin datos personales de estudiantes.

## 1. Qué cambia

Se parte de la versión Fase 1 v3: contraseña docente mínimo 7 caracteres, acceso familiar por CI y código individual de 5 caracteres, y promedios de Asesoría independientes por área. Estas reglas no cambian.

**Validación**
- Notas de dimensión directa: de 0 hasta su puntaje máximo. Ponderado sobre 100, actividades extracurriculares, auxiliares y Asesoría: de 0 a 100. Un vacío explícito borra la nota; cero es una nota real.
- Sábana y Asesoría no convierten texto incorrecto en cero o en el límite. Un pegado con una nota inválida se cancela antes de guardar.
- El servidor valida todos los elementos de un lote antes de escribir: rango, fecha válida, estado de asistencia (P/F/R/L o vacío), identificadores y relaciones entre alumno, curso, actividad, periodo, dimensión y área. Impide notas para registros inexistentes, eliminados o de otro curso.
- Las importaciones de estudiantes rechazan duplicados de ID y referencias inválidas. No se permite cambiar el curso/colegio/periodo de un registro existente mediante una simple edición de sus relaciones: se evita dejar hijos inconsistentes. No se reduce el máximo de una dimensión si hay notas que lo excederían.
- No se modifica ninguna nota histórica automáticamente. En restauraciones, los huérfanos históricos sin padre en tablas de notas, asistencia y conducta se descartan con aviso, los registros de otro curso o los valores fuera de rango se rechazan. Los duplicados de notas conservan la última fila, como antes. Revise el respaldo si se rechaza.

**Eliminaciones y conflictos**
- Al borrar una nota, asistencia o fila de Asesoría, el servidor conserva la versión de borrado en la nueva hoja `17_CONTROL_BORRADOS`. Una edición antigua que pretenda recrearla aparece como conflicto; el docente puede decidir conservar la nube o reingresar su valor con la versión correcta. La celda borrada sigue vacía, no es un 0.
- Borrar una actividad, estudiante, curso, colegio, periodo, dimensión, área o rúbrica deja marcas de identidad. Una edición atrasada no puede recrear un ID eliminado ni guardar notas con referencias inexistentes. Borrar subcriterios limpia sus notas; el servidor determina cuáles pertenecen al grupo, no confía en una lista del cliente.
- Vaciar estudiantes de un curso borra también sus notas, asistencia, conducta y accesos familiares, sin borrar otros cursos.
- Las operaciones rechazadas se conservan para revisión en Administración → Respaldos → Descargar operaciones rechazadas (JSON). Si un cambio se rechaza, sincronice para visualizar los valores de nube; el archivo conserva la operación original y el motivo. No se reenvía automáticamente. Contiene datos privados: guárdelo con el mismo cuidado que un respaldo.
- No editar manualmente ni borrar la hoja 17. Se crea automáticamente. Su tamaño crece con los identificadores eliminados; no se elimina el historial sin un procedimiento seguro.

**Restauración**
- La aplicación exige que se sincronice la cola local y se resuelvan los conflictos antes de restaurar. Antes de escribir, el servidor valida el archivo y crea una copia del Sheet en Drive. Si no puede crearla, no restaura.
- Durante la restauración, las lecturas y escrituras pedagógicas del servidor se bloquean con el candado de Apps Script. Ante un error capturable se intenta reponer las matrices anteriores. Si la reversión falla o Apps Script se interrumpe, el bloqueo persiste hasta revisión del propietario.
- Una restauración exitosa genera una revisión nueva; las operaciones de dispositivos que aún no han sincronizado esa revisión se rechazan y su cliente Fase 2 las archiva. Los informes QR quedan intactos. Los códigos familiares se mantienen para IDs con el mismo CI; si un ID desaparece o cambia de CI en la restauración, se revoca su código.
- La copia en Drive y el bloqueo persistente son medidas de recuperación: Google Sheets no ofrece una transacción ACID de múltiples hojas con SpreadsheetApp. Ediciones directas en Google Sheets u otros scripts no están sujetas al candado de esta aplicación.

## 2. Instalación (si ya utilizas Fase 1)

1. En todos los dispositivos, inicia sesión y sincroniza. Comprueba que no queden operaciones ni conflictos pendientes. Exporta un respaldo JSON y una copia en Drive. Cierra las pestañas de la versión anterior.
2. Ensaya primero en una copia de tu Google Sheet y un despliegue de prueba.
3. Abre el Apps Script vinculado a tu hoja habitual, conserva el código anterior y reemplaza el contenido de Código.gs por el archivo `backend/codigo.gs` del ZIP (o el .gs entregado por separado).
4. Guarda y ve a Implementar → Administrar implementaciones → editar → Nueva versión → Implementar. Conserva la URL /exec si es la misma implementación.
5. Publica los archivos del ZIP en tu repositorio web. Recarga o actualiza la PWA en cada dispositivo. En Administración comprueba la versión nueva y sincroniza.
6. **No repitas la configuración de la contraseña, no borres las propiedades del script ni el almacenamiento del navegador.** No se requiere ejecutar una función nueva para activar Fase 2; la hoja 17 y las propiedades de control se crean automáticamente cuando corresponda. Si aún no instalaste Fase 1, sigue también ACTUALIZACION_FASE1.md.
7. Antes de introducir notas reales, verifica estas pruebas en la copia de ensayo.

## 3. Pruebas de aceptación sugeridas

- Guarda 0, una nota máxima válida y una nota decimal. Intenta ingresar una nota fuera del máximo directo y pegar un rango con texto inválido. Comprueba que no cambien las otras celdas.
- Con dos dispositivos, sincroniza ambos; elimina una nota en uno y edita la misma nota en el otro sin sincronizar. La edición atrasada debe abrir un conflicto. Elige la nube y verifica que la nota continúe vacía.
- Borra una actividad de prueba; intenta guardar una nota pendiente en otro dispositivo. Debe rechazarse y aparecer en el registro descargable.
- En una copia del Sheet, restaura un JSON válido y verifica el respaldo previo, la nueva revisión, los datos y los accesos familiares. Desde otro dispositivo con una operación antigua, sincroniza y revisa que se archive el rechazo. No pruebes restauraciones fallidas sobre tus datos reales.
- Verifica que los resultados de Asesoría, Sábana, boletas, reportes y acceso familiar coincidan con los de Fase 1 antes de la actualización.

## 4. Si aparece «Restauración incompleta o en recuperación»

No reintentes a ciegas ni elimines la propiedad de bloqueo. El propietario debe abrir el respaldo «Respaldo Cuaderno (previo a restaurar)» en la carpeta de Drive, compararlo con la hoja afectada y recuperar sus tablas, incluidas las hojas de control y accesos familiares si corresponde. Conservar también una copia de la hoja afectada antes de recuperar. Mantener el mismo proyecto y sus propiedades privadas. Tras verificar que las tablas coinciden con la copia válida, ejecutar manualmente desde el editor de Apps Script la función **confirmarRecuperacionRestauracion**. Esta función levanta el bloqueo y genera una revisión nueva; no restaura los datos por sí sola. Después, sincronizar todos los dispositivos y revisar las operaciones rechazadas.

## 5. Límites y pendientes

- Los controles nuevos actúan sobre escrituras de la aplicación y restauraciones, no reparan automáticamente datos ya dañados. La hoja de control no sustituye un respaldo, ni impide cambios realizados directamente en el Sheet.
- Los conflictos de valor de notas y asistencia se controlan por versión; las ediciones simultáneas de metadatos no eliminados todavía no tienen un sistema completo de revisión por campo. Las cascadas no son transacciones ACID y un fallo abrupto durante una cascada requiere revisar el respaldo.
- El registro de rechazos es local y cifrado en la bóveda docente; si se pierde el dispositivo o la clave, no garantiza recuperación. Los JSON exportados deben guardarse de forma privada.
- La sincronización incremental y optimización de lecturas/escrituras grandes se dejan para Fase 3. La hoja 17 aumenta el costo de almacenamiento/lectura y debe conservarse.
- Se probó en simulador y Node.js, no en el servidor real ni en un navegador real. El código entregado no modifica tu producción por sí mismo.
