# 24 horas para pagar una subasta ganada

Estado: terminado y guardado en local (2026-12-27). Sin publicar.

## Pedido del usuario

2026-12-27: "Si, la cancelas si no paga en las 24hrs". La propuesta aceptada: si el ganador no paga en 24 horas, se cancela la compra y el vendedor puede volver a publicar el producto.

## Tareas

- [x] P1 · Regla y plan
- [x] P2 · Base: cancelar a las 24 horas y poder volver a publicar
- [x] P3 · Pantallas: plazo visible, compra cancelada y volver a publicar
- [x] P4 · Recorrido en Chrome

## Cómo funciona

- Vale solo para subastas. Los lives ya vencen a los 15 minutos.
- El plazo se guarda en la compra al crearla: 24 horas desde que se crea, si los pagos están activos.
- Con los pagos apagados no hay plazo, y las compras creadas así no lo reciben nunca, ni al activar los pagos: pudieron pagarse y entregarse a mano sin que Remata lo sepa. Si los pagos se apagan con plazos corriendo, esos plazos se borran.
- Una tarea de la base revisa cada minuto. Cancela solo si no entró ningún pago y no queda un QR vigente: si alguien abrió el QR sobre la hora, se espera a que ese QR venza.
- Pasado el plazo no se puede crear otro QR.
- Un pago que entra después de cancelada la compra se devuelve completo y no la revive.
- El vendedor puede volver a publicar enseguida; no hace falta confirmar que tiene el producto, porque nunca lo entregó.
- El comprador ve hasta cuándo puede pagar. Cancelada, los dos ven el motivo.
- Al vendedor se lo avisa "Mis publicaciones" apenas entra, hasta que republica o durante una semana.
- Sin SMS ni sanción para quien no paga: no se pidió.
- Una compra cancelada por falta de pago no cuenta como venta ni como compra en la reputación y los ingresos, y no se puede calificar.
- Si el comprador o el vendedor tiene la cuenta en revisión, el plazo corre igual: nadie pierde plata y el producto no queda trabado.

## Interfaz de la base

- `public.ordenes` suma `vence_pago_en timestamptz`, `cancelada_en timestamptz`, `motivo_cancelacion text` (null o `'sin_pago'`) y `republicado_id uuid`.
- `crear_pago_orden` devuelve `PLAZO_VENCIDO` si pasó `vence_pago_en`, aunque la tarea no haya corrido. Un QR ya vigente se puede seguir viendo hasta que venza.
- `moderacion.cancelar_impagas()`: tarea `cancelar-impagas`, cada minuto.
- `republicar_devuelto(p_orden_id)` acepta también una orden de subasta cancelada con motivo `sin_pago`. Misma respuesta y mismos errores que hoy.
