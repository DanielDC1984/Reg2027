# Reg2027 — Fase 5A: control académico y organización de Asesoría

**Base:** Fase 4 Asesoría v2 (la que ya quitó RUDE y G de su Sábana y PDF). Parche incremental: no es un sitio web completo. No cambia las fórmulas de notas, redondeos, divisores por área, PG/PGA, seguridad, ni formato de las hojas.

## 1. Instalación segura

1. En la aplicación actual, pulse Sincronizar y compruebe que no quedan cambios pendientes. Descargue un respaldo JSON en Ajustes → Respaldos y guárdelo en un lugar privado. Conserve una copia de su repositorio y del código Apps Script anterior. No publique el respaldo ni comparta datos de estudiantes.
2. Extraiga el ZIP sobre una copia de la carpeta raíz de Reg2027 con Fase 4 Asesoría v2. Acepte reemplazar archivos coincidentes. Conserve el resto de los archivos.
3. Abra `backend/codigo.gs` del ZIP. Copie su contenido completo y reemplace el código actual en Apps Script (no cambie el proyecto, propiedades del script, PIN ni las hojas). Guarde. En Implementar → Administrar implementaciones, edite la implementación actual (lápiz), elija Nueva versión e implemente. Mantenga la URL /exec existente. No ejecute configuraciones de credenciales ni migraciones: no son necesarias.
4. Publique en GitHub los archivos del parche dentro de sus carpetas correspondientes (incluya el nuevo JS, el service worker y la prueba). No reemplace todo el repositorio con este ZIP. Si usa el flujo de GitHub Actions de las fases anteriores, espere que finalice en verde; instala dependencias, ejecuta pruebas, compila CSS y actualiza la versión/caché.
5. Espere publicación de Pages. Abra la aplicación con internet, utilice el aviso Actualizar si aparece o recargue. Compruebe en Ajustes → Respaldos la versión 2027-fase5a-academica-v1 o la fecha/commit posterior generada por Actions. Sincronice. No borre los datos del navegador ni IndexedDB.

## 2. Qué se incorporó

Inicio:
- Unidad educativa, curso/área y periodo: las cifras y tarjetas cambian con la selección. Con Todas las unidades, cada una usa su periodo vigente; seleccione primero una unidad para elegir curso y periodo específico.
- Matrículas activas: cada inscripción cuenta una vez en su curso; no equivale a personas únicas si se repiten en diferentes áreas. No incluye retirados.
- En riesgo: conserva regla previa (nota provisional bajo 51 o asistencia inferior a 80% con al menos tres días registrados del curso, sin contar dos veces al mismo estudiante dentro de un curso). No equivale a reprobación definitiva.
- Nota bajo 51 y nota ≥51: se calculan con la misma nota final de Sábana. Sin actividades evaluadas no hay promedio ni clasificación.
- Notas pendientes: estudiantes con al menos una celda vacía de una actividad regular iniciada (al menos una nota de un estudiante activo, incluido 0). Puntos extracurriculares no son obligatorios y no generan pendientes, aunque sí intervienen en la nota según la fórmula previa. Celdas pendientes = cantidad de celdas, no personas. Un estudiante puede estar en riesgo y con pendientes a la vez.
- Alertas desplegables con todos los estudiantes afectados. Ver notas abre curso/periodo seleccionado; Tomar asistencia conserva fecha Bolivia y periodo de hoy independientemente del filtro académico.
- Al seleccionar un curso/área concreto se despliega una comparación de periodos; si posee áreas de Asesoría, se muestran sus promedios por área/periodo y PA. El PGA es el mismo del centralizador, separado de Sábana. El filtro trimestral de Inicio no recalcula el PGA.
- Cambios sin sincronizar y choques son cifras globales del dispositivo, no filtradas.

Asesoría:
- Al pulsar + junto al selector de curso, si el nombre coincide en la misma unidad, presenta los cursos existentes con su área e ID; opción 1 por defecto. Elegir uno usa el mismo curso y estudiantes, sin copiar ni fusionar datos. Si no existe un curso dedicado de Asesoría, puede elegir 0 y confirmar una creación independiente, sin copiar alumnos/áreas/notas. Con un curso dedicado existente, no permite duplicarlo desde este botón.
- + Estudiante comprueba RUDE en el curso seleccionado (incluye retirados). Si coincide el nombre, pide confirmación de que es un homónimo; con RUDE vacío no se puede garantizar identidad. Puede cancelar cualquier campo. Género M/F o vacío; no se asigna M automáticamente.
- PDF SIE conserva su lector anterior: omite RUDE repetidos, advierte por nombres coincidentes con distinto RUDE y distingue confirmación de servidor, guardado local y rechazo. No sobrescribe datos de estudiantes existentes por coincidencia de nombre.
- El servidor valida las nuevas altas que llevan el indicador de Asesoría incluso si otro dispositivo creó el registro primero. Los lotes SIE con RUDE duplicado se rechazan íntegros en la validación. No cambia los formularios generales de Administración ni repara duplicados históricos. Las altas sin RUDE y las de ortografía distinta requieren revisión humana. Si un alta offline es rechazada, sincronice y revise Ajustes → Respaldos → operaciones rechazadas antes de añadir más datos a ese curso/estudiante. No reingrese cambios rechazados sin comprobar el registro existente.

## 3. Verificación en la aplicación (usar registros de prueba)

| Prueba | Pasos | Resultado esperado |
|---|---|---|
| Instalación | Ajustes → Respaldos, luego Sincronizar. | Versión nueva; cero cambios pendientes tras sincronizar. |
| Filtros | Inicio → una unidad, luego otra; seleccione un curso. | Matrículas, riesgos y pendientes corresponden a la selección; no siguen mostrando el total de todas las unidades. |
| Comparar periodos | En un curso seleccione 1T, 2T y 3T. | Cambian notas, alertas y pendientes. La tabla comparativa resume todos los periodos; sin datos muestra guion. La asistencia de hoy no cambia por elegir otro trimestre. |
| Ver notas | Pulse Ver notas y revise los tres selectores. | Misma unidad, curso/área y periodo escogidos en Inicio. El promedio del curso coincide con las notas finales de la Sábana. |
| Pendiente y cero | En un curso de prueba, deje una actividad regular completamente vacía; en otra registre una nota para un alumno dejando vacío otro. Vuelva a Inicio. Luego escriba explícitamente 0 en la celda vacía. | La actividad totalmente vacía no crea pendientes; la iniciada sí. El estudiante con 0 deja de tener esa celda pendiente, sin que el 0 se convierta en vacío. Los extras no generan pendientes. |
| Alertas | Abra Ver alertas en un curso que tenga varios estudiantes bajo 51 o pendientes. | Se pueden revisar todos, no solo cinco. No es una lista de reprobados definitivos. |
| Reutilizar curso | Asesoría → + (curso), escriba nombre de un curso existente y elija su número. | Se selecciona ese curso, con los mismos alumnos y notas; no aparece otro registro en 4_CURSOS. |
| Alta independiente | Cree un curso de prueba de nombre nuevo. Intente repetirlo con diferencias de mayúsculas y espacios. | Propone reutilizar el curso dedicado; no crea otro independiente igual. |
| RUDE repetido | En el curso de prueba, agregue un alumno ficticio con RUDE. Intente registrar otro con el mismo RUDE. | Se bloquea antes del envío, sin segunda fila. Si repite nombre y cambia RUDE, se advierte sobre homónimo. Cancelar no crea filas. |
| PDF SIE | Con un archivo de prueba autorizado, importe dos veces al mismo curso (evite producción). | Segunda importación omite los RUDE ya existentes. Si hay registros nuevos, indica si el servidor confirmó o están pendientes. |
| PGA | Abra Inicio → curso → Asesoría y compare PGA y tabla de áreas con el centralizador. | Resultados iguales, también al seleccionar otro trimestre en Inicio. RUDE/G siguen ocultos en centralizador y PDF. |
| Offline | En registro de prueba, después de haber cargado la nueva app, desconecte internet. Agregue alumno de prueba sin duplicados, recargue localmente y conecte de nuevo. Sincronice. | Aviso guardado local, operación pendiente y después confirmada. No borre memoria local. |
| Regresión | Cambie y elimine una nota de prueba (restáurela), asistencia de día permitido, sincronice dos veces sin cambios y revise diagnóstico. | Edición y borrado correctos; sin nuevo rechazo. Segunda sincronización incremental si ya hay base válida; no altera promedios anteriores. |

Después de verificar, elimine SOLO el curso y registros ficticios desde Ajustes si ya respaldó: el borrado de cursos incluye sus notas y asistencia. No pruebe con datos de estudiantes reales.

## 4. Pruebas técnicas

`npm install` y `npm test` desde raíz; `npm run build:css` si publica manualmente.
En el entorno local de preparación: 10 pruebas nuevas aprobadas; 287 pruebas aprobadas en total. Dos archivos de pruebas de almacenamiento no pudieron iniciar por ausencia de la dependencia fake-indexeddb (ya declarada en package.json); no se desactivaron. GitHub Actions debe instalarla antes de probar. Se verificó sintaxis JS/Apps Script y regresiones de fórmulas, PDF, integridad y sincronización con servidor simulado. Pendiente confirmar visualmente en navegador real y con su implementación/hojas de prueba. 
