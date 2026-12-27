# Entrega: días y lugar del vendedor, o coordinan por WhatsApp

Estado: **en curso** en local, rama `feat/lives-venta` (2026-12-27). Reglas en `docs/pagos-retencion.md`, sección "Entrega: la arreglan entre ellos". Reemplaza de `odd/tasks/entrega-horarios.md` todo lo del costo, la aprobación, quién paga, quién faltó y el "envío gratis".

## Pedido del usuario

- P1: "remata no tiene nada que ver con el pago de yango, quien paga el envío lo vamos a dejar que lo coordinen ellos".
- P2: como en TikTok, "el vendedor dice qué día y en qué lugar puede hacer las entregas, y si el comprador no quiere esperar coordinan para el envío en yango o para que el comprador lo recoja".
- P3: coordinan por WhatsApp.
- Sigue vigente: nadie saca fotos para confirmar la entrega y la plata nunca se libera sola.

## Tareas

- [x] T1 · Reglas y plan
- [ ] T2 · Base: puntos de entrega, elección de la entrega y retiro de todo lo del costo
- [ ] T3 · Base: WhatsApp entre las partes
- [ ] T4 · Pantallas del vendedor
- [ ] T5 · Pantallas del comprador y entregas visibles antes de comprar
- [ ] T6 · Panel de Remata, SMS y textos
- [ ] T7 · Recorrido en Chrome con los tres roles

## Cómo funciona

- **Puntos de entrega**: el vendedor carga día de la semana, desde, hasta y lugar. Son públicos: la pantalla lo avisa y aconseja un punto de encuentro, no la casa. Puede no cargar ninguno: entonces todo se coordina por WhatsApp.
- **Primero se paga y después se elige**, en lives y en subastas.
- **Entrega habilitada**: la compra está pagada; o es una subasta y no hay proveedor de pagos activo (hoy es así en producción: sin esto nadie podría coordinar). Nunca si la orden está cancelada.
- **Elegir**: el comprador elige una fecha concreta de un punto (`forma = 'punto'`) o "No quiero esperar" (`forma = 'coordinar'`). Lo puede cambiar las veces que quiera hasta que se marque la entrega. El vendedor no lo cambia: le escribe por WhatsApp.
- La orden **copia** lugar y horario: si el vendedor edita sus puntos, lo elegido no cambia.
- **Fechas ofrecidas**: hora de Bolivia, inicio entre 3 horas y 7 días más 3 horas desde ahora; así cada punto aparece siempre una vez.
- **Marcar entregado**: el vendedor, en cualquier momento con la compra pagada, aunque el comprador no haya elegido. No hay riesgo: la plata no sale sin el "Sí" del comprador o la decisión de Remata.
- **"Todavía no"**: con la entrega marcada, enseguida. Sin marcar: si eligió un punto, desde que termina la franja; en cualquier otro caso, a los 3 días de pagar. En todos los casos, a los 7 días de pagar.
- **Remata revisa**, en orden: reclamo, vendedor suspendido, 24 horas sin respuesta, 14 días desde el pago sin entrega.
- **Recordatorio** a los dos, 1 hora antes, solo si eligió un punto.
- **WhatsApp**: el número es el verificado (`auth.users.phone`), nunca `usuarios.telefono`, que se puede editar. No depende de `mostrar_telefono`. La pantalla avisa que la otra persona también ve el número propio.
- Una subasta sin pagar queda esperando el pago, como hoy. **Por decidir con el usuario**: cuánto esperar y qué pasa con el producto.

## Interfaz de la base

Migración `20270119100000_entrega_whatsapp.sql`. Todas las funciones pueden devolver `{ok:false, code}` con `SIN_SESION` y `CUENTA_RESTRINGIDA`; las que reciben una orden, `ORDEN_NO_ENCONTRADA`.

- `public.puntos_entrega(id uuid, vendedor_id uuid, dia smallint 1..7 (1 = lunes), desde smallint, hasta smallint, lugar text)`. Lectura para `anon` y `authenticated`; se escribe solo con la función.
- `guardar_puntos_entrega(p_puntos jsonb [{dia,desde,hasta,lugar}])` → `{ok}`. Reemplaza la lista entera; vacía es válida; máximo 14. `lugar` sin espacios sobrantes, de 5 a 120 caracteres. Errores: `PUNTOS_INVALIDOS`, `LUGAR_INVALIDO`, `PUNTOS_REPETIDOS` (mismo día, horas y lugar).
- `entregas_disponibles(p_orden_id)`, partes → `{ok, habilitada, entregas: [{punto_id, inicio, fin, lugar}]}`, ordenadas por inicio.
- `elegir_entrega(p_orden_id, p_forma 'punto'|'coordinar', p_punto_id default null, p_inicio default null)`, comprador → `{ok, estado}`. Repetir lo mismo devuelve ok sin avisar de nuevo. Errores: `NO_DISPONIBLE` (no habilitada), `ENTREGA_YA_REGISTRADA`, `RECLAMO_ABIERTO`, `ORDEN_CERRADA`, `FORMA_INVALIDA`, `ENTREGA_NO_DISPONIBLE`.
- `coordinacion_entrega` suma `forma`, `horario_fin`, `lugar`; `horario` es el inicio. Con `coordinar`, los tres últimos quedan null. Se va `paga_envio`.
- `contacto_orden(p_orden_id)`, partes → `{ok, telefono}` de la otra persona, solo dígitos con 591. Errores: `NO_DISPONIBLE` (no habilitada, orden cancelada o la otra cuenta restringida), `SIN_TELEFONO` (sin número verificado).
- `marcar_entregado`: ya no devuelve `TODAVIA_NO` ni `SIN_ENVIO_PEDIDO`. `confirmar_recepcion`, `informar_no_llego`, `abrir_reclamo` y `resolver_caso` conservan su forma.
- `crear_pago_orden` acepta la subasta sin haber elegido entrega.
- `casos_remata` pierde `faltas_comprador`, `faltas_vendedor` y `envios`; suma `forma`, `horario`, `horario_fin`, `lugar`. Desaparece el caso `envios_fallidos`.
- Tipos de SMS que quedan: `recordatorio, te_llego, reclamo, horario_cambiado, resuelto`. `horario_cambiado` va solo al vendedor, cuando el comprador cambia una entrega que ya había elegido.

Se eliminan: `envios`, `envios_config`, `envios_franjas`, `envios_inicio`, `ordenes.envio_gratis` y todas las funciones, triggers y tareas que solo servían para eso, más `guardar_envios`, `horarios_disponibles`, `elegir_horario`, `cambiar_horario` y `direccion_retiro`.

## Datos anteriores

Las direcciones de retiro **no** se convierten en puntos: eran privadas. Las coordinaciones viejas confirmadas pasan a `forma = 'coordinar'` y conservan sus datos. Los avisos pendientes de tipos eliminados se borran.
