# Fase 4 v2 — Centralizador de Asesoría sin RUDE ni G

## Funcionamiento actual
- El botón + de curso crea un nuevo registro con ID propio en la tabla 4_CURSOS, dentro de la unidad educativa seleccionada, área ASESORÍA y días lunes, miércoles y viernes. Comienza sin estudiantes, áreas ni notas. Aparece también en Administración y demás módulos que consultan la lista compartida de cursos. No enlaza automáticamente con otro curso del mismo nombre.
- + Estudiante crea un nuevo ID en 5_ESTUDIANTES asociado al curso seleccionado, con estado EFECTIVO. Solicita nombre, género y RUDE opcional; inicialmente CI y fecha de nacimiento quedan vacíos. Aparece también en los demás módulos de ese mismo curso. No copia notas ni registra ceros en la hoja; si ya hay periodos iniciados, las celdas pendientes se computan como cero por la regla acordada, por lo que puede bajar el promedio grupal y aumentar los reprobados provisionales.
- Si el curso ya existe y se trata del mismo grupo, conviene seleccionarlo, sin volver a crear el curso ni los estudiantes. Un registro independiente con igual nombre no comparte automáticamente los datos ni puede jalar notas de la sábana del otro curso.
- PDF SIE es un botón de **importación de estudiantes**. Se mantiene intacto.

## Qué cambia
Sólo en la tabla centralizadora de Asesoría y su PDF Centralizador se retiran las columnas RUDE y G. Las celdas y encabezados, fila de promedios, líneas sin estudiantes, anchos de PDF y posiciones de encabezados verticales PROM/REP se ajustaron a las dos columnas de identificación restantes (N° y APELLIDOS Y NOMBRES). En el PDF, el espacio liberado amplía las columnas de notas.
Los datos de la ficha, administración, importación SIE, otras exportaciones, seguridad, asistencia y cálculos siguen intactos. El código Apps Script no cambia.

## Instalar
1. Sincronice y haga respaldo antes de actualizar.
2. Aplique este ZIP sobre la carpeta de Fase 4 v1: reemplace sólo los archivos incluidos, sin borrar los restantes. Si aún está en Fase 3, primero aplique el parche original Fase 4.
3. Publique en GitHub: js/asesor.js, js/exportadores.js, js/version.js, sw.js y el nuevo archivo de pruebas. No necesita cambiar index.html ni Apps Script.
4. Abra de nuevo la aplicación o pulse el aviso de actualización. Revise versión 2027-fase4-asesoria-v2 (GitHub puede sustituir la etiqueta por fecha y commit).

## Verificación
1. Asesoría: seleccionar un curso con áreas. Debe verse N° | APELLIDOS Y NOMBRES | materias | PROM/REP, sin RUDE ni G. Debe coincidir el valor de cada nota anterior.
2. Seleccionar un curso sin áreas y/o sin estudiantes. La grilla vacía debe quedar alineada.
3. Marcar/desmarcar periodos y PA, filtrar estudiantes, navegar con teclado y editar una nota de prueba. Confirmar títulos y promedios alineados.
4. Descargar PDF Centralizador con todas las columnas y luego sólo PA. Verificar que RUDE/G no aparezcan, que materias y resúmenes estén alineados y que la fila final de promedios conserve sus valores.
5. En Administración verificar que los valores RUDE y género se conservan. Importar PDF SIE sólo con datos de prueba y confirmar que sus datos se leen como antes.
6. En una copia de prueba, crear un curso y agregar un estudiante. Verificar que ambos aparezcan en Administración y que no se copien notas o estudiantes de otro curso. Si se prueba un alumno nuevo dentro de un curso con notas, comprobar promedio provisional con ceros.
7. Confirmar que el diagnóstico de sincronización de Fase 4 sigue funcionando.

Validación local: 7 pruebas nuevas aprobadas, incluidas tres exportaciones PDF con jsPDF/AutoTable reales; se renderizó y revisó visualmente el PDF de 12 áreas. 277 pruebas satisfactorias en total; dos suites de IndexedDB no se pudieron ejecutar por falta de fake-indexeddb. La sábana se comprobó mediante DOM simulado; todavía debe probarse en tu navegador y sistema real.
