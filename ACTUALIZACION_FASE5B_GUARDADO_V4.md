# Fase 5B v4 — Guardado en Android
Versión: 2027-fase5b-guardado-v4. Base: Oficio v2 o Descargas v3.

La descarga directa y alternativa fallan en el teléfono. «Compartir / guardar» sí funciona para PDF y Excel. Se retira la ruta virtual de v3. En navegadores compatibles ahora aparece «Guardar en el dispositivo», que abre el selector nativo de carpeta/archivo (Chrome Android 132+). Si no existe, Compartir / guardar será la opción principal. Se conserva Abrir PDF; la descarga convencional queda solo para navegadores sin selector ni compartir. Cada guardado sugiere nombre distinto. Solo se confirma el guardado al concluir la escritura. No se suben archivos al servidor; el usuario elige el destino de compartir.

## Actualización
- Sincronice y descargue un respaldo.
- Sustituya en GitHub conservando las rutas: sw.js, js/descargas.js, js/version.js, css/presentacion.css. Las pruebas del ZIP son opcionales; tests/descargas-v3.test.mjs conserva su nombre para reemplazar la prueba de v3 y ahora verifica v4.
- Haga commit, espere GitHub Pages, abra con internet, acepte actualización y vuelva a abrir. Confirme en Ajustes > Respaldos la versión indicada. No borre datos ni desinstale la app.
- No cambie Apps Script ni Google Sheets. Se conservan los informes Oficio, encabezados, notas y cálculos.

## Verificación
1. Desde Chrome Android, genere PDF Notas. Pulse Guardar en el dispositivo, elija carpeta Descargas y toque Guardar en el selector de Android. Verifique el PDF en Archivos. Repita dos veces sin cerrar la app.
2. Repita en Excel Notas y Excel Asistencia; abra los archivos XLSX y compruebe datos. Pruebe desde la app instalada. Verifique también PDF Centralizador.
3. Cancele una vez el selector: debe indicar cancelación y permitir reintentar.
4. Si no aparece el selector o falla, use Compartir / guardar y elija almacenamiento local. Puede actualizar Chrome desde Play Store. No desactive protecciones ni habilite permisos generales de descargas.

306 pruebas aprobadas; dos suites no ejecutadas por falta de fake-indexeddb. Guardados PDF/Excel simulados, XLSX de Notas y Asistencia generados y reabiertos con datos sintéticos. No se probó el selector nativo en Android físico.
