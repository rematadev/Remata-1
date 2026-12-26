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
- [x] T3 · P2 · Base del QR del vendedor: carga, vencimiento, comprobación del nombre, revisión con carnets, borrado de fotos y registro de quién las vio; pgTAP
- [x] T4 · P1 · Comprador: pagar con QR en lives y subastas (`01`)
- [x] T5 · P1 · Comprador: recibir, confirmar y reclamar (`02`)
- [x] T6 · P2 · Vendedor: su QR y la revisión (`03`, `06`)
- [x] T7 · P1 · Vendedor: sus cobros, registrar la entrega y contar su versión (`04`)
- [x] T8 · P1, P2 · Panel de Remata (`05`)
- [x] T9 · Estudio y moderador: con proveedor activo, la venta se marca sola y desaparece "Marcar vendido"
- [x] T10 · Recorrido completo en Chrome con comprador, vendedor y Remata; documentación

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
- Una venta por pago tardío no queda en la actividad del live. El aviso a vendedor y moderadores se resolvió en T9.
- Empresa real: si Postgres corta la acreditación por un interbloqueo, reintentar. El vencimiento tiene que consultar antes el estado del QR (marcado en la migración).

## Detalles de T2

- `public.cobros` es el dinero del vendedor, una fila por orden pagada con QR: `retenido`, `frenado`, `por_pagar`, `pagado`, `devuelto`. Lo crea un trigger sobre `ordenes`. El comprador no lo lee.
- `moderacion.liberar_cobro(orden_id)` es la única salida hacia el vendedor: T3 engancha ahí el envío a su QR.
- Funciones de la web: `registrar_entrega`, `confirmar_recepcion`, `abrir_reclamo`, `agregar_info_reclamo`, `responder_reclamo`; de Remata: `casos_remata`, `numeros_remata`, `resolver_caso`, `marcar_pago_devuelto`.
- Fotos en el bucket privado `evidencia-ordenes`, ruta `<uid>/<orden_id>/<uuid>.jpg`, solo JPG. Se suben justo antes de usarlas (sirven 12 horas).
- Si Remata se atrasa, el dinero sigue retenido. Con el vendedor suspendido no se libera solo: decide Remata.

## Pendientes que dejó T2

- T5 o T8: tarea que borra las fotos sin usar (`evidencia_huerfana` ya las lista).
- Al devolver, el producto queda fuera de venta: falta decidir cómo lo vuelve a publicar el vendedor.

## Detalles de T3

- `public.qr_vendedor`: `faltan_fotos`, `en_revision`, `aprobado`, `rechazado`, `cancelado`, `dado_de_baja`. Hay que listar columnas: `contenido` no es legible.
- Vendedor: `cargar_qr_cobro`, `enviar_fotos_qr` (seis rutas en orden: vendedor y después titular; frente, dorso, con carnet), `cancelar_qr_cobro`, `mi_qr_cobro`.
- Remata: `qr_por_comprobar`, `abrir_foto_qr`, `aprobar_qr_cobro`, `rechazar_qr_cobro`, `dar_de_baja_qr_cobro`. No se aprueba un QR ajeno sin haber abierto las seis fotos actuales (`FALTA_VER_FOTOS`).
- Buckets privados `qr-cobro` (2 MB) y `revision-qr` (5 MB), ruta `<uid>/<uuid>.jpg`, solo JPG.
- Todo QR nuevo espera la comprobación antes del primer pago, también el propio. Un cambio rige 24 horas después de aprobarse; si no hay otro sirviendo, al aprobarse.
- Del carnet del titular queda solo una huella HMAC.

## Pendientes que dejó T3

- T6: avisar en la web que hubo un cambio de QR, con la opción de cancelarlo. La pantalla "Listo para cobrar" tiene que decir que falta comprobar el nombre.
- T8: volver a leer la imagen del QR y compararla con `contenido`; abrir las fotos con `download()`, nunca con una URL firmada; mostrar los cobros `por_pagar` que esperan un QR; el titular repetido se sabe recién al aprobar.
- T8: tarea del servidor que borra fotos (`fotos_qr_para_borrar`, después `confirmar_fotos_qr_borradas`), junto con `evidencia_huerfana`. "Ya borramos las fotos" se muestra solo si `fotos_borradas` es verdadero.
- Antes de publicar: revisar que Postgres no registre los parámetros de `aprobar_qr_cobro`, que llevan el número de carnet.
- Las imágenes de QR reemplazadas no se borran.

## Pendientes que dejaron T4 y T6

- Si el usuario confirma sacar el pago contra entrega, `/ordenes/[id]` todavía lo menciona.
- Falta probar con capturas reales de Yape, Yolo y bancos, y con la cámara de un teléfono.

## Pendientes que dejaron T5 y T7

- Lo que el comprador agrega a un reclamo le puede tardar hasta 30 segundos en aparecer al vendedor.
- En la lista de Mis órdenes, un reclamo abierto se ve como "Entregado"; el detalle sí dice "Pago frenado".
- "No me llegó" antes de tiempo se puede escribir, y recién al enviarlo la base explica por qué todavía no.
- Con la cuenta suspendida, la base no deja leer los cobros: la pantalla lo dice y no promete una liberación automática.

## Pendientes que dejó T8

- No hay botón para dar de baja un QR ya aprobado; la base sí tiene la función (`dar_de_baja_qr_cobro`).
- El panel no pide un QR nuevo ni manda avisos: cuando falta el QR, solo lo informa.
- Una devolución nueva puede tardar hasta 30 segundos en aparecer.
- Un administrador que es parte de la venta ve los botones, y la base le rechaza la decisión.
- "Ya borramos las fotos" no se muestra: al decidir, el borrado todavía no ocurrió. El panel dice que se borran cuando se decide.
- Si la imagen del QR no coincide con el código o no se puede leer, no se puede aprobar: solo rechazar.
- Al publicar hay que configurar el borrado (`docs/pagos-retencion.md`); sin eso, los carnets no se borran.

## Pendientes que dejó T9

- Si con el QR activo se guardan los permisos de un moderador, pierde "Marcar vendido"; si después se apagan los pagos, hay que volver a dárselo.
- Quien ya tenía la pantalla abierta se entera de que los pagos se activaron en la relectura siguiente. Si antes intenta confirmar, la base lo rechaza y la pantalla lo explica.
- Los avisos salen solo con el estudio o la pantalla de moderador abiertos, igual que antes.

## Propuesto por el agente, sin confirmar

- "No me llegó" antes de la entrega: desde el horario acordado o, si nunca acordaron uno, a los 3 días de pagar.
- Venta trabada (7 días pagada, sin entrega ni reclamo, y sin horario por venir): aparece en el panel de Remata, que decide. Sin esto el dinero quedaba retenido para siempre.
- Pago tardío con el producto otra vez en subasta y con pujas: el usuario decidió devolver el dinero; la subasta sigue. Sin pujas, se lo queda quien pagó y la subasta se cancela.
- Producto devuelto: el usuario decidió que se puede volver a publicar. El vendedor confirma que lo tiene y se crea una copia sin publicar, porque un producto admite una sola subasta.
- Con la retención activa no se ofrece pago contra entrega: ese dinero no pasa por Remata y no se puede proteger.
- La entrega la registra el vendedor con foto; el caso de Yango queda para cuando esté su integración.
- En las subastas no hay plazo para pagar: hoy tampoco existe.

## Fuera de esta tarea

Conectar una empresa real, publicar las migraciones, desplegar y notificar con la app cerrada.

## Log

- 2026-12-26: plan escrito.
- 2026-12-26: T1 hecha (`20270107100000_pagos_qr.sql`, `48_pagos_qr.test.sql`). Suite completa desde base limpia: 48 archivos, 1531 pruebas. Aparte, 60 choques simultáneos en la base local (pago repetido, tardío, soltar, vencer, dos QR de una orden): nunca dos ventas.
- 2026-12-26: T2 hecha (`20270108100000_pagos_retencion.sql`, `49_pagos_retencion.test.sql`). Suite completa desde base limpia: 49 archivos, 1760 pruebas. Aparte, 50 choques simultáneos (reclamo contra liberación en el límite, reclamar y confirmar, dos decisiones opuestas, confirmar contra devolver, entrega repetida): ningún estado contradictorio.
- 2026-12-26: T3 hecha (`20270109100000_pagos_qr_vendedor.sql`, `50_pagos_qr_vendedor.test.sql`). Suite completa desde base limpia: 50 archivos, 1958 pruebas. Subidas, lecturas y borrado reales por la API de Storage en la base local: 38 comprobaciones, sin fallas (también las fotos de entrega y reclamo de T2). Aparte, 24 choques simultáneos entre confirmar, aprobar o dar de baja el QR y el envío automático.
- 2026-12-26: T4 hecha (`lib/pagos/`, `components/pagos/`, `components/lives/feed/pago-qr-hoja.tsx`). Recorrido en Chrome contra la base local, sin fallas: QR leído desde la pantalla y desde el PNG guardado, paso automático a pagado, soltar, vencer, pago tardío con devolución o venta, y orden de subasta. En una subasta el paso siguiente es recibir, porque la entrega se acuerda antes de pagar.
- 2026-12-26: T6 hecha (`lib/cobros/`, `components/cobros/`, `app/perfil/qr/`). Recorrido en Chrome contra la base local, sin fallas: QR propio y ajeno, seis fotos con un corte de red en el medio, rechazo, aprobación, cancelar el cambio, vencimiento y QR repetido. Un QR con monto fijo no se puede guardar.
- 2026-12-26: T4 y T6 juntas: tipos y lint limpios, 151 archivos y 1439 pruebas web.
- 2026-12-26: T5 hecha (`lib/recepcion/`, `components/recepcion/`). Recorrido en Chrome contra la base local, sin fallas: entrega que aparece sola, reclamo con un corte de red en el medio, versión del vendedor, información agregada, devolución, confirmar, liberación a las 24 horas, compra de un live, pagos apagados y orden sin pago con QR.
- 2026-12-26: T7 hecha (`app/perfil/cobros/`, `components/cobros/mis-cobros.tsx`). Recorrido en Chrome contra la base local, sin fallas: todos los grupos, total sin lo frenado, entrega y versión con foto, reintento sin repetir la subida, enlace directo a un cobro y pagos apagados. La barra fija tapaba el cobro al llegar por el enlace: corregido.
- 2026-12-26: T8 hecha (`app/admin/pagos/`, `components/admin/`, `lib/admin/pagos.ts`; borrado en `app/api/pagos/limpieza/`, `lib/limpieza-fotos/` y `20270110100000_pagos_limpieza.sql`). Suite de la base desde cero: 51 archivos, 1971 pruebas. Recorrido en Chrome contra la base local, sin fallas: reclamos, venta trabada, devolución, QR propio, ajeno y que no coincide, cuenta suspendida, corte de red y caso resuelto por otra persona. Borrado real por la API de Storage, avisado por la base: carnets y foto sin usar borrados, las fotos en uso intactas.
- 2026-12-26: T9 hecha (`20270111100000_pagos_avisos.sql`, `lib/lives/pagos-activos.ts`, `components/lives/estudio/` y `moderadores/`). Aviso `pago_qr` a vendedor y moderadores cuando entra el pago, también si llega tarde. Suite de la base desde cero: 51 archivos, 1973 pruebas. Recorrido en Chrome contra la base local, sin fallas: venta automática, avisos y a dónde llevan, pago tardío, permisos, moderador que solo marcaba vendido, pagos que se activan con la pantalla abierta y pagos apagados.
- 2026-12-26: T10 hecha. Recorrido en Chrome contra la base local con comprador, vendedora y Remata a la vez, sin fallas: QR cargado y aprobado, venta en un live, subasta con reclamo y devolución, y liberación a las 24 horas. Corregido lo que mostró: una devolución por reclamo se anunciaba como "Tu pago llegó tarde" en el live y en `/mis-ordenes`, y quedaban avisos viejos en "Mis cobros" y en la orden. Las cuentas cierran: monto = comisión + neto en todos los cobros.
- 2026-12-26: dos decisiones del usuario hechas (`20270112100000_pagos_republicar.sql`): un pago tardío se devuelve si la subasta ya tiene pujas, y un producto devuelto se puede volver a publicar desde "Mis cobros". Suite de la base desde cero: 51 archivos, 1993 pruebas. Web: 160 archivos y 1576 pruebas, tipos, lint y build. Recorrido en Chrome contra la base local, sin fallas.
