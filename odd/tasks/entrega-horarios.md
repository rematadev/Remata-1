# Entrega con horarios, Yango y "¿Te llegó?"

Estado: **en curso** en local, rama `feat/lives-venta` (planificado el 2026-12-27). Reglas en `docs/pagos-retencion.md`, sección "Entrega con horarios y Yango"; pantallas aprobadas en `design/entrega-horarios/`.

## Pedido del usuario

- P1: que la plata no se libere sin que el comprador reciba el producto, y sin pedirle fotos a nadie.
- P2: el vendedor configura días y horas, el comprador elige y el Yango se pide solo 15 minutos antes.
- P3: avisos al teléfono por SMS y, cuando exista, por la app de Remata.
- P4: Remata no cobra el envío. Se le paga directo al repartidor; el comprador aprueba el costo antes.

## Cómo se arma

- **Se reutiliza `coordinacion_entrega`.** Elegir un horario del vendedor deja las dos confirmaciones hechas, así siguen sirviendo `moderacion.horario_acordado` y los estados de `ordenes`. Ya no se propone ni contrapropone. Las órdenes que ya tenían horario confirmado lo conservan.
- **Horarios en hora de Bolivia** (`America/La_Paz`), de una hora, con 3 horas de anticipación como mínimo y hasta 7 días adelante. Sin cupo: un vendedor puede entregar varios paquetes en la misma hora.
- **Sin horarios configurados**, el comprador ve que faltan y el vendedor, que tiene que cargarlos.
- **Un registro por intento de envío** (`public.envios`): costo, aprobación, repartidor y resultado. Retirar en persona no crea envío.
- **Proveedor de envío apagado por defecto**, igual que el de pagos: ninguna migración prende el `simulado`.
- **Una bandeja de avisos** (`moderacion.avisos_telefono`): la base anota qué hay que avisar, con una clave única para no repetir, y la web lo manda. Así la app se suma después como otro canal. Sin credenciales no se manda nada.
- **Los avisos no llevan dirección, teléfono ni nombre completo.**

## Tiempos, contra la hora elegida

| Cuándo | Qué pasa |
|---|---|
| 1 hora antes | Recordatorio a los dos. En una subasta sin pagar, el horario se libera |
| 30 minutos antes | Si paga el comprador, le llega el costo para aprobar |
| 15 minutos antes | Se pide el Yango, si está aprobado o lo paga el vendedor. Si aprueba después, se pide en el momento |
| A la hora | Sin aprobación, el envío no sale y elige otro horario. A la segunda vez, lo ve Remata |
| Entregado | Al comprador le llega "¿Te llegó tu producto?" |
| 24 horas después, sin respuesta | Lo revisa Remata. La plata nunca se libera sola |

## Tareas, en orden

- [ ] T1 · P2 · Base de los horarios: configuración del vendedor, horarios disponibles, elegir y cambiar; pgTAP
- [ ] T2 · P2, P4 · Base del envío: costo, aprobación, pedido, vencimiento y "entregado" sin foto; proveedor simulado; pgTAP
- [ ] T3 · P1 · Base de la respuesta: "Sí", "Todavía no", sin respuesta en 24 horas, casos de Remata y fin de la liberación automática; pgTAP
- [ ] T4 · P3 · Avisos: bandeja, tarea por minuto y envío por SMS desde la web; pgTAP y pruebas web
- [ ] T5 · Vendedor: "Mis envíos" y sus entregas (`01`)
- [ ] T6 · Comprador: elegir, aprobar el costo y responder si le llegó (`02`)
- [ ] T7 · Panel de Remata: "no llegó", "sin respuesta" y "no aprobó dos veces"
- [ ] T8 · Etiqueta "Envío gratis", textos viejos (foto obligatoria, liberación a las 24 o 72 horas) y recorrido en Chrome con los tres

## Detalles de T1

- Migración nueva `20270113100000_entrega_horarios.sql`.
- `public.envios_config`: una fila por vendedor con dirección de retiro (1 a 200 caracteres), quién paga (`comprador` o `vendedor`) y si se puede retirar en persona. `public.envios_franjas`: día de la semana (1 lunes a 7 domingo), desde y hasta en horas enteras, sin franjas superpuestas el mismo día.
- La dirección de retiro es privada: la lee su dueño. El comprador la ve solo si retira en persona y ya pagó. Lo demás se lee por función.
- `guardar_envios(...)`: guarda configuración y franjas juntas, reemplazando las anteriores. Al menos una franja, hasta 21. No cambia entregas ya agendadas.
- `horarios_disponibles(p_orden_id)`: solo para el comprador y el vendedor de la orden. Devuelve horarios futuros según las reglas de arriba, quién paga y si se puede retirar.
- `elegir_horario(p_orden_id, p_modalidad, p_direccion, p_horario)`: solo el comprador. Comprueba que el horario esté disponible en ese momento. En una subasta, la orden pasa a `pago_pendiente`; en un live, que ya está pagado, a `pago_confirmado`.
- `cambiar_horario(p_orden_id, p_horario)`: el comprador o el vendedor, entre los horarios disponibles, y nunca con la entrega registrada ni con el horario ya empezado. Guarda quién lo cambió.
- `proponer_entrega` y `confirmar_entrega` dejan de estar disponibles para `authenticated` recién cuando la web deje de usarlas (T6), para no romper lo que hay.
- Pruebas: permisos, cuentas restringidas, orden ajena, franjas inválidas, límites de 3 horas y 7 días, cruce de día en hora de Bolivia, repetición y cambio después de empezar.

## Por confirmar con Yango

Si hay cuenta de empresa con pedidos automáticos en Bolivia, y si el repartidor puede cobrarle a quien recibe o a quien entrega un viaje pedido por Remata.

## Log

- 2026-12-27: plan escrito. Diseño en `design/entrega-horarios/`: `01-vendedor-envios.html` y `02-comprador-entrega.html`, aprobado por el usuario.
