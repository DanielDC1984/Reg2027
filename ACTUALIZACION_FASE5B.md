# Reg2027 — Fase 5B: presentación y experiencia de uso

Base: Fase 5A Académica v1, ya verificada. Este ZIP es un parche incremental para superponer a su aplicación existente. **Esta fase NO requiere cambiar código de Google Apps Script, hojas de cálculo, PIN ni configuración de credenciales.** El backend, las fórmulas de notas, asistencia, PGA, almacenamiento cifrado y sincronización se conservan.

## Instalación

1. Sincronice y compruebe que no quedan cambios pendientes; descargue respaldo JSON privado y conserve copia del repositorio de Fase 5A. No suba el respaldo a GitHub.
2. Extraiga el ZIP encima de la raíz del proyecto Reg2027 que contiene Fase 5A, manteniendo las carpetas y reemplazando los archivos coincidentes. No borre archivos que no aparecen en este parche.
3. Publique los archivos modificados y nuevos en GitHub, incluidas las dos carpetas `css` y `js` (respete la estructura), `index.html`, `sw.js` y la prueba nueva. `css/presentacion.css` es independiente del CSS compilado de Tailwind; no lo integre al archivo generado.
4. Espere a GitHub Actions (debe finalizar en verde) y Pages. Abra la aplicación con conexión, pulse Actualizar si aparece o recargue. En Ajustes → Respaldos, compruebe la nueva versión `2027-fase5b-visual-v1` o la versión fechada posterior de GitHub Actions.
5. Sincronice. No borre IndexedDB, almacenamiento local, ni datos del sitio.

## Funcionalidades

- Sábana y Asesoría: **Vista Automática, Compacta o Cómoda**. Automática comienza compacta en escritorio y con celdas mayores en teléfono. Compacta permite ver más filas. Cómoda aumenta el tamaño de celdas para lectura y toque. La elección se guarda solo como preferencia visual del dispositivo y se comparte entre ambos módulos; no afecta las notas.
- **Expandir** en ambos módulos: área de trabajo ampliada, se ocultan herramientas de alta/edición de estructura y filtros, pero se conserva la identificación del curso/periodo y el botón de salida. Se puede salir usando el botón o Escape (si no hay un diálogo abierto). Al navegar a otro módulo, el estado ampliado se cierra automáticamente; no deja oculto el encabezado global. No es pantalla completa nativa.
- Nombres que se ajustan al ancho del equipo y pueden ocupar más de una línea, columnas de número/nombre y encabezados fijos, resaltado de la fila/celda activa, teclado numérico/decimal móvil, altura de tabla según el espacio disponible. En pantallas estrechas, barra inferior desplazable lateralmente sin ocultar módulos.
- Descargas de Excel/PDF de Sábana reunidas en **Descargar informes**. En Asesoría se diferencian Importar PDF SIE y PDF Centralizador. No se cambia la estructura de los archivos Excel.
- Sábana de notas y PDF centralizador: formato Habitual (carta u oficio de 330 × 216 mm respectivamente) o A3 ampliado, elección compartida y local. Se mantiene Habitual por defecto; A3 lleva el sufijo _A3 y se recomienda solo si puede usar esa hoja o leer en pantalla. Imprimir A3 reducido a carta no mejora la legibilidad. En centralizadores muy anchos, seleccionar únicamente los periodos requeridos facilita la lectura; no se modifican notas ni el PGA. Se mantienen RUDE y G fuera del centralizador y su PDF.
- PDF de registro de notas, asistencia y centralizador: encabezado institucional ajustado en filas para textos largos y repetido en cada página; firmas y numeración conservadas. No se cambian los formatos del boletín anual ni de la ficha individual.

## Pruebas a realizar

Use registros ficticios o curso de prueba para editar. No elimine registros reales.

| Prueba | Pasos | Resultado esperado |
|---|---|---|
| Versión | Ajustes → Respaldos y sincronice. | Versión nueva y cero cambios pendientes después de la sincronización. No se necesita nueva implementación de Apps Script. |
| Densidad | Notas → selector Vista → Compacta → Cómoda → Automática. | Cambia altura y tamaño de celdas; valores y promedios iguales. |
| Preferencia | Entre a Asesoría; recargue la aplicación y vuelva a ambos módulos. | Se conserva la elección visual en ambos. |
| Ampliar | En Notas pulse Expandir; verifique identificación de curso/periodo y más espacio. Salga con el botón y repita con Escape. | Se recuperan los filtros y encabezado, sin perder las notas. |
| Ampliar Asesoría | Pulse Expandir, despliegue/oculte las columnas por casillas y salga. | Casillas y salida utilizables; se recupera el formulario de áreas. |
| Regresión de encabezados | Desde la grilla con muchos alumnos y actividades, navegue abajo/arriba/derecha/izquierda con teclado; desplácese también con mouse. | El cursor permanece visible al navegar, sin esconderse bajo encabezado ni nombres. Los nombres y encabezados se mantienen fijos. |
| Selección | En una celda escriba un valor de prueba, luego modifique y borre; restaure el dato. | La celda y nombre de la fila se resaltan. La edición sigue guardando y sincronizando como antes. |
| Teléfono | Abra en orientación vertical y horizontal; pruebe Vista Automática, amplíe, escriba notas y deslice la tabla. Deslice la barra inferior si no caben los 7 módulos. | La tabla, no toda la página, tiene desplazamiento horizontal. Nombres de ancho moderado, teclado accesible, controles accesibles. Si un dispositivo concreto muestra recorte, informe resoluciones/orientación. |
| Informes | Notas → Descargar informes → PDF Notas y Excel Notas. | Descargas habituales funcionan. |
| PDF A3 | Notas → Descargar informes → Formato de PDF de notas → A3 ampliado → PDF Notas; repita PDF Centralizador. | Archivos _A3 de 420 × 297 mm, mismos datos que Habitual, más espacio. Vuelva a Habitual tras la prueba. |
| PDF multipágina | Exporte un curso con suficientes estudiantes para varias páginas: notas, asistencia y centralizador. | Escuela, curso, periodo y título repetidos, firmas y números de página correctos, sin cortar datos institucionales. |
| Asesoría | Compare el centralizador y PDF con la versión anterior. | Sin RUDE ni G. PA y PGA iguales. |
| Offline e integridad | Con aplicación ya actualizada, desconecte internet; pruebe densidad y nota ficticia. Reconecte y sincronice. Revise que no hay nuevos rechazos. | CSS y JS de presentación disponibles sin conexión y la nota se sincroniza normalmente. |
| Fase 5A | Filtre unidad/curso/periodo en Inicio, compare alertas y PGA. | Igual resultado que antes. |

## Validación técnica

- 6 pruebas nuevas aprobadas, incluidas preferencias visuales, salida del modo ampliado, preservación de IDs, cache y PDFs multipágina reales con datos sintéticos.
- 293 pruebas aprobadas de 295 ejecutadas. Dos suites antiguas de almacenamiento no iniciaron por falta de `fake-indexeddb`, declarada en package.json; no se omitieron. GitHub Actions instala dependencias antes de ejecutar tests.
- PDF habitual y A3 generados con jsPDF y AutoTable, renderizados e inspeccionados; prueba confirma el contenido de filas idéntico y encabezado repetido.
- Comparación de archivos confirma `backend/codigo.gs`, `js/calculos.js`, `js/asesoria-calculo.js`, `js/api.js` y `js/storage.js` idénticos a Fase 5A.
- No se pudo probar el diseño en navegador real en este entorno (Chromium sin binario); se verificaron HTML, lógica del DOM simulada y pruebas automáticas. La comprobación visual en su escritorio y teléfono es indispensable.
