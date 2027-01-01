# Registro de Calificaciones 2027 — guía rápida

## Estructura
- `index.html`, `js/`, `css/`, `vendor/` → la app (PWA, funciona sin internet).
- `backend/codigo.gs` → copia del código de Google Apps Script. **Es la fuente de verdad en el repo**:
  cuando lo cambies, pégalo en Apps Script y crea una *nueva versión* del despliegue.
- `tests/` → pruebas automáticas. Se ejecutan con `npm test` y también en cada subida a GitHub
  (si fallan, el flujo se detiene y no se publica).

## Fase 4 — optimización del rendimiento (v1)
- Inventario y nombres de hojas reutilizados sólo durante la ejecución de Apps Script, lectura de cada tabla en su rango de datos y formateo reutilizado de fechas Date repetidas.
- Inicialización de módulos al abrirlos; después de una sincronización se actualiza el visible y los demás al entrar.
- Administración → Respaldos → Última sincronización: modo, resultado, tiempo, tamaños de JSON y bloques actualizados, sin F12. La medición es sólo de la sesión.
- Véase ACTUALIZACION_FASE4.md y VALIDACION_FASE4.md para instalación, pruebas, comparación y límites. Conserva arquitectura, reglas y controles anteriores.
 
## Fase 3 — rendimiento y sincronización (v1)

- Sincronización incremental por tabla/bloques de notas y asistencia, con huellas sobre la copia real y recuperación completa automática. Descarga completa manual en Administración → Respaldos.
- Escritura dirigida a filas en calificaciones, asistencia y rúbricas. Los lotes con borrados o estructura histórica irregular conservan el mecanismo de compactación anterior.
- Agrupación acotada de operaciones offline distintas; preservación de conflictos, revisiones y rechazos.
- Índices de cálculo reutilizados; los promedios no cambian. Actualización de todas las filas visibles afectadas al activar/desactivar una actividad evaluada.
- Consulte ACTUALIZACION_FASE3.md y VALIDACION_FASE3.md. No se eliminan datos ni se requieren cambios de contraseña.

## Fase 2 — integridad de datos (v4)

- Registro de asistencia limitado a hoy y días pasados (hora de Bolivia); fechas futuras visibles y bloqueadas, con opción de borrar registros futuros existentes. También se valida en el servidor y en la restauración.
- Indicador de sincronización no modal con pendientes y rechazos; motivo visible en Respaldos; navegación de grilla ajustada a encabezados y columnas fijas.
- Validación centralizada de notas, asistencia, referencias e importación; lotes inválidos se rechazan antes de escribir. Puntaje directo según dimensión; ponderado, extracurricular y auxiliares/Asesoría, 0–100.
- Para evitar que cambios antiguos resuciten registros, la hoja privada `17_CONTROL_BORRADOS` conserva identificadores y versiones de borrados. No editarla ni eliminarla. El cliente descarga las versiones, pero no agrega notas ficticias.
- Las operaciones rechazadas se conservan localmente, en el registro disponible en Administración → Respaldos. El archivo de exportación contiene datos privados; no se reenvía automáticamente.
- Restauración: valida primero, crea copia en Drive, revierte escrituras ante errores recuperables, y bloquea la aplicación si la recuperación queda incompleta. La revisión nueva evita reaplicar colas de dispositivos desactualizados. Las notas y reglas familiares de la Fase 1 no cambian.
- Véase `ACTUALIZACION_FASE2.md` para instalación, recuperación y limitaciones. No se modifican directamente las hojas de producción ni la contraseña.

## Seguridad — Fase 1 (familias y Asesoría v3)
- No hay PIN predeterminado ni recuperación con una clave pública. Se exige una contraseña de 7 a 128 caracteres que incluya letras y un número o símbolo. Conviene utilizar una frase única de 12 o más caracteres; 7 es el mínimo admitido, no la longitud recomendada.
- El servidor guarda una huella SHA-256 con sal de la credencial (no la contraseña en texto claro). No es un servicio de identidad ni un KDF de contraseñas de servidor especializado. El propietario configura/restablece la credencial desde el editor; consulta la guía de actualización.
- Sesión del servidor: token temporal con caducidad deslizante de 20 minutos y límite absoluto de 8 horas. Token del cliente **solo en memoria**, no en localStorage. La sesión local se bloquea transcurridos 15 minutos sin interacción. Cambiar la contraseña invalida las sesiones anteriores.
- Bóveda local cifrada AES-256-GCM y PBKDF2-SHA256 (600.000 iteraciones). La primera migración requiere inicio de sesión en línea. Solo se suprimen las copias heredadas tras confirmar la transacción de IndexedDB. No hay alternativa de almacenamiento nuevo en texto claro. Las discrepancias entre copias se guardan como rescates cifrados.
- Si se cambió la contraseña en otro dispositivo, ingrese la nueva para la nube y la anterior únicamente para abrir la bóveda de ese dispositivo. Sin la clave anterior no es posible recuperar una bóveda cifrada; no la borre si quedan cambios pendientes.
- Un solo editor por navegador cuando Web Locks está disponible. No abra dos pestañas docentes simultáneamente en navegadores sin dicha API.
- Cinco intentos fallidos de docente bloquean temporalmente mediante CacheService. Los límites son de mejor esfuerzo; el caché de Google puede expirar o desalojar registros.
- El portal familiar requiere CI del estudiante y código asignado de 5 caracteres. Los códigos de 32 caracteres anteriores siguen vigentes hasta su renovación. Los códigos cortos se guardan como HMAC privado y el bloqueo persistente limita fallos (5 por CI y 60 en total por ventana de 15 min). Por defecto consulta y conducta están desactivadas. Genere, renueve o revoque códigos en Administración → Portal de Familias. Entregue cada código por canal privado.
- El QR público informa únicamente si existe un registro de emisión vigente y su fecha; admite QR anteriores. Los nuevos informes tienen un identificador más largo y su resumen se contrasta con la nube. El docente puede consultar el resumen privado o revocar un QR. El QR no es una firma digital del archivo PDF ni prueba que este no haya sido editado.
- Hojas adicionales: `15_ACCESOS_FAMILIA` guarda las huellas de códigos; `16_AUDITORIA_SEGURIDAD` registra accesos exitosos y operaciones sensibles sin contraseñas, CI ni notas. Proteja el acceso al Sheet y sus copias. No se sincronizan esas hojas a los clientes ni se incluyen en JSON.
- Los PDF, Excel y respaldos JSON descargados siguen siendo archivos sin cifrar. Guárdelos de forma privada. Los respaldos Drive deben conservar permisos privados.
- Consulte **ACTUALIZACION_FASE1.md** para desplegar sin poner en riesgo las notas pendientes.

## Respaldo y restauración
- Administración → Respaldos: descargar JSON, copia del Sheet en Drive y **restaurar desde un JSON**
  (valida el archivo, crea antes una copia en Drive y exige escribir RESTAURAR; la escritura todavía no es una transacción integral). Para el respaldo semanal
  automático ejecuta una vez `instalarRespaldoAutomatico` en Apps Script.

## Si agregas clases de Tailwind nuevas
El flujo de GitHub recompila `css/tailwind.css`. Sin GitHub: `npm install` y `npm run build:css`.

## Conflictos entre dispositivos
- Cada nota, asistencia, nota auxiliar y nota de asesoría guarda una marca `ACTUALIZADO` (columna que
  se agrega sola al final de las hojas 7, 8, 11 y 14 la primera vez que se guarda algo).
- Si dos dispositivos cambian la misma celda con valores distintos, el servidor NO sobrescribe:
  la app muestra una ventana para elegir "Conservar el mío" o "Usar el de la nube".

## Almacenamiento en el dispositivo
- La primera apertura autenticada migra los datos previos desde IndexedDB o localStorage a la bóveda cifrada.
- Administración → Respaldos muestra el modo, el espacio usado y el estado de persistencia.
- Si hay diferencias entre copias anteriores, puede descargarlas desde Administración → Respaldos. La descarga queda sin cifrar y no restaura automáticamente los datos.
- No borre los datos del sitio sin sincronizar y respaldar primero.

## Interfaz
- **Celular/tableta:** barra inferior con los 6 módulos (se oculta en pantallas grandes, donde sigue el menú lateral).
- **Administración:** tarjetas plegables (solo se ve el título hasta tocarlo; "Expandir todo / Plegar todo").
- **Ancho:** Administración, Conducta e Informes se centran con ancho máximo; la Sábana, Asistencia y Asesoría
  usan todo el ancho porque tienen tablas anchas.
- El año de gestión sugerido al crear una unidad educativa es el del año escolar (desde octubre, el siguiente).

## Inicio, logo y portal de familias
- **Inicio:** resumen del día por curso (promedio del periodo vigente, estudiantes en riesgo por nota < 51 o
  asistencia < 80 %, asistencia de hoy, cambios sin sincronizar y choques pendientes). Los umbrales están en `js/inicio.js`.
- **Logo:** Administración → Datos del docente. Se reduce y se guarda en este dispositivo; sale en la cabecera
  de los PDF (sábana, asistencia, centralizador, boletín anual e informe individual).
- **Portal de familias:** Administración → 5.0.3. Se puede desactivar la consulta en línea o solo ocultar la conducta.
  Por defecto las consultas y la conducta están desactivadas. Los códigos de verificación anteriores siguen siendo reconocidos, sin mostrar información personal públicamente.

## Actualizaciones de la app
- Al abrir la app (y cada 30 min o al volver a la pestaña) se busca una versión nueva. Si la hay, aparece el aviso
  "Hay una versión nueva — Actualizar". Esto funciona aunque GitHub Actions no haya corrido.
- Administración → Respaldos muestra la **versión de la app** instalada (la sella GitHub Actions en `js/version.js`).
- Si la app parece "vieja": DevTools → Application → Service Workers → Unregister y Cache Storage → borrar `reg-calificaciones-*`.
  **No** use "Clear site data" sin haber sincronizado antes: borra también los datos locales.

## Boletín de familias y PDF de la ficha
- **Detalle solo del periodo en desarrollo** (si no hay uno en curso, el último iniciado). De los demás periodos se
  muestran únicamente promedios, subtotales por dimensión, % de asistencia y conteo de conducta. El recorte se hace
  en el servidor: las actividades y fechas de otros periodos no viajan a la familia.
- El docente puede ver y exportar todo en detalle con la casilla "Mostrar y exportar el detalle de TODOS los periodos".
- **Asistencia:** misma regla en el módulo de Asistencia, la ficha, el boletín de familias y el Inicio
  (`calcularAsistenciaPeriodo`): clases = fechas distintas con llamada de lista en el curso; sin marca = no asistida.

## Asesoría (centralizador)
- El cálculo vive en `js/asesoria-calculo.js` (sin pantalla, con pruebas); `js/asesor.js` solo dibuja y guarda.
- Notas: se aceptan enteros y decimales con coma o punto (75,5 → 76); lo que no sea 0 a 100 (abc, -5, 150) se rechaza
  con aviso, nunca se convierte en otra nota. Al pegar desde Excel, las celdas inválidas se omiten y se informa cuántas.
- El promedio (PA) depende del último periodo iniciado de cada área; al aparecer la primera nota de un periodo se refrescan todas las filas.
- ⚡ Jalar notas de la sábana: muestra cuántas celdas se llenarán y cuántas ya tienen otra nota; por defecto
  conserva lo escrito a mano. Solo importa periodos que ya tienen notas en la sábana (un 0 real se conserva).

### Asesoría: periodos configurables y reglas de promedio
- **Periodos según el régimen del colegio:** Trimestral 3 (1T–3T), Bimestral 4 (1B–4B), Semestral 2 (1S–2S), Anual 1.
  La hoja `14_ASESOR_NOTAS` agrega sola la columna `T4` (no se pierde nada de lo anterior).
- **Cada área:** divisor independiente, según el último periodo con al menos una nota de un estudiante activo; cero real cuenta como nota. Hasta ese periodo los vacíos cuentan como 0, sin alterar las celdas. Los periodos posteriores y áreas sin ninguna nota se excluyen.
- **PG por periodo** = media de notas de las áreas iniciadas en ese periodo.
- **PGA** = media de los PA exactos de las áreas iniciadas. Se redondea solo para mostrar enteros en el centralizador; clasificación de mejores promedios con precisión completa (dos decimales visibles). REP incluye los vacíos de periodos iniciados como cero; resultados provisionales hasta completar notas.
- Se pueden tener varios centralizadores (por colegio y curso); cada uno usa los periodos de su colegio.
