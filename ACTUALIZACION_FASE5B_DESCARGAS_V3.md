# Fase 5B v3: descargas consecutivas en Android
**Versión:** 2027-fase5b-descargas-v3
**Base:** Fase5B Oficio v2 (ya instalada).

El docente verificó que la primera descarga directa funciona y la segunda no, tanto en Chrome Android como en la aplicación instalada, para PDF y Excel. Abrir PDF y Compartir/guardar sí funcionan. Esto descarta un fallo general al construir el PDF y orienta el diagnóstico al mecanismo de descarga. No descarta una restricción de Chrome sobre descargas repetidas.

## Cambios
- El botón Descargar archivo usa una nueva ruta virtual del service worker con cabecera Content-Disposition: attachment, cuando el navegador y el service worker actualizado la admiten.
- Cada toque emplea una URL privada diferente y un nombre distinto al reintentar desde el mismo panel.
- Se conserva la descarga alternativa mediante enlace blob, Abrir PDF y Compartir/guardar cuando Android los admite.
- El PDF y el XLSX se generan en el dispositivo. La ruta virtual solicita los bytes a la pestaña que los generó; no los envía a un servidor, no los guarda en caché ni los mantiene en el service worker. El enlace deja de estar autorizado al cerrar el panel o bloquear la sesión.
- La confirmación de solicitud del gestor no significa que Android guardó el archivo. Compruebe Archivos > Descargas.
- Se conserva el formato Oficio, el nivel, el centralizador, las notas, la asistencia, el portal familiar y los cálculos. No hay cambios en Google Sheets o Apps Script.

## Instalación
1. Sincronice las operaciones pendientes y descargue el respaldo JSON.
2. Descomprima el ZIP. En el repositorio GitHub Reg2027 sustituya únicamente:
   - sw.js
   - js/descargas.js
   - js/version.js
   - css/presentacion.css
   Las pruebas de tests/ y este instructivo son opcionales para la publicación.
3. Haga commit y espere el despliegue de GitHub Pages. Abra la aplicación conectado a internet. Acepte el aviso de actualización, cierre y vuelva a abrir. Confirme en Ajustes > Respaldos la versión esperada. Si la versión no cambió, espere unos minutos y recargue; no borre los datos del sitio ni desinstale la app.
4. No es necesario volver a publicar Apps Script.

## Verificación en Android
1. En Chrome, entre a la web habitual. Desde Notas pulse PDF Notas. En Archivo listo debe aparecer «Descarga alternativa» después de un instante, señal de que la nueva ruta del service worker se preparó.
2. Pulse Descargar archivo, compruebe que el archivo aparece en Archivos > Descargas. Vuelva al mismo panel y púlselo dos veces más sin regenerar el informe. Debe haber tres archivos válidos con nombres diferentes (al repetir desde el panel se agrega _intento2, _intento3).
3. Cierre únicamente el panel, vuelva a exportar el PDF, y compruebe la nueva descarga.
4. Repita los pasos desde Excel Notas. Abra los archivos .xlsx con Excel/Sheets y compruebe los datos. Pruebe PDF Centralizador y Excel Asistencia.
5. Repita desde la aplicación instalada Android. Si desea, pruebe en modo avión después de que ya esté cargada la aplicación.
6. Si el primer botón sigue bloqueando: pruebe Compartir/guardar y Descarga alternativa. Informe si aparece el texto «El gestor solicitó el archivo» o «No se confirmó que el gestor solicitara el archivo». No hay que compartir datos de estudiantes.
7. Chrome tiene un permiso de descargas automáticas por sitio: compruebe Chrome > Configuración > Configuración de sitios > Descargas automáticas, si está disponible en su versión, y revise si el sitio danieldc1984.github.io está bloqueado. No habilite indiscriminadamente todos los sitios, no desactive protecciones y no borre los datos del sitio.

## Pruebas
- 303 pruebas aprobadas; 2 suites de IndexedDB no se ejecutaron, pues falta la dependencia de desarrollo fake-indexeddb.
- Pruebas específicas: los tres toques dentro del panel tienen rutas y nombres distintos; PDF y XLSX se solicitan sin conexión a una red, con MIME y Content-Disposition adecuados; ruta inválida, archivo no autorizado o tipo imprevisto no se envían a la red ni se guardan en caché.
- Se generaron y reabrieron con SheetJS real los XLSX de Notas y Asistencia, con datos sintéticos, en tres intentos consecutivos.
- No se probó en un Android físico. El gestor de Chrome sigue siendo quien decide si guarda el archivo; el resultado de la descarga directa deberá verificarse en el teléfono.
