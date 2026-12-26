# Pagos con QR y retención, con pago simulado

Estado: **en curso** en local, rama `feat/lives-venta` (planificado el 2026-12-26). Reglas en `docs/pagos-retencion.md`; diseño aprobado en `design/pagos-retencion/`.

## Pedido del usuario

- P1: cobrar con QR y retener el dinero hasta confirmar la entrega, una sola vez para subastas y lives.
- P2: el vendedor cobra con su QR. Si está a nombre de otra persona, Remata lo revisa con el carnet y una foto de ambas personas.
- P3 (2026-12-26, sobre las pantallas y el borrado de fotos): "Está perfecto así". Las fotos de la revisión se borran siempre al decidir, también si se rechaza.

## Cómo se arma

- **Proveedor apagado por defecto.** `moderacion.pagos_config` guarda qué proveedor cobra. Sin proveedor, todo sigue como hoy: el vendedor confirma el pago del live a mano. Solo la base local lo pone en `simulado`.
- **El simulado no puede cobrar en la base publicada.** La función que simula un pago exige que el proveedor sea `simulado`; ninguna migración lo prende.
- **Un pago por intento de cobro** (`public.pagos`): pertenece a una reserva de live o a una orden de subasta, tiene identificador propio y monto y moneda copiados al crearlo.
- **Un solo camino para acreditar**: `moderacion.acreditar_pago(...)`, que después usará también el aviso de la empresa real. Compara identificador, monto y moneda; repetido no hace nada.
- La web habla con un adaptador, como `apps/web/lib/entrega/delivery`.
- El dinero son estados: nada se mueve de verdad.

## Tareas, en orden

- [x] T1 · P1 · Base del cobro: configuración, `pagos`, crear el QR de una reserva y de una orden de subasta, acreditar, vencer, pago tardío; pgTAP
- [x] T2 · P1 · Base de la retención: entrega con foto, "Recibí mi producto", liberación a las 24 horas, reclamo, versión del vendedor y resolución de Remata; pgTAP
- [ ] T3 · P2 · Base del QR del vendedor: carga, vencimiento, comprobación del nombre, revisión con carnets, borrado de fotos y registro de quién las vio; pgTAP
- [ ] T4 · P1 · Comprador: pagar con QR en lives y subastas (`01`)
- [ ] T5 · P1 · Comprador: recibir, confirmar y reclamar (`02`)
- [ ] T6 · P2 · Vendedor: su QR y la revisión (`03`, `06`)
- [ ] T7 · P1 · Vendedor: sus cobros, registrar la entrega y contar su versión (`04`)
- [ ] T8 · P1, P2 · Panel de Remata (`05`)
- [ ] T9 · Estudio y moderador: con proveedor activo, la venta se marca sola y desaparece "Marcar vendido"
- [ ] T10 · Recorrido completo en Chrome con comprador, vendedor y Remata; documentación

## Detalles de T1

- Estados del pago: `pendiente`, `pagado`, `vencido`, `anulado`, `a_devolver`, `devuelto`.
- Reserva de live: el QR vence con la reserva, y los 15 minutos corren desde que el QR está listo. Pagar cierra la venta igual que `confirmar_pago_reserva`: comparten una función interna, no se copia.
- Orden de subasta: se paga en `pago_pendiente`, después de coordinar. Si el QR vence, el comprador pide otro; la orden no se pierde. Pagar la pasa a `pago_confirmado`.
- Soltar una reserva anula su QR.
- Pago tardío en un live: si el producto sigue libre, la venta es de quien pagó; si no, el pago queda `a_devolver`. En una subasta, un segundo pago de la misma orden queda `a_devolver`.
- Con proveedor activo, `confirmar_pago_reserva` y `reportar_pago_reserva` se rechazan.
- Cada quien lee solo los pagos en los que es comprador o vendedor. Las escrituras van por funciones.

- La web tiene que listar columnas al leer `pagos`: `contenido_qr` y `referencia` no son legibles, y `select('*')` falla.

## Pendientes que dejó T1

- T4: avisarle al comprador que su pago tardío se devuelve.
- T9: una venta por pago tardío no crea aviso en `live_avisos` ni actividad.
- Empresa real: si Postgres corta la acreditación por un interbloqueo, reintentar. El vencimiento tiene que consultar antes el estado del QR (marcado en la migración).

## Detalles de T2

- `public.cobros` es el dinero del vendedor, una fila por orden pagada con QR: `retenido`, `frenado`, `por_pagar`, `pagado`, `devuelto`. Lo crea un trigger sobre `ordenes`. El comprador no lo lee.
- `moderacion.liberar_cobro(orden_id)` es la única salida hacia el vendedor: T3 engancha ahí el envío a su QR.
- Funciones de la web: `registrar_entrega`, `confirmar_recepcion`, `abrir_reclamo`, `agregar_info_reclamo`, `responder_reclamo`; de Remata: `casos_remata`, `numeros_remata`, `resolver_caso`, `marcar_pago_devuelto`.
- Fotos en el bucket privado `evidencia-ordenes`, ruta `<uid>/<orden_id>/<uuid>.jpg`, solo JPG. Se suben justo antes de usarlas (sirven 12 horas).
- Si Remata se atrasa, el dinero sigue retenido. Con el vendedor suspendido no se libera solo: decide Remata.

## Pendientes que dejó T2

- T3: antes de enviar el dinero, revisar que el vendedor no esté suspendido.
- T5: probar la subida de fotos por la API de Storage; las pruebas insertan directo en la tabla.
- T5 o T8: tarea que borra las fotos sin usar (`evidencia_huerfana` ya las lista).
- Al devolver, el producto queda fuera de venta: falta decidir cómo lo vuelve a publicar el vendedor.

## Propuesto por el agente, sin confirmar

- "No me llegó" antes de la entrega: desde el horario acordado o, si nunca acordaron uno, a los 3 días de pagar.
- Venta trabada (7 días pagada, sin entrega ni reclamo, y sin horario por venir): aparece en el panel de Remata, que decide. Sin esto el dinero quedaba retenido para siempre.
- Pago tardío con el producto otra vez en subasta y con pujas: hoy se lo queda quien pagó y la subasta se cancela, igual que en una compra a tiempo. Alternativa: devolverle el dinero si ya hay pujas.
- Con la retención activa no se ofrece pago contra entrega: ese dinero no pasa por Remata y no se puede proteger.
- La entrega la registra el vendedor con foto; el caso de Yango queda para cuando esté su integración.
- En las subastas no hay plazo para pagar: hoy tampoco existe.

## Fuera de esta tarea

Conectar una empresa real, publicar las migraciones, desplegar y notificar con la app cerrada.

## Log

- 2026-12-26: plan escrito.
- 2026-12-26: T1 hecha (`20270107100000_pagos_qr.sql`, `48_pagos_qr.test.sql`). Suite completa desde base limpia: 48 archivos, 1531 pruebas. Aparte, 60 choques simultáneos en la base local (pago repetido, tardío, soltar, vencer, dos QR de una orden): nunca dos ventas.
- 2026-12-26: T2 hecha (`20270108100000_pagos_retencion.sql`, `49_pagos_retencion.test.sql`). Suite completa desde base limpia: 49 archivos, 1760 pruebas. Aparte, 50 choques simultáneos (reclamo contra liberación en el límite, reclamar y confirmar, dos decisiones opuestas, confirmar contra devolver, entrega repetida): ningún estado contradictorio.
