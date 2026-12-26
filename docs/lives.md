# Lives: ventas en vivo

Cómo funcionan, cómo verlos en tu computadora y qué hace falta para activarlos.
Historial de decisiones y pruebas: `odd/tasks/lives-venta.md` y `odd/tasks/lives-lista-y-moderadores.md`. Diseños: `design/lives-venta/`, `design/lives-lista/` y `design/lives-moderadores/`.

## Reglas de venta

- Cualquier usuario con el celular verificado puede transmitir. **No hay pujas dentro del live.**
- El **primero que toca "Comprar"** reserva el producto al precio que ve. El vendedor no elige a quién vender. Un mensaje en el chat no reserva.
- El comprador tiene **15 minutos**. El reloj solo se detiene cuando el **vendedor confirma que recibió el pago**; ahí se crea la orden (comisión 7 %, mínimo Bs 5). La confirmación no se puede deshacer.
- Si se vence o la libera, el producto vuelve a la venta y esa persona no puede reservarlo de nuevo en ese live.
- Las reservas siguen vigentes aunque el live termine.
- **Se paga antes de coordinar la entrega.** Es una excepción a la regla 2 de `CLAUDE.md`, solo para lives.
- Si el producto está en subasta, la subasta queda **en pausa** durante la reserva. Con pago se cancela y se avisa a los postores; sin pago sigue con el tiempo que le quedaba.
- El precio del live tiene que superar la puja más alta. Si cambia antes de que llegue el toque, no se reserva y se muestra el precio nuevo.
- Lo que se carga rápido y no se vende queda en "Mis publicaciones" como **"Sin publicar"**, con un botón para subastarlo.

## Lista de productos

- El vendedor arma la lista antes de empezar o durante el live, con precio y descripción, y la ordena con botones de subir y bajar. La descripción es opcional para el vendedor y para quien modera; solo la exige un producto ya publicado en Remata.
- Cuando alguien toca "Comprar", el siguiente entra solo a los **5 segundos**. El vendedor puede frenarlo ("Esperar") o adelantarlo ("Pasar ya"), y también pasar o mostrar otro cuando quiera.
- Los siguientes se ven como **"Próximamente"** y no se pueden comprar hasta que salen. Lo que ya salió y no se vendió se puede seguir comprando sin cambiar la pantalla.
- Si no se paga y ya se había pasado a otro producto, vuelve al final de "Siguientes" y se avisa al vendedor.
- Un producto reservado o vendido no se edita ni se quita. Quitar uno de la lista no borra la publicación.

## Moderadores

El vendedor los suma desde el estudio, sin límite de cantidad. Los permisos se combinan y valen **para un solo live**:

| Permiso | Qué puede hacer |
|---|---|
| Chat | Escribir con el distintivo "Moderador" y ocultar mensajes, salvo los del vendedor |
| Productos | Agregar del catálogo del vendedor, cargar nuevos, editar, quitar y ordenar |
| Marcar vendido | Confirmar que llegó un pago. **No se deshace.** Empieza apagado |

- Se invita **por nombre de usuario**, sin mandar nada: a la persona le aparece una franja en cualquier página de Remata (se revisa cada 10 segundos) y, revisando cada 5, en `/lives`, en `/lives/ayudar` y en la pantalla de un live donde ya no ayuda. Desde ahí acepta y vuelve a entrar cuando quiera; a `/lives/ayudar` también se llega desde el perfil.
- Quien rechaza no puede ser invitado otra vez por usuario a ese live; le queda el enlace.
- También se puede invitar con un enlace para una sola persona, que deja de servir al aceptarlo, anularlo o terminar el live. A quien ya ayudó se lo vuelve a sumar con un toque.
- Qué sale en pantalla lo deciden el vendedor y quien tenga el permiso **Productos**: puede pasar al siguiente o elegir uno. En las dos pantallas "Pasar al siguiente" está siempre a la vista: sin productos nuevos, recorre los que ya salieron y no se vendieron; si no queda ninguno, se apaga y lo explica. El pase automático usa solo productos nuevos. Frenar o adelantar el pase automático sigue siendo del vendedor. Las publicaciones, las ventas y la comisión quedan a su nombre.
- Quien modera no puede comprar en ese live. Al confirmar pagos ve producto, precio y nombre corto del comprador, nunca su teléfono ni la orden.
- El vendedor cambia permisos o quita a alguien con efecto inmediato, y ve quién hizo cada cambio en "Actividad reciente". Terminado el live, solo él puede confirmar los pagos pendientes.

## Topes

3 reservas abiertas por comprador, 10 lives por vendedor en 24 h, 5 mensajes cada 10 s, 5 MB por foto y 60 fotos por usuario en 24 h.

## Verlo en tu computadora (datos de muestra)

En PowerShell, desde la carpeta del proyecto:

```powershell
$env:NEXT_PUBLIC_MOCK_MODE = "true"
pnpm dev:web
```

- `http://localhost:3000/lives`: lo que ve el comprador.
- `http://localhost:3000/lives/estudio`: lo que ve el vendedor. Pide permiso para la cámara y simula compradores.
- `http://localhost:3000/mis-subastas`: "Sin publicar" y ventas en lives.

Con datos de muestra las dos pantallas no están conectadas entre sí: para probar un vendedor y un comprador de verdad hace falta la base local (`pnpm db:start`) y dos cuentas. La cámara funciona en `localhost` o con HTTPS; desde el teléfono, la dirección `http://` de la computadora no sirve.

Para volver al modo normal, cerrá esa ventana de PowerShell.

## Variables (solo servidor)

| Variable | Uso |
|---|---|
| `LIVE_VIDEO_PROVIDER` | `mock` o `ivs`. Por defecto `mock` fuera de producción e `ivs` en producción, donde `mock` se rechaza |
| `IVS_ACCESS_KEY_ID`, `IVS_SECRET_ACCESS_KEY` | Usuario de AWS solo para esto |
| `IVS_REGION` | Por defecto `us-east-1` |
| `LIVES_LIMPIEZA_SECRET` | 32 caracteres o más, al azar. Protege `POST /api/lives/limpieza` |

También usa `SUPABASE_SERVICE_ROLE_KEY`, que ya existía.

## Activarlos en producción (pendiente)

Nada de esto está hecho. Cada paso necesita autorización explícita.

1. **Pago**: sin empresa de pagos, el comprador ve cuánto y a quién pagarle, pero no cómo. El QR por reserva está hecho y probado con pagos simulados; falta elegir y conectar la empresa: ver `docs/pagos-retencion.md`.
2. **AWS**: cuenta con IVS y un usuario con `ivs:CreateChannel`, `ivs:GetChannel`, `ivs:StopStream` e `ivs:DeleteChannel`. Los permisos no se probaron con una cuenta real. Definir un presupuesto con alerta.
3. **Vercel**: cargar las variables de arriba.
4. **Base**: comprobar que `pg_cron` esté habilitado y que el límite global de archivos de Storage sea de 5 MB o más. Aplicar las migraciones desde `20261223100000` hasta `20270111100000` junto con el deploy: el chat nuevo necesita las dos partes. `postgres` tiene que poder crear un trigger en `storage.objects`.
5. **Corte automático del video y limpieza diaria de fotos**: en el SQL Editor, con la dirección pública de la app y el mismo secreto de `LIVES_LIMPIEZA_SECRET`:

   ```sql
   select vault.create_secret('<dirección de la app>/api/lives/limpieza', 'lives_limpieza_url');
   select vault.create_secret('<el mismo secreto>', 'lives_limpieza_secret');
   ```

   Si ya existen, usar `vault.update_secret`: un `create_secret` que falla deja el secreto en los registros. Sin estos dos valores la tarea no hace nada y el video de un live terminado puede seguir costando.
6. **Prueba**: terminar un live de prueba y comprobar que `net._http_response` tenga estado 200 y que el canal ya no exista en AWS.

## Límites conocidos

- Sin empresa de pagos, si el vendedor no confirma dentro de los 15 minutos, un comprador que pagó a tiempo igual pierde el producto. Con el cobro por QR activo no pasa: la venta se marca sola.
- Si AWS crea un canal y la respuesta se pierde, puede quedar un canal sin dueño. El registro dice `Revisar remata-live-<id>.`: hay que borrarlo a mano.
- El pase automático corre en el estudio: si el vendedor lo cierra, el siguiente no entra solo.
- Si el vendedor y un moderador ordenan la lista a la vez, queda el último cambio guardado.
- Las fotos de los productos se pueden ver con el enlace exacto, aunque el producto sea un borrador.
- Una invitación sin enlace no usa Realtime: aparece en la relectura siguiente, sin recargar (hasta 10 segundos).
- Un live que empieza con `/lives` ya abierto aparece solo. Sin nada para ver, llega por Realtime y pasa al frente; mirando otro, se suma al final con una revisión cada 10 segundos (`alAire` y `suscribirAlAire` en la fuente del feed).
- Al marcar vendido se cierran solas las hojas de pago del vendedor, del moderador y del comprador, lo haya hecho quien lo haya hecho. Si el moderador está confirmando otro producto, su hoja queda abierta.
- Dos dispositivos del mismo vendedor transmitiendo a la vez solo generan una advertencia.
- Sin probar: IVS real, teléfonos reales, Safari y las fotos HEIC.

## Avisos de compras

La foto de perfil se elige en `/perfil` y se ve en la barra, junto al nombre del vendedor en el live y en el chat; sin foto quedan las iniciales. Se guarda recortada en cuadrado y sin datos de ubicación en el bucket público `fotos-perfil`, con un nombre al azar: la ruta no lleva el id de la cuenta porque el chat no revela quién es cada autor. `live_mensajes.autor_foto` sigue los cambios de `usuarios.foto_perfil`, y al cambiar o quitar la foto se borra el archivo anterior. Hasta 20 fotos por día. La web lee `foto_perfil` en cada sesión: la migración va antes que el deploy.

Quien toca "Ya no lo quiero" o deja vencer el pago no puede reservar otra vez ese producto en ese live. El vendedor y los moderadores con "Productos" ven a esas personas en "No pueden volver a comprar" y las habilitan con "Dejar que vuelva a comprar" (`listar_sin_recompra_live`, `permitir_recompra_live`; marca `live_reservas.rehabilitada_en`). Quien compra recibe el aviso sin recargar. Si vuelve a soltarlo, queda bloqueado de nuevo.

Cuando alguien compra, avisa que pagó o toca "Ya no lo quiero", la base guarda un aviso en `live_avisos` (disparador `live_reservas_avisar`). Lo leen el vendedor y cualquier moderador activo mientras dure el live, sin importar sus permisos. No incluye teléfono ni id del comprador.

- `components/lives/avisos-reservas.tsx` lo muestra como cartel en el estudio y en la pantalla del moderador: hasta tres a la vez, 12 segundos cada uno, con vibración si el teléfono la permite y sin sonido, porque el micrófono lo pasaría al live.
- Al confirmarse la venta se guarda un aviso `venta` (`20270103100000_lives_avisos_venta.sql`): no se muestra, cierra el cartel de esa compra.
- Con el cobro por QR activo nadie confirma nada: al entrar el pago se guarda `pago_qr` en lugar de `venta` (`20270111100000_pagos_avisos.sql`). Se muestra, dice que quedó vendido y lleva a la lista. Los avisos de compra dejan de abrir la ventana para registrar el pago, y "Marcar vendido" no se ofrece ni se muestra.
- Llega por Realtime y se relee cada 10 segundos. Al entrar no se repiten los avisos viejos.
- El cartel se toca. Compra y pago abren la ventana para registrar el pago de esa reserva; una cancelación abre la lista del live. Al moderador sin el permiso que hace falta ("Marcar vendido" o "Productos") solo le informa. Si la reserva ya se cerró, lo dice.
- Con otra ventana abierta, el pago se abre encima y al cerrarlo se sigue donde se estaba, sin perder una carga a medio hacer. Los carteles se mudan dentro de la ventana que está adelante, porque una ventana modal bloquea los toques de afuera.
- Los avisos del comprador en el feed también se tocan: "confirmó tu pago" lleva a `/mis-ordenes`; un plazo vencido o una reserva cancelada, a los productos de ese live. El aviso de pago pendiente ya abría su pago.
- Si vence el plazo sin pago no hay aviso de cancelación: el vendedor ya lo ve en el estudio.
- Solo aparece con esas pantallas abiertas. No hay notificaciones del teléfono con Remata cerrada.
