# Cuaderno Pedagógico Digital 2027 — actualización a Fase 1

## Antes de publicar (imprescindible)

1. En **cada** dispositivo que usa la versión actual, conectarse a internet, sincronizar y comprobar que no queden operaciones o conflictos pendientes. Exportar un respaldo JSON y crear una copia del Google Sheet en Drive. Guardar ambas copias en un lugar privado.
2. Cerrar todas las pestañas y ventanas de la versión anterior. No borrar el almacenamiento del sitio, IndexedDB ni localStorage.
3. Hacer primero el ensayo en una copia de la hoja y un despliegue de prueba. Esta entrega no ha accedido a tu servidor real.

## Actualizar Google Apps Script

Si ya instalaste la Fase 1 y tienes tu contraseña configurada, **solo sustituye el código, guarda y crea una nueva versión de la implementación** (pasos 1, 2 y 5). No repitas los pasos 3 y 4 ni elimines propiedades existentes.

1. Abrir el proyecto Apps Script **vinculado al Google Sheet** actual. Conservar una copia del código anterior.
2. Sustituir el código del backend por `backend/codigo.gs` de este ZIP.
3. Abre **Configuración del proyecto** (engranaje en la barra izquierda) → **Propiedades del script**. Pulsa Añadir propiedad del script o Editar propiedades del script si existe. Escribe `PIN_DOCENTE` en el campo Propiedad y tu propia contraseña en Valor (7 a 128 caracteres con letras y números o símbolos). Pulsa Guardar propiedades del script. No la pongas en el código ni la compartas. Se recomienda usar 12 o más caracteres siempre que sea posible.
4. Regresa al Editor (icono de código), guarda los cambios, elige `configurarCredencialDocente` en el selector de funciones superior y pulsa Ejecutar. Si Google solicita permisos, revisa y autoriza solo tu proyecto. Espera la confirmación de ejecución. Al finalizar, en Propiedades del script desaparecerá PIN_DOCENTE y aparecerá CREDENCIAL_DOCENTE_V2. No copies el hash ni vuelvas a añadir PIN_DOCENTE salvo que necesites establecer una contraseña nueva. Si ya configuraste una contraseña que quieres conservar, no necesitas volver a ejecutar esta función.
5. Ir a Implementar → Administrar implementaciones → editar la implementación actual → Nueva versión → Implementar. Mantener la misma URL /exec si actualizas la implementación existente. Si usas otro despliegue, actualizar `js/config.js` con esa URL.
6. La versión anterior del frontend ya no puede iniciar sesión en el backend nuevo. Publicar la web modificada inmediatamente después.

## Actualizar la web

- Sustituir los archivos del repositorio actual con los de este ZIP (incluidos backend, tests, HTML, JS y service worker). No reemplazar una hoja de datos por una vacía.
- Si utilizas GitHub Actions, normalmente recompila CSS y sella la versión. En tu equipo, puedes ejecutar `npm install`, `npm test` y `npm run build:css`. Las clases CSS nuevas reutilizan estilos de la aplicación; conviene recompilar Tailwind.
- Abrir en HTTPS. Recargar/actualizar la PWA cuando aparezca el aviso. No utilizar “Clear site data” durante la migración.
- Ingresar con la nueva contraseña, con internet. La primera apertura genera la bóveda cifrada y migra los datos conservados en el navegador. Si existían copias discordantes se guardan cifradas como rescates y el sistema avisa.
- Si el dispositivo ya tiene una bóveda fase 1 cifrada con una contraseña anterior, el formulario pide también la **contraseña local anterior**. Nunca se transmite esa contraseña antigua. No borrar la bóveda si tiene notas pendientes.
- Ahora se exige contraseña también después de recargar, cerrar o agotar el tiempo de inactividad.

## Familias e informes

- Administración → Portal de Familias: habilitar la consulta si corresponde. Revisar si se debe mostrar conducta. La configuración explícita anterior se conserva, pero todos los accesos necesitan código.
- Seleccionar cada estudiante, generar código, copiarlo y entregarlo privadamente. El código no se muestra de nuevo; renovar reemplaza al anterior. La familia utiliza únicamente **CI del estudiante + código de 5 caracteres**. No se solicita nacimiento; ese dato se conserva en la ficha. Los códigos anteriores de 32 caracteres siguen siendo válidos hasta renovarlos o revocarlos.
- Al generar el primer código corto, el servidor crea automáticamente la propiedad privada `SECRETO_FAMILIAS_V3`. No la borres, no la cambies ni la publiques; al migrar a otro proyecto debes conservarla de forma segura, o revocar y renovar todos los códigos cortos. No hace falta configurarla manualmente.
- Límite persistente de 5 fallos por CI y 60 fallos globales por ventana de 15 minutos, compartido por consulta y emisión de PDF; no depende de CacheService. Mantén el portal cerrado si no se usa.
- Un QR público informa que el registro de emisión existe y no está revocado; no revela notas ni identidad. Los QR antiguos conservan su formato y los nuevos usan un identificador más largo. El docente puede consultar el resumen registrado o revocarlo con el código en Administración.
- Si una ficha local no coincide con los datos en la nube, no se emite QR. Sin conexión todavía puede generarse PDF no verificable. Esto no constituye firma digital del PDF.

## Centralizador de Asesoría

- Cada área calcula su PA según su último periodo con al menos una nota real de un estudiante activo: primero ÷ 1, segundo ÷ 2, tercero ÷ 3 (y cuarto ÷ 4 para bimestres). Un cero ingresado activa el periodo; si se inicia un periodo posterior, los anteriores cuentan como iniciados.
- Vacíos de periodos iniciados cuentan como 0, sin guardar ni escribir ceros en las celdas. Áreas aún sin notas y periodos futuros se excluyen. Al borrar la última nota de un periodo se vuelve a calcular el divisor.
- PG por periodo: media de las áreas iniciadas en ese periodo. PGA: media de los PA exactos de las áreas iniciadas; si todas las áreas tienen igual número de periodos, coincide con la media de los PG exactos. Se conserva la presentación entera del centralizador y dos decimales en el cuadro de mejores promedios; no se redondea antes de promediar.
- REP considera como 0 los pendientes de periodos iniciados. Los resultados son provisionales hasta completar las notas; se muestra un aviso y el PDF aplica la misma regla. No afecta Sábana ni otros módulos.

## Pruebas de aceptación antes de uso habitual

- Entrar con la contraseña fuerte; comprobar que una incorrecta falla.
- Abrir Sábana, Asistencia, Administración, Asesoría y Rendimiento; comprobar que los datos coinciden con el respaldo.
- Confirmar en Administración → Respaldos: «IndexedDB cifrada (AES-GCM)».
- Cerrar sesión, desconectar internet e iniciar con la contraseña. Hacer una modificación de prueba, cerrar sesión, volver a entrar y confirmar que la cola está presente; reconectar, entrar de nuevo y sincronizar.
- Generar un código familiar de 5 caracteres y probar consulta y PDF con CI + código, CI incorrecto, código incorrecto, renovación y revocación. Verificar el bloqueo luego de 5 fallos.
- En Asesoría, ingresar notas de 1T en dos áreas, iniciar el 2T de una sola área y comprobar los PA, PG y PGA; borrar la última nota del 2T y confirmar que el divisor vuelve a 1.
- Emitir un informe después de sincronizar, comprobar QR público mínimo y consulta docente privada.
- Cambiar contraseña con la actual y verificar que la bóveda se abre con la nueva. Probar el segundo dispositivo con la contraseña local anterior, si es necesario.
- Probar en los navegadores y dispositivos que se usarán realmente.

## Alcance y límites

- Se implementaron controles de Fase 1; no se han corregido todavía la validación integral de notas, las eliminaciones concurrentes, transacciones de restauración ni la sincronización incremental (Fases 2 y 3).
- La contraseña del servidor se almacena con hash y sal; el cifrado local utiliza PBKDF2 y AES-GCM. No hay MFA ni cuentas individuales docentes. El bloqueo docente y de verificación QR basado en caché es de mejor esfuerzo. El límite de familias es persistente, pero el acceso con 5 caracteres ofrece menos entropía que el código largo; no es MFA. El límite global puede bloquear temporalmente consultas legítimas ante numerosos intentos erróneos. Evite compartir códigos y revóquelos si se filtran.
- Cifrado en reposo local: no protege contra un equipo comprometido ni acceso a una sesión abierta. Las versiones antiguas del frontend no pueden iniciar sesión; no es una certificación del software del cliente. En equipos que ya guardaron texto claro pueden subsistir copias históricas del navegador, archivos exportados o copias del dispositivo; no existe borrado físico garantizado.
- IndexedDB y Web Crypto son obligatorios para la app docente. La primera migración necesita internet. No se puede recuperar información exclusivamente local sin la contraseña que cifra su bóveda.
- Un dispositivo desconectado no puede enterarse de una revocación o del cambio remoto de contraseña hasta reconectarse. No compartir dispositivos o contraseñas docentes.
- Validación realizada con servidor Apps Script simulado, Web Crypto real de Node y simulador de transacciones. Dos suites antiguas requieren fake-indexeddb (dependencia no disponible en el entorno). No fue posible ejecutar el navegador real en esta revisión; hay que completar las pruebas de aceptación antes de publicar.
