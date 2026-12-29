# Ingreso con contraseña y código por SMS

> **No activar por separado.** La migración, el hook y la web se prueban juntos antes del despliegue. El alta usa `remata_alta` sin acceso a PostgreSQL. No crear ese rol ni concederle permisos.

Ingresá con usuario y contraseña. Si el navegador no está recordado, escribí el código de seis dígitos que llega al celular registrado. Tenés cinco minutos y hasta cinco intentos. Si vence, volvé a ingresar con contraseña.

Las dos opciones empiezan desmarcadas. Usalas solo en equipos personales.

- **Recordar este equipo por 30 días** evita repetir el SMS, no la contraseña. Vale para esa cuenta y ese navegador. Cerrar sesión no borra el recuerdo; borrar las cookies, cambiar la contraseña o cambiar el teléfono lo invalida. Usarlo no extiende el plazo.
- **Mantener sesión iniciada** conserva la sesión al cerrar el navegador, según los límites de Supabase. Sin marcarla, las cookies duran la sesión del navegador, incluso al renovarse. Algunos navegadores restauran sesiones al reiniciarse: en un equipo compartido, cerrá sesión explícitamente.

`/auth/celular` es solo para crear el acceso de una cuenta anterior sin usuario. Al verificar el código, tanto el registro como el alta anterior usan una cookie `HttpOnly` de `/auth` durante diez minutos. Completá los datos pendientes, confirmá tu usuario y contraseña y volvé a ingresar por `/auth`. Podés repetir la contraseña que elegiste al registrarte. Si tu cuenta ya tiene usuario pero no tiene contraseña, usá `/auth/recuperar`.

La recuperación usa una sesión separada de diez minutos: el código no inicia una sesión normal antes de cambiar la contraseña.

## Activación coordinada

**No desplegar la web sola ni activar el hook con la web anterior.** Probar primero en un proyecto aislado. La configuración local no actualiza el proyecto alojado.

1. Confirmar que `pg_cron` está disponible y que no existen roles de PostgreSQL llamados `remata_pendiente` ni `remata_alta`. No crearlos ni otorgarles permisos. Revisar si hay otro Custom Access Token Hook antes de reemplazar nada.
2. Verificar que el proveedor de SMS sea **Twilio Verify**, que el registro exija confirmación del celular y que la clave de servicio esté disponible solo en el servidor. No copiar todo `supabase/config.toml` al proyecto alojado. No hace falta contratar MFA telefónico; cada SMS puede generar cargos.
3. En una ventana de mantenimiento, impedir nuevos ingresos antes de aplicar `20270125100000_login_sms_equipo.sql` tras las migraciones previas (las ya publicadas llegan hasta `20270123100000_vistas.sql`) y luego `20270125110000_reserva_finalizacion_alta.sql`. La primera migración conserva una sola vez las sesiones vigentes de cuentas habilitadas con nombre de usuario, incluso si no tienen contraseña guardada. No conserva sesiones vencidas, suspendidas o de altas incompletas sin usuario. No volver a ejecutar la captura.
4. En Supabase Auth → Hooks, activar **Custom Access Token** con `public.login_access_token_hook` y desplegar la versión compatible de la web usando HTTPS. No reabrir los ingresos entre la captura y la activación. La continuidad corresponde a cada sesión anterior, no a la cuenta: una nueva sesión de esa misma persona debe pasar los controles habituales. Las cuentas con usuario que no conocen una contraseña pueden definirla mediante la recuperación por SMS.
5. Validar con cuentas de prueba: contraseña correcta sin sesión visible hasta verificar, código erróneo, equipo recordado al volver a entrar, persistencia con y sin la opción, registro, alta anterior y recuperación. Comprobar que PostgREST, Storage y Realtime no concedan acceso privado a una sesión pendiente, incluidos los tags de lives, el registro de vistas, los pagos y las entregas. Como `remata_pendiente` no existe en PostgreSQL, PostgREST rechaza el pedido entero: ni siquiera devuelve lo que ve un visitante. Si un control falla, mantener el acceso cerrado y revisar la configuración; no desactivar solo el hook.

## Si un alta queda pendiente

El alta solo se informa como lista si quedó limpia la marca de cambio de contraseña. Se escribe después de la contraseña y antes del usuario: si falla, Remata avisa que no pudo terminar y la persona puede volver a enviar el formulario, incluso con la misma contraseña. No hace falta soporte.

Una sola solicitud por cuenta puede guardar la contraseña y fijar el usuario. Si dos pestañas envían el formulario, usá las credenciales de la que confirmó el alta. Si ninguna respondió, probá el ingreso antes de volver a enviar.

La reserva no vence automáticamente: ante una escritura incierta, liberar por tiempo permitiría que una solicitud anterior sobrescribiera una posterior. Ante el aviso de conciliación, soporte debe verificar que no haya operaciones en curso, comprobar el estado de Auth y del perfil, y liberar solo la operación correspondiente de `private.finalizaciones_alta` con `reservar_finalizacion_alta` desde el servicio. Nunca pedir la contraseña ni el código.

## Qué controla el servidor

El servidor guarda resúmenes de identificadores aleatorios, no el código ni la contraseña. El hook limita el rol de sesiones nuevas con usuario hasta que Remata aprueba la cuenta y la sesión exactas. La web exige renovar el token y comprobar el rol antes de publicar las cookies. La sesión de alta no es una aprobación. Se necesitan usuario, contraseña y aprobación explícita antes de obtener acceso normal.

Esto controla el acceso a Remata, **no es MFA nativo de Supabase ni otorga `aal2`**. El hook no deshabilita los endpoints de Supabase Auth. No tomar un `getUser()` aislado como autorización de acceso a recursos privados.

## Comprobación local

- En un proyecto Supabase descartable con `project_id = "remata-cutover-local-6421"`, migraciones aplicadas y sin sesiones, ejecutar `node supabase/tests/login-sms-cutover.mjs supabase_db_remata-cutover-local-6421` antes de iniciar sesión. La prueba ejecuta la captura real de la migración con datos sintéticos, invoca dos veces el hook por caso con un evento de renovación simulado y revierte la transacción. No renueva sesiones de Auth.
- Para probar una renovación real, usá otra base descartable antes de aplicar la migración. Abrí una sesión por SMS ficticio con una cuenta habilitada que tenga usuario y no tenga contraseña guardada. Aplicá el corte y activá el hook. Al renovar la sesión, verificá que conserve su identificador y el rol `authenticated`. Una sesión nueva de esa misma cuenta debe tener otro identificador y conservar `remata_pendiente` al renovarse.
- Ejecutar `pnpm test:db` en una base de prueba con las migraciones aplicadas, `pnpm --dir apps/web test`, `pnpm typecheck:web` y `pnpm --dir apps/web lint`. Usar solo números y códigos de prueba con un proveedor ficticio en el entorno aislado.
