# Ingreso con contraseña y código por SMS

> **No activar por separado.** La migración, el hook y la web se prueban juntos antes del despliegue. El alta usa `remata_alta` sin acceso a PostgreSQL. No crear ese rol ni concederle permisos.

Ingresá con usuario y contraseña. Si el navegador no está recordado, escribí el código de seis dígitos que llega al celular registrado. Tenés cinco minutos y hasta cinco intentos. Si vence, volvé a ingresar con contraseña.

Las dos opciones empiezan desmarcadas. Usalas solo en equipos personales.

- **Recordar este equipo por 30 días** evita repetir el SMS, no la contraseña. Vale para esa cuenta y ese navegador. Cerrar sesión no borra el recuerdo; borrar las cookies, cambiar la contraseña o cambiar el teléfono lo invalida. Usarlo no extiende el plazo.
- **Mantener sesión iniciada** conserva la sesión al cerrar el navegador, según los límites de Supabase. Sin marcarla, las cookies duran la sesión del navegador, incluso al renovarse. Algunos navegadores restauran sesiones al reiniciarse: en un equipo compartido, cerrá sesión explícitamente.

Si pediste muchos códigos seguidos, el ingreso te lo dice: esperá un momento antes de intentar de nuevo. La recuperación y `/auth/celular` responden siempre igual, exista o no la cuenta y haya límite o no: si el código no llega, esperá unos minutos antes de pedir otro.

`/auth/celular` es solo para crear el acceso de una cuenta anterior sin usuario. Al verificar el código, tanto el registro como el alta anterior usan una cookie `HttpOnly` de `/auth` durante diez minutos. Completá los datos pendientes, confirmá tu usuario y contraseña y volvé a ingresar por `/auth`. Podés repetir la contraseña que elegiste al registrarte. Si tu cuenta ya tiene usuario pero no tiene contraseña, usá `/auth/recuperar`.

La recuperación usa una sesión separada de diez minutos: el código no inicia una sesión normal antes de cambiar la contraseña.

## Activación coordinada

**Este procedimiento es incremental.** El historial esperado antes del corte incluye `20270125100000_login_sms_equipo.sql`, `20270125110000_reserva_finalizacion_alta.sql`, `20270126100000_fotos_subasta.sql`, `20270127100000_verificacion_identidad.sql`, `20270128100000_controles_alta.sql`, `20270128110000_cierres_fallidos.sql` y `20270128120000_tags_version.sql`. Confirmar que la única pendiente sea `20270129100000_conciliar_reserva_alta.sql`. Probar primero en un proyecto aislado. La configuración local no actualiza el proyecto alojado.

1. Antes de tocar la base o la web, verificar ese historial y confirmar en Supabase Auth → Hooks que **Custom Access Token** esté activo con `public.login_access_token_hook`. El historial no acredita el estado del hook. **Si el historial difiere, el hook falta, está apagado o apunta a otra función, detener el despliegue y revisar el plan; no activar ni reemplazar nada siguiendo esta guía.** Confirmar que `pg_cron` está disponible y que no existen los roles PostgreSQL `remata_pendiente` ni `remata_alta`. No crearlos ni otorgarles permisos.
2. Verificar que el proveedor de SMS sea **Twilio Verify**, que el registro exija confirmación del celular y que la clave de servicio esté disponible solo en el servidor. No copiar todo `supabase/config.toml` al proyecto alojado. No hace falta contratar MFA telefónico; cada SMS puede generar cargos.
3. Abrir la ventana de mantenimiento **antes de tocar la base**. Desactivar **Phone** en Supabase Auth → Providers y cerrar las rutas web que inician o completan altas y recuperaciones. Apagar Phone frena el ingreso con contraseña, el código SMS y el registro con celular; las sesiones abiertas se siguen renovando. Confirmarlo primero en el proyecto aislado. No dar por terminadas las escrituras ya iniciadas: esperar a que terminen las altas y recuperaciones en curso, y conciliar las escrituras dudosas antes de reabrir.
   - Aplicar solo `20270129100000_conciliar_reserva_alta.sql`. Conserva los registros y los permisos de la función anterior y elimina la toma automática por antigüedad. Agrega la fase previa y la transición de `preparar_finalizacion_alta` (solo servidor); verificar que PostgREST la reconoce antes de abrir el acceso. No reaplicar las migraciones registradas.
   - En el corte original, `20270125100000_login_sms_equipo.sql` conservó **una sola vez** las sesiones vigentes de cuentas habilitadas con usuario, incluso sin contraseña guardada. No conservó sesiones vencidas, suspendidas o de altas incompletas sin usuario. No repetir la captura.
4. Mantener activo `public.login_access_token_hook` y desplegar la web compatible por HTTPS. No reactivar **Phone** ni reabrir las rutas hasta confirmar que el hook sigue activo y que la web nueva está desplegada. La continuidad del corte original corresponde a cada sesión anterior, no a la cuenta: una sesión nueva debe pasar los controles habituales. Las cuentas con usuario que no conocen una contraseña pueden definirla mediante la recuperación por SMS.
5. Para las pruebas de ingreso, reactivar **Phone** solo con acceso restringido a los operadores de prueba tanto en Auth como en la web. Si no se puede aislar el tráfico de prueba, detener el corte y definir cómo hacerlo antes de continuar. Reabrir al público únicamente si pasan todos los controles. Validar con cuentas de prueba: contraseña correcta sin sesión visible hasta verificar, código erróneo, equipo recordado al volver a entrar, persistencia con y sin la opción, registro, alta anterior y recuperación. Comprobar que PostgREST, Storage y Realtime no concedan acceso privado a una sesión pendiente, incluidos los tags de lives, el registro de vistas, los pagos y las entregas. Como `remata_pendiente` no existe en PostgreSQL, PostgREST rechaza el pedido entero: ni siquiera devuelve lo que ve un visitante. Si un control falla, mantener el acceso cerrado y revisar la configuración; no desactivar solo el hook.

## Cómo volver atrás

**La reversión incremental no borra sesiones ni ejecuta SQL destructivo.** Mantener el hook activo y conservar la función de reserva sin vencimiento, sus reservas y la protección del celular confirmado.

1. Desactivar **Phone** y bloquear las rutas de alta, ingreso y recuperación. Esperar a que terminen las solicitudes en curso, incluidas las recuperaciones ya verificadas que aún pueden cambiar la contraseña o publicar una sesión. Si no se puede confirmar el cierre de las escrituras, mantener el acceso cerrado y seguir la conciliación autorizada. No liberar reservas por antigüedad.
2. Volver solo a una versión web validada con el hook actual, la reserva sin vencimiento y la conciliación de altas. Si no hay una versión compatible, mantener el acceso cerrado en lugar de desactivar el hook o revertir la migración.
3. Si la versión de destino no admite el nuevo aviso de equipo no recordado, esperar a que venzan los desafíos SMS emitidos por la versión saliente (cinco minutos desde el último envío) e indicar a esas personas que reinicien el ingreso. No confundir este plazo con la duración de una reserva de alta, que no vence.
4. Repetir la validación restringida del paso 5 de activación antes de reabrir al público. No volver a capturar sesiones.

**No desactivar solo el hook.** Las sesiones que solo pasaron la contraseña podrían recibir acceso completo al renovarse. Volver al flujo anterior al SMS no es una reversión incremental: requiere un plan separado, autorizado y ensayado que drene las operaciones y revoque las sesiones no aprobadas antes de desactivar el hook.

## Riesgo que queda

Quien conoce la contraseña de una cuenta puede cambiarla directamente contra Supabase Auth sin el código SMS. No entra a Remata, pero el titular tiene que recuperar el acceso por SMS.

El celular confirmado ya no se puede cambiar desde Supabase Auth, ni con una sesión ni con la API de administración. Remata no tiene una función para cambiarlo. Si hace falta, soporte verifica la identidad de la persona y lo cambia como `postgres` desde el editor SQL, en Auth y en el perfil:

```sql
begin;
update auth.users set phone = '591XXXXXXXX' where id = '<id de la cuenta>';
update public.usuarios set telefono = 'XXXXXXXX' where id = '<id de la cuenta>';
commit;
```

El cambio revoca los equipos recordados y los códigos pendientes de esa cuenta; no cierra las sesiones abiertas.

## Si un alta queda pendiente

Si dos pestañas intentan completar un perfil al mismo tiempo, solo la primera guarda los datos. Para crear el acceso, una sola operación por cuenta puede escribir la contraseña y fijar el usuario. Remata comprueba primero que el usuario esté libre. Solo cuando Auth confirma que guardó la contraseña o que ya tiene esa misma contraseña, Remata guarda el usuario y limpia la marca de cambio obligatorio en una sola actualización, si aún no hay usuario.

- **Dos solicitudes simultáneas:** la segunda no escribe ni libera nada. «Continuar» lleva al ingreso normal si hay otra solicitud reciente en ejecución en la misma instancia y sin incidencia registrada, o si el usuario ya quedó definido. El servidor ofrece la consulta solo cuando el alta queda sin confirmar, no cuando rechaza la contraseña y confirma que la reserva se liberó. En ese caso, corregí la contraseña y volvé a guardarla. Si la otra instancia aún no terminó, usá **Consultar estado del alta** y después **Volver a consultar**. Esta consulta GET es independiente del formulario, no reenvía la contraseña, no toca la reserva y no crea una sesión. Solo confirma el alta con el perfil verificado. Si la otra pestaña ya borró la cookie o Auth revocó el código, ofrece el ingreso normal sin afirmar que el alta terminó. Una reserva reciente por sí sola no basta. No confirma el alta ni inicia sesión. Si no se reconoce la solicitud o no termina, contactar a soporte. El límite de cinco minutos solo afecta el mensaje, nunca permite tomar una reserva.
- **Se perdió la respuesta al reservar o al iniciar la escritura:** si el servidor aún no llamó a Auth, intenta liberar únicamente la reserva de esa cuenta y operación. Solo si confirma la liberación muestra «No pudimos iniciar el alta. Intentá de nuevo.». Si no puede confirmarla, deriva a soporte. Nunca aplicar esta limpieza automática si Auth pudo recibir el cambio de contraseña.
- **Fallo confirmado al guardar el usuario:** guardar la contraseña en Auth cierra la sesión del alta. Pedí un código nuevo en `/auth/celular` antes de repetir el alta; podés usar la contraseña ya guardada.
- **Escritura sin confirmar, reserva anterior o liberación sin confirmar con el alta incompleta:** incluso si Auth rechazó la contraseña, no indicar un reintento mientras no se confirme la liberación. Remata muestra «No pudimos confirmar el alta. Contactá a soporte antes de volver a intentar.» sin enlace ni indicación de ingresar. La reserva no vence ni se puede tomar por antigüedad. El servidor intenta marcar la operación exacta con `marcar_alta_incierta` para que `alta_en_curso` no la presente como una solicitud normal en otra pestaña. Si la marca falla, consultar los registros: la falta de marca no prueba que se pueda liberar la reserva.

**Conciliación (solo soporte autorizado).** Verificar la identidad de la persona. Correlacionar el identificador de cuenta y el UUID de la operación en los registros del servidor con la reserva privada y el estado actual de Auth y del perfil. Los registros de alta no incluyen contraseña, celular ni nombre de usuario. Consultar `usuario_id`, `operacion` y `escritura_iniciada` en `private.finalizaciones_alta` como operador autorizado.

- **`false` (antes de escribir):** si el proceso se interrumpió, ejecutar como `postgres` únicamente `select private.cancelar_previa_alta(id_de_cuenta, uuid_de_la_operacion);` con los identificadores exactos. Si devuelve `true`, pedir un nuevo código. La operación cancelada ya no puede iniciar la escritura: antes de llamar a Auth debe ganar la transición atómica con esa misma reserva. Si devuelve `false`, releer el estado y no forzar la liberación. No separar la comprobación y el borrado.
- **`true` (escritura posible):** incluye todas las reservas anteriores al cambio y las de versiones sin transición. Confirmar que la operación original y cualquier escritura en curso ya terminaron; ni la edad de la reserva ni un timeout lo prueban. Si no se puede verificar, mantener la reserva y escalar. No fijar el usuario ni limpiar la marca a mano para simular el éxito.

Solo tras confirmar el fin de las escrituras en esta segunda fase, un operador autorizado puede usar `public.reservar_finalizacion_alta(id_de_cuenta, uuid_de_la_operacion, true)` con la operación titular exacta. Si devuelve `false`, no forzar la liberación: revisar de nuevo el estado. Si el alta ya quedó completa, indicá el ingreso normal o la recuperación según corresponda; si sigue incompleta, indicá pedir un código nuevo en `/auth/celular`.

## Qué controla el servidor

El servidor guarda resúmenes de identificadores aleatorios, no el código ni la contraseña. El hook limita el rol de sesiones nuevas con usuario hasta que Remata aprueba la cuenta y la sesión exactas. La web exige renovar el token y comprobar el rol antes de publicar las cookies. La sesión de alta no es una aprobación. Se necesitan usuario, contraseña y aprobación explícita antes de obtener acceso normal.

Esto controla el acceso a Remata, **no es MFA nativo de Supabase ni otorga `aal2`**. El hook no deshabilita los endpoints de Supabase Auth. No tomar un `getUser()` aislado como autorización de acceso a recursos privados.

## Comprobación local

**Ensayo incremental.** Usar una base Supabase local descartable que ya tenga registradas las migraciones hasta `20270128120000_tags_version.sql`, incluidas las dos del 25 y las tres del 28. Mantener activo el hook previsto para el despliegue. Con una cuenta de prueba y una reserva sintética de más de una hora, intentar tomarla con otra operación mediante `public.reservar_finalizacion_alta` como `service_role` dentro de una transacción y revertirla con `ROLLBACK`. Antes del cambio devuelve `true`. Aplicar solo `20270129100000_conciliar_reserva_alta.sql` (por ejemplo, `pnpm exec supabase migration up --local` si es la única pendiente). Repetir la prueba: debe devolver `false`. Recién entonces ejecutar `supabase/tests/database/60_reserva_finalizacion_alta.test.sql` completo: usa funciones nuevas. La reserva antigua debe seguir bloqueando incluso después de un intento ajeno de liberarla; su titular puede liberarla y recién ahí se permite el reintento. No reiniciar la base para este ensayo ni volver a ejecutar la captura. Con la web nueva y SMS ficticios, comprobar también dos envíos concurrentes, un fallo confirmado con código nuevo y una escritura incierta sin reintento automático.

**Ensayo del corte original.**

- En un proyecto Supabase descartable con `project_id = "remata-cutover-local-6421"`, migraciones aplicadas y sin sesiones, ejecutar `node supabase/tests/login-sms-cutover.mjs supabase_db_remata-cutover-local-6421` antes de iniciar sesión. La prueba ejecuta la captura real de la migración con datos sintéticos, invoca dos veces el hook por caso con un evento de renovación simulado y revierte la transacción. No renueva sesiones de Auth.
- Para probar una renovación real del corte original, preparar otra base local nueva y descartable con el historial anterior a `20270125100000_login_sms_equipo.sql`. Solo en esa base aislada, desactivar temporalmente **Custom Access Token** antes de abrir la sesión previa al corte. Abrir una sesión por SMS ficticio con una cuenta habilitada que tenga usuario y no tenga contraseña guardada. Aplicar la migración de captura una sola vez y activar `public.login_access_token_hook` antes de renovar. La sesión previa debe conservar su identificador y el rol `authenticated`. Una sesión nueva de esa misma cuenta debe tener otro identificador y conservar `remata_pendiente` al renovarse. No apagar el hook para el ensayo incremental ni en el proyecto enlazado.
- Ejecutar `pnpm test:db` en una base de prueba con las migraciones aplicadas, `pnpm --dir apps/web test`, `pnpm typecheck:web` y `pnpm --dir apps/web lint`. Usar solo números y códigos de prueba con un proveedor ficticio en el entorno aislado.
