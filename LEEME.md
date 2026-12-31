# Registro de Calificaciones 2027 — guía rápida

## Estructura
- `index.html`, `js/`, `css/`, `vendor/` → la app (PWA, funciona sin internet).
- `backend/codigo.gs` → copia del código de Google Apps Script. **Es la fuente de verdad en el repo**:
  cuando lo cambies, pégalo en Apps Script y crea una *nueva versión* del despliegue.
- `tests/` → pruebas automáticas. Se ejecutan con `npm test` y también en cada subida a GitHub
  (si fallan, el flujo se detiene y no se publica).

## Seguridad — Fase 1 (versión 2)
- No hay PIN predeterminado ni recuperación con una clave pública. Se exige una contraseña de 7 a 128 caracteres que incluya letras y un número o símbolo. Conviene utilizar una frase única de 12 o más caracteres; 7 es el mínimo admitido, no la longitud recomendada.
- El servidor guarda una huella SHA-256 con sal de la credencial (no la contraseña en texto claro). No es un servicio de identidad ni un KDF de contraseñas de servidor especializado. El propietario configura/restablece la credencial desde el editor; consulta la guía de actualización.
- Sesión del servidor: token temporal con caducidad deslizante de 20 minutos y límite absoluto de 8 horas. Token del cliente **solo en memoria**, no en localStorage. La sesión local se bloquea transcurridos 15 minutos sin interacción. Cambiar la contraseña invalida las sesiones anteriores.
- Bóveda local cifrada AES-256-GCM y PBKDF2-SHA256 (600.000 iteraciones). La primera migración requiere inicio de sesión en línea. Solo se suprimen las copias heredadas tras confirmar la transacción de IndexedDB. No hay alternativa de almacenamiento nuevo en texto claro. Las discrepancias entre copias se guardan como rescates cifrados.
- Si se cambió la contraseña en otro dispositivo, ingrese la nueva para la nube y la anterior únicamente para abrir la bóveda de ese dispositivo. Sin la clave anterior no es posible recuperar una bóveda cifrada; no la borre si quedan cambios pendientes.
- Un solo editor por navegador cuando Web Locks está disponible. No abra dos pestañas docentes simultáneamente en navegadores sin dicha API.
- Cinco intentos fallidos bloquean temporalmente mediante CacheService. Los límites son de mejor esfuerzo; el caché de Google puede expirar o desalojar registros.
- El portal familiar requiere CI, fecha exacta y código asignado por el docente. Por defecto consulta y conducta están desactivadas. Genere, renueve o revoque códigos en Administración → Portal de Familias. Entregue cada código por canal privado.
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
- El promedio (PA) depende de cuántos trimestres tienen notas; al aparecer el primer 3T se refrescan TODAS las filas.
- ⚡ Jalar notas de la sábana: muestra cuántas celdas se llenarán y cuántas ya tienen otra nota; por defecto
  conserva lo escrito a mano. Solo importa periodos que ya tienen notas en la sábana (un 0 real se conserva).

### Asesoría: periodos configurables y reglas de promedio
- **Periodos según el régimen del colegio:** Trimestral 3 (1T–3T), Bimestral 4 (1B–4B), Semestral 2 (1S–2S), Anual 1.
  La hoja `14_ASESOR_NOTAS` agrega sola la columna `T4` (no se pierde nada de lo anterior).
- **Cada área:** sus notas de periodo y su promedio anual (PA) son siempre enteros.
- **Promedio general de un periodo** = suma de las notas de TODAS las áreas ÷ cantidad de áreas.
  **Promedio general anual** = promedio de los promedios generales de los periodos.
- **N/A:** si a un estudiante le falta una nota, los promedios que dependen de ella muestran **N/A** y no se calculan
  hasta completarla. Lo que aún no se empezó a calificar queda en blanco (no se llena de N/A).
- Se pueden tener varios centralizadores (por colegio y curso); cada uno usa los periodos de su colegio.
