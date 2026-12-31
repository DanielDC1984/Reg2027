# Registro de validación — Fase 1

Se ejecutó el código real de Apps Script contra el simulador del proyecto. Se probó el cifrado con Web Crypto de Node.js y se incorporó un simulador pequeño e independiente de transacciones IndexedDB para migrar, bloquear y reabrir la bóveda.

Resultados de la ejecución `npm test`:
- **198 pruebas superadas**.
- **2 archivos de pruebas no ejecutados**: `tests/almacenamiento.test.mjs` y `tests/almacenamiento-integracion.test.mjs`, porque el paquete de desarrollo `fake-indexeddb` no estaba instalado y no estaba disponible en la caché de npm. No es una aprobación del conjunto completo de pruebas.
- Sintaxis de todos los módulos JavaScript y de Apps Script: comprobada.
- IDs HTML, referencias de scripts y archivos precargados: comprobados.
- No se pudo iniciar Chromium en el entorno de ejecución por ausencia del binario. No se afirma una validación visual ni de IndexedDB real en navegador. Realice el plan de aceptación de ACTUALIZACION_FASE1.md.

Nuevas pruebas:
- Mínimo de 7 caracteres: configuración inicial, autenticación, cambio y rechazo de 6 caracteres.
- Rechazo de contraseña débil, cliente antiguo y ausencia de credencial.
- Migración de credencial fuerte a huella con sal; recuperación mediante propietario.
- Bloqueos de sesión, CI y código de familia obligatorio, 5 caracteres aleatorios, HMAC privado, compatibilidad de códigos previos, renovación y revocación, bloqueo persistente y compartido con PDF.
- Asesoría: divisor por área, vacíos como cero sin modificar notas, área no iniciada, cero ingresado, salto de periodos, PGA exacto, equivalencia con PG cuando todos los divisores son iguales, regímenes configurables.
- QR público mínimo, verificación privada autenticada y revocación.
- Rechazo de informes cuyo resumen no coincide con el de la nube.
- Cifrado, descifrado, detección de alteración, contraseña incorrecta y nonce aleatorio.
- Migración de datos y cola, rescates cifrados, cambio de clave, persistencia simulada y conservación de datos heredados cuando falla la transacción.

Las pruebas usan únicamente datos sintéticos. No se realizó acceso al servidor de producción, ni se modificaron hojas o despliegues reales.
