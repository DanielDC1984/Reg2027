# Registro de Calificaciones 2027 — guía rápida

## Estructura
- `index.html`, `js/`, `css/`, `vendor/` → la app (PWA, funciona sin internet).
- `backend/codigo.gs` → copia del código de Google Apps Script. **Es la fuente de verdad en el repo**:
  cuando lo cambies, pégalo en Apps Script y crea una *nueva versión* del despliegue.
- `tests/` → pruebas automáticas. Se ejecutan con `npm test` y también en cada subida a GitHub
  (si fallan, el flujo se detiene y no se publica).

## Seguridad (resumen)
- El PIN se envía **una sola vez** al iniciar sesión; después se usa un token temporal (6 h sin uso).
- Sin internet, el PIN se verifica localmente con un derivado (nunca se guarda el PIN).
- 5 intentos fallidos de PIN bloquean 15 minutos (también por CI en el portal de familias).
- Si olvidas el PIN o quedas bloqueado, en Apps Script ejecuta:
  - `desbloquearPinDocente` → quita el bloqueo.
  - `restablecerPinPorDefecto` → vuelve al PIN `2026` y cierra todas las sesiones.

## Respaldo y restauración
- Administración → Respaldos: descargar JSON, copia del Sheet en Drive y **restaurar desde un JSON**
  (valida el archivo, crea antes una copia en Drive y exige escribir RESTAURAR). Para el respaldo semanal
  automático ejecuta una vez `instalarRespaldoAutomatico` en Apps Script.

## Si agregas clases de Tailwind nuevas
El flujo de GitHub recompila `css/tailwind.css`. Sin GitHub: `npm install` y `npm run build:css`.

## Conflictos entre dispositivos
- Cada nota, asistencia, nota auxiliar y nota de asesoría guarda una marca `ACTUALIZADO` (columna que
  se agrega sola al final de las hojas 7, 8, 11 y 14 la primera vez que se guarda algo).
- Si dos dispositivos cambian la misma celda con valores distintos, el servidor NO sobrescribe:
  la app muestra una ventana para elegir "Conservar el mío" o "Usar el de la nube".

## Almacenamiento en el dispositivo
- Los datos del cuaderno, la cola sin conexión, las versiones y los conflictos se guardan en **IndexedDB**
  (cientos de MB) en lugar de localStorage (~5 MB). Los datos viejos se migran solos la primera vez.
- Si IndexedDB no está disponible, se usa localStorage como antes. Si falla un guardado, la app avisa.
- Administración → Respaldos muestra el modo, el espacio usado y si está protegido contra borrado automático.

## Interfaz
- **Celular/tableta:** barra inferior con los 6 módulos (se oculta en pantallas grandes, donde sigue el menú lateral).
- **Administración:** tarjetas plegables (solo se ve el título hasta tocarlo; "Expandir todo / Plegar todo").
- **Ancho:** Administración, Conducta e Informes se centran con ancho máximo; la Sábana, Asistencia y Asesoría
  usan todo el ancho porque tienen tablas anchas.
- El año de gestión sugerido al crear una unidad educativa es el del año escolar (desde octubre, el siguiente).
