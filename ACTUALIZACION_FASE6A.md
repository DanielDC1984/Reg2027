# Fase 6A — Configuración de áreas y subáreas
Versión: 2027-fase6a-subareas-v1
Base requerida: Fase 5B Guardado v4.

## Alcance
- Las unidades educativas existentes sin el nuevo campo se interpretan como **Sin subáreas**. El valor inicial al crear otra unidad educativa es No.
- En Administración > 5.1 Unidades Educativas y Régimen, se habilita el permiso de usar subáreas por colegio.
- En Administración > 5.4 Cursos y Días de Clase, cada curso del colegio habilitado tiene el botón Subáreas (o la cantidad configurada). Cada área principal permite 0 o de 2 a 20 componentes, nombre y sigla únicos. Los componentes tienen un ID estable.
- En Asesoría, la tabla inferior de áreas permite preparar el catálogo de cada área principal del curso seleccionado, si el colegio tiene habilitada la opción. La configuración de la sábana propia y la de Asesoría aún son independientes; no defina dos veces por ahora la misma subdivisión si se trata de sus propias notas. La vinculación explícita se incorporará en la siguiente fase.
- No se crean registros de estudiantes, notas, actividades ni materias adicionales. Ningún cálculo, informe, PDF o comportamiento de asistencia cambia. No hay todavía selector de subáreas para calificar ni vistas consolidadas.
- Se impide desactivar la opción del colegio mientras haya estructuras configuradas, para evitar ocultarlas accidentalmente. Durante 6A pueden quitarse esas configuraciones sin tocar notas. No se trasladan automáticamente calificaciones históricas.
- Los encabezados MANEJA_SUBAREAS y SUBAREAS_JSON se agregan automáticamente al guardar la tabla correspondiente. No es necesario editar manualmente las hojas ni ejecutar una migración masiva.

## Instalación
1. En la app actual, sincronizar y comprobar que no quedan cambios pendientes. Descargar respaldo JSON y guardar una copia del script actual y del repo. No compartir el respaldo.
2. En Apps Script, reemplazar el contenido del archivo principal con backend/codigo.gs de este ZIP. Guardar. Implementar > Gestionar implementaciones > editar (lápiz) > Nueva versión > Implementar. Mantener la misma implementación /exec; no cambiar credenciales ni permisos. No ejecutar restauraciones.
3. En GitHub, reemplazar index.html, sw.js y js/admin.js, js/asesor.js, js/app.js, js/version.js; agregar js/subareas.js. Conservar las rutas; el archivo backend/codigo.gs es para Apps Script (y puede mantenerse actualizado en el repo si ya lo conserva allí). tests/subareas-fase6a.test.mjs es la prueba opcional; este documento es la guía.
4. Hacer commit y esperar GitHub Pages. Abrir el registro con internet, aceptar actualización si aparece, cerrar y abrir nuevamente. No borrar datos ni desinstalar la PWA. Confirmar la versión en Administración > Respaldos; GitHub Actions puede mostrar fecha/commit de publicación.
5. Sincronizar de nuevo y verificar que no aparecen nuevos rechazos.

## Verificaciones (usar un colegio y un curso de prueba, sin datos reales)
1. En 5.1, observar que todos los colegios existentes aparecen Sin subáreas. Editar uno y verificar No; no hace falta guardarlo. Los cursos de esos colegios no muestran el botón Subáreas.
2. Crear una unidad educativa de prueba. Confirmar que el formulario ofrece No por defecto. Elegir Sí y guardar. Crear 3RO A, MATEMÁTICA. En 5.4 elegir el colegio de prueba y abrir Subáreas. Añadir GEOMETRÍA/GEO, ÁLGEBRA/ALG y ARITMÉTICA/ARI. Guardar. El botón debe mostrar 3 subáreas.
3. Crear otro curso sencillo en el mismo colegio. El botón de configuración está disponible, pero no obliga a subdividirlo. Dejar vacío.
4. En Asesoría elegir el colegio y curso de prueba, agregar un área principal distinta, por ejemplo BIOLOGÍA/BIO. En la tabla inferior de áreas, botón Subáreas, configurar sus componentes. Verificar el catálogo sin modificar notas.
5. Sincronizar, cerrar y abrir. Reabrir las configuraciones y comprobar que nombres, siglas y número se conservaron. Al editar el nombre de un curso o área, su catálogo debe conservarse.
6. Intentar una sola subárea o dos siglas repetidas: se rechaza con mensaje. Intentar desactivar el colegio con estructuras: debe impedirse. Para probar No, quitar antes todas las estructuras de ese colegio de prueba.
7. Revisar uno de los colegios anteriores: misma cantidad de estudiantes, notas y asistencia, mismos PDFs y los mismos promedios de antes. Revisar Respaldos, sin nuevos errores de sincronización. No borrar operaciones rechazadas históricas sin revisarlas.
8. Opcional: en las hojas, después de guardar, verificar encabezados nuevos en 1_COLEGIOS (MANEJA_SUBAREAS), 4_CURSOS y 13_ASESOR_AREAS (SUBAREAS_JSON). Las demás columnas permanecen. Los valores históricos vacíos equivalen a No.

## Pruebas
313 casos aprobados, incluidos 7 de la fase 6A; dos suites previas no pudieron ejecutarse por falta de la dependencia fake-indexeddb. Se simuló el servidor con hojas antiguas y sincronización, respaldo y conservación de datos. No se ha desplegado en su Apps Script/GitHub ni se ha probado en su dispositivo real.

## Fases siguientes
6B: actividades y calificaciones separadas por subárea, promedio consolidado, vinculación explícita con Asesoría y reglas de trimestres.
6C: centralizador detallado/resumido y PDF oficio.
6D: bloques consultivos independientes en sábana (promedios propios, demás subáreas, área madre).
6E: boletines individuales y PDF masivo.
6F: verificación de sincronización, respaldo y escenarios de migración/concurrencia.
