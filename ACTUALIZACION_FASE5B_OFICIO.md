# Fase 5B — ajuste de PDF y descarga móvil
Versión de la aplicación: **2027-fase5b-oficio-v2**.

Parche incremental sobre Fase 5B Visual. No modifica Google Apps Script, las hojas, la estructura de datos, las notas, la asistencia, las reglas de promedio ni la sincronización. Mantenga un respaldo de sus datos y del código actual antes de actualizar.

## Qué cambia
- La opción A3 pasa a **Oficio (8,5 × 13 pulgadas, exactamente 215,9 × 330,2 mm)**, no Legal de 14 pulgadas. Si estaba seleccionada A3, se interpreta como Oficio automáticamente. Habitual = Carta en los informes donde antes era Carta.
- Notas y asistencia: horizontales. Centralizador de asesoría: siempre Oficio horizontal. Boletín anual y ficha individual (docente y familia): verticales, con selección de Carta u Oficio. La selección se conserva en el dispositivo para los PDF del docente; la familia también puede elegir papel.
- Encabezados de PDF: «Nivel» y «Año de escolaridad», con el nombre del año y paralelo. Centralizador no confunde Nivel con Materia. Se conserva la eliminación de RUDE y G del centralizador.
- En Ajustes/Administración > Datos del Docente (Encabezados de Reporte): el nivel de los informes se selecciona por dispositivo. Predeterminado: Secundaria Comunitaria Productiva. Puede elegir Primaria, Inicial u Omitir. Un nivel explícito de curso/colegio, si está disponible, tiene prioridad. No se crea una columna en Sheets ni se sincroniza esta preferencia; en el portal familiar de otro dispositivo se usa el nivel que indique la ficha si existe o Secundaria como predeterminado.
- En Android y otros navegadores móviles se presenta un panel «Archivo listo» después de generar un PDF o Excel. El botón Descargar archivo inicia la descarga mediante un toque; los PDF también tienen Abrir PDF y, cuando el navegador lo admite, Compartir / guardar. Cada archivo nuevo usa un nombre único. Si se espera al servidor y la activación del usuario expira, también se usa el panel en escritorio. Los archivos se generan localmente y no se suben a un servicio extra.
- El panel evita depender de varias descargas automáticas consecutivas. No se puede garantizar cómo responderá el gestor de descargas del Android específico sin probarlo en el equipo.

## Instalación
1. Antes de actualizar, sincronice los cambios pendientes y descargue un respaldo JSON desde Ajustes > Respaldos y una copia del repositorio.
2. Descomprima el ZIP. En el repositorio GitHub Reg2027, sustituya index.html, sw.js, los archivos de la carpeta js y css/presentacion.css por los del ZIP, conservando sus rutas. No borre archivos restantes; no sustituya sus carpetas completas. Las pruebas de tests/ y esta guía son opcionales para publicar. No es necesario editar ni implementar de nuevo Apps Script.
3. Haga commit. Espere a que GitHub Pages termine el despliegue.
4. Abra o recargue la aplicación con internet; acepte el aviso de actualización si aparece. Cierre y vuelva a abrir la aplicación instalada. Compruebe en Ajustes > Respaldos: Versión de la app 2027-fase5b-oficio-v2. No borre los datos del sitio ni desinstale la aplicación para forzar la actualización, especialmente si hay operaciones pendientes.

## Verificación
1. En Notas, seleccione Oficio (8,5 × 13 pulg.). Exporte PDF Notas. En las propiedades del PDF (o diálogo de impresión con escala real), debe medir 33,02 × 21,59 cm. Elija papel personalizado si su impresora no ofrece la medida. Verifique Nivel, Año de escolaridad, Materia, Periodo, nombres y notas. La opción A3 ya no existe.
2. En Asesoría, exporte PDF Centralizador con 1T, 2T, 3T y PA visibles. Debe ser Oficio horizontal, sin RUDE ni G, incluir Nivel y Año de escolaridad. Compare promedios y PA con la tabla. Si el PDF tiene muchas columnas su letra será más pequeña que en A3.
3. Exporte Asistencia (horizontal), Boletín Anual (vertical) y Ficha Individual (vertical). En Oficio vertical las propiedades del PDF deben mostrar 21,59 × 33,02 cm. Compare los datos con el sistema. En la ficha compruebe que conserva la verificación QR cuando hay conexión.
4. Cambie Nivel en Ajustes > Datos del Docente y confirme el cambio en un PDF de prueba. Restablezca el nivel real. El cambio se guarda en el dispositivo; no es necesario sincronizar.
5. En Android (aplicación instalada), abra Notas y toque PDF Notas. En «Archivo listo», toque Descargar archivo. Compruebe en Archivos > Descargas que se guardó. Cierre solo el panel, no la aplicación. Repita 2 veces y compruebe que hay 3 archivos con nombres distintos; abra el segundo y el tercero.
6. Repita desde Asesoría > PDF Centralizador; después pruebe Asistencia, Boletín Anual, Ficha y Excel.
7. Si Descargar archivo falla pero el panel aparece, utilice Abrir PDF o Compartir / guardar y seleccione el gestor de archivos, si el Android lo ofrece. Pruebe también abriendo la misma dirección https://danieldc1984.github.io/Reg2027/ directamente en Chrome y repitiendo descargas sin cerrar Chrome. Si funciona en Chrome y falla en la aplicación instalada, la incidencia se concentra en el manejo de descargas de la PWA. Si falla en ambos, informe qué botón falla y qué sucede (sin mostrar datos de estudiantes). No active permisos indiscriminadamente.
8. Compruebe que el estado de sincronización no cambió y que conserva las notas, estudiantes y asistencias anteriores.

## Pruebas técnicas
- 5 informes reales generados con jsPDF en Carta/Oficio (Centralizador siempre Oficio), tablas comparadas, encabezados y páginas verificados; PDF de Oficio medido a 612 × 936 puntos vertical o 936 × 612 puntos horizontal.
- Simulación de sucesivas descargas Android, PDF y Excel, generación de nombres únicos, compartir archivos y liberación de URLs al cerrar sesión.
- 299 pruebas del sistema aprobadas; 2 suites de almacenamiento no pudieron ejecutarse por faltar fake-indexeddb en el entorno (dependencia de desarrollo, no código de producción). No se probó en un Android físico ni se publicó el parche.
