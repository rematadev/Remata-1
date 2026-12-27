# Entrega con horarios, Yango y "¿Te llegó?"

Estado: **terminado y reemplazado en parte** por `odd/tasks/entrega-whatsapp.md` (Remata ya no sigue el costo ni el pago del envío), en local, rama `feat/lives-venta` (planificado el 2026-12-27). Reglas en `docs/pagos-retencion.md`, sección "Entrega con horarios y Yango"; pantallas aprobadas en `design/entrega-horarios/`.

## Pedido del usuario

- P1: que la plata no se libere sin que el comprador reciba el producto, y sin pedirle fotos a nadie.
- P2: el vendedor configura días y horas y el comprador elige.
- P5 (2026-12-27): "Que siempre el vendedor pida el yango, me preocupa el tema del pago". Reemplaza el pedido automático.
- P3: avisos al teléfono por SMS y, cuando exista, por la app de Remata.
- P4: Remata no cobra el envío. Se le paga directo al repartidor; el comprador aprueba el costo antes.

## Cómo se arma

- **Se reutiliza `coordinacion_entrega`.** Elegir un horario del vendedor deja las dos confirmaciones hechas, así siguen sirviendo `moderacion.horario_acordado` y los estados de `ordenes`. Ya no se propone ni contrapropone. Las órdenes que ya tenían horario confirmado lo conservan.
- **Horarios en hora de Bolivia** (`America/La_Paz`), de una hora, con 3 horas de anticipación como mínimo y hasta 7 días adelante. Sin cupo: un vendedor puede entregar varios paquetes en la misma hora.
- **Sin horarios configurados**, el comprador ve que faltan y el vendedor, que tiene que cargarlos.
- **Un registro por intento de envío** (`public.envios`): costo, aprobación, repartidor y resultado. Retirar en persona no crea envío.
- **Remata no pide el Yango ni se conecta con Yango**: guarda lo que el vendedor informa y avisa a tiempo. Solo aplica a los horarios elegidos con el flujo nuevo (`paga_envio` cargado).
- **Una bandeja de avisos** (`moderacion.avisos_telefono`): la base anota qué hay que avisar, con una clave única para no repetir, y la web lo manda. Así la app se suma después como otro canal. Sin credenciales no se manda nada.
- **Los avisos no llevan dirección, teléfono ni nombre completo.**

## Tiempos, contra la hora elegida

| Cuándo | Qué pasa |
|---|---|
| 1 hora antes | Recordatorio a los dos. Si paga el comprador, el vendedor ya puede cargar el costo. En una subasta sin pagar, el horario se libera |
| Al cargar el costo | El comprador lo recibe y lo aprueba. El vendedor puede corregirlo mientras no esté aprobado |
| 15 minutos antes | El vendedor pide el Yango y toca "Ya lo pedí". Desde acá ya no se puede cambiar el horario |
| A la hora | Sin costo o sin aprobación, el envío no sale y se elige otro horario |
| 1 hora después de la hora | Aprobado pero nunca pedido: no salió, faltó el vendedor |
| Entregado | Al comprador le llega "¿Te llegó tu producto?" |
| 24 horas después, sin respuesta | Lo revisa Remata. La plata nunca se libera sola |

## Tareas, en orden

- [x] T1 · P2 · Base de los horarios: configuración del vendedor, horarios disponibles, elegir y cambiar; pgTAP
- [x] T2 · P4, P5 · Base del envío: costo que carga el vendedor, aprobación, "ya lo pedí", vencimiento y viaje fallido; pgTAP
- [x] T3 · P1 · Base de la respuesta: "entregado" sin foto, "Sí", "Todavía no", sin respuesta en 24 horas, casos de Remata y fin de la liberación automática; pgTAP
- [x] T4 · P3 · Avisos: bandeja, tarea por minuto y envío por SMS desde la web; pgTAP y pruebas web
- [x] T5 · Vendedor: "Mis envíos" y sus entregas (`01`)
- [x] T6 · Comprador: elegir, aprobar el costo y responder si le llegó (`02`)
- [x] T7 · Panel de Remata: "no llegó", "sin respuesta" y "no aprobó dos veces"
- [x] T8 · Etiqueta "Envío gratis", textos viejos (foto obligatoria, liberación a las 24 o 72 horas) y recorrido en Chrome con los tres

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

## Detalles de T2

- Migración nueva `20270114100000_entrega_envios.sql`.
- `public.envios`: orden, horario, quién paga, estado, costo, quién faltó y fechas. Un solo envío activo por orden. Lo leen el comprador y el vendedor de la orden. Sin proveedor, referencia, repartidor, placa ni enlace.
- Estados: `por_cotizar`, `por_aprobar`, `aprobado`, `pedido`, `entregado` (lo pone T3), `no_salio`, `fallido`, `cancelado`.
- Una tarea por minuto, `public.avanzar_envios()`, aplica la tabla de tiempos. Cada orden se procesa aparte y con candado: una falla no frena a las demás.
- Una hora antes crea el envío: `por_cotizar` si paga el comprador, `aprobado` si paga el vendedor (sin costo).
- `informar_costo_envio(p_envio_id, p_costo)`: solo el vendedor, de Bs 1 a Bs 999, antes de la hora. Sirve también para corregirlo mientras está `por_aprobar`.
- `aprobar_envio(p_envio_id, p_costo)`: solo el comprador, antes de la hora y por el costo que vio.
- `informar_envio_pedido(p_envio_id)`: solo el vendedor, con el envío `aprobado`, desde 15 minutos antes hasta una hora después de la hora.
- **Quién faltó si no salió:** el vendedor, si no cargó el costo, si lo cargó con menos de 15 minutos o si no pidió el Yango; el comprador, si tuvo al menos 15 minutos y no aprobó. Si la tarea llega más de 5 minutos tarde (por ejemplo, la compra estaba frenada y se destrabó), nadie.
- **Subasta sin pagar 1 hora antes:** se libera el horario y se anula su QR, solo con proveedor de pagos activo. Un pago que entra después vale, y el comprador elige otro horario.
- **Elegir de nuevo en una compra ya pagada**, subasta o live, la deja en `pago_confirmado`: nunca se paga dos veces.
- `cambiar_horario` se rechaza con el Yango pedido; antes, cancela el envío activo y su aprobación.
- **Viaje fallido:** `informar_envio_fallido(p_orden_id, p_falto)`, solo el vendedor, con el Yango pedido y desde la hora elegida. Se libera el horario y el próximo viaje lo paga quien faltó.
- `moderacion.faltas(p_orden_id, p_parte)` cuenta las faltas de cada parte, para los casos de T3.

## Detalles de T3

- Migración nueva `20270115100000_entrega_respuesta.sql`.
- **La plata sale hacia el vendedor por dos caminos y ninguno más:** el comprador dice "Sí, me llegó" o Remata resuelve un caso. Se borran `liberar_cobros_vencidos` y su tarea.
- `marcar_entregado(p_orden_id)`: solo el vendedor, sin foto. Con envío, desde que informó "Ya lo pedí"; con retiro en persona, desde la hora elegida; en coordinaciones viejas, como hoy. Pasa el envío a `entregado`. `registrar_entrega`, con foto, sigue hasta T5 con las mismas reglas.
- `entregas.foto_path` puede faltar. `entregas.libera_en` conserva el nombre, pero ya no libera nada: es hasta cuándo se espera la respuesta (24 horas).
- **"Sí":** `confirmar_recepcion`. Vale también antes de que el vendedor marque entregado, si el Yango está pedido o si ya es la hora del retiro. Vale después de las 24 horas, mientras Remata no haya resuelto.
- **"Todavía no":** `informar_no_llego(p_orden_id)`, sin texto ni fotos. Frena el cobro y abre el reclamo `no_llego`. Con entrega marcada, en cualquier momento; sin ella, pasada la hora, a los 3 días de pagar sin horario, o a los 7 días de pagar aunque haya otro horario por venir.
- **"Llegó con un problema":** `abrir_reclamo`, con texto y foto como hoy, mientras la plata siga retenida. Ya no vence a las 24 horas.
- **Casos de Remata:** los de hoy, más `sin_respuesta` (24 horas después de entregado) y `envios_fallidos` (dos faltas de la misma parte, sin entrega ni Yango pedido).
- **Venta trabada**, sin entrega ni reclamo: 7 días pagada sin horario por venir, 14 días pagada aunque lo haya, o un Yango pedido que nadie cerró 24 horas después de la hora.
- Resolver un caso cierra el envío activo: `entregado` si se le paga al vendedor y el Yango estaba pedido; `cancelado` en los demás.

## Detalles de T4

- Migración nueva `20270116100000_entrega_avisos.sql`. La base decide qué avisar, a quién y hasta cuándo sirve; la web escribe el texto y manda el SMS.
- **Avisos** (`tipo`, a quién, cuándo, hasta cuándo sirve):

| Tipo | A quién | Cuándo | Vence |
|---|---|---|---|
| `recordatorio` | los dos | 1 hora antes, con envío o retiro | a la hora |
| `costo` | comprador | el vendedor carga o corrige el costo | a la hora |
| `costo_aprobado` | vendedor | el comprador lo aprueba | 1 hora después de la hora |
| `te_llego` | comprador | entrega marcada | a las 24 horas |
| `reclamo` | vendedor | "Todavía no" o reclamo abierto | cuando vence su plazo |
| `sin_envio` | los dos si no salió; comprador si el viaje falló | el envío no salió o falló | 12 horas |
| `horario_liberado` | comprador | no pagó a tiempo | 12 horas |
| `horario_cambiado` | la otra parte | se cambió el horario | a la nueva hora |
| `resuelto` | los dos | Remata resolvió el caso | 24 horas |

- Una venta normal usa 5 SMS si el envío lo paga el comprador y 3 si lo paga el vendedor o se retira en persona. "Tu pago fue ordenado" y "tenés una entrega agendada" no van por SMS; quedan para la app.
- Al mandarlo se vuelve a comprobar que siga valiendo: un costo corregido, un horario cambiado o una compra ya respondida no se avisan.
- `costo` y `horario_cambiado` se pueden repetir: como mucho 5 de cada uno por orden en 24 horas, para que nadie genere gasto a propósito.
- El teléfono sale siempre de `auth.users`, verificado, y nunca de `usuarios.telefono`. Una cuenta restringida no recibe avisos.
- **Texto en un solo SMS:** hasta 160 caracteres del alfabeto GSM-7. "á", "í", "ó" y "ú" obligarían a pagar el doble o más, así que van sin tilde. El título del producto va recortado y solo con letras, números y espacios, para que nadie meta un enlace.
- Sin credenciales de Twilio no se toma ni se manda nada, y lo pendiente vence solo: al encenderlo no salen avisos viejos.
- Hasta 3 intentos si Twilio falla; un número rechazado no se reintenta. Si se corta la conexión justo al mandar, puede llegar repetido.

## Detalles de T5

- **"Mis envíos"**, desde el perfil: dirección de retiro, días y horas, quién paga el Yango y retiro en persona. Un bloque de días con su desde y hasta, y "Agregar otros días u horas" para más bloques.
- **La entrega del vendedor vive en la página de la orden** (`/ordenes/[id]` y `/ordenes/live/[id]`), que es adonde lleva el SMS. "Mis cobros" muestra en qué paso está cada venta y lleva ahí; no repite los botones.
- Pasos: sin horarios cargados, esperando que el comprador elija, agendada, cargar el costo, esperar la aprobación, pedir el Yango, entregar el paquete, entregado, no salió. El retiro en persona salta de agendada a entregar.
- El paso lo decide una función pura con lo que dice la base, no el reloj del celular. La pantalla se actualiza sola.
- "Marcar como entregado" sin foto. Se saca el formulario con foto del vendedor.
- "No se pudo entregar" pregunta quién faltó y avisa que esa persona paga el próximo viaje.
- Ante un reclamo, el vendedor sigue pudiendo contar su versión; "no llegó" puede venir sin texto.
- Coordinaciones viejas ya confirmadas: se muestra lo acordado y "Marcar como entregado".

## Detalles de T6

- **La entrega del comprador vive en la página de la orden**, igual que la del vendedor: `/ordenes/[id]` y `/ordenes/live/[id]`, adonde llevan los SMS. `/mis-ordenes/[id]` queda para pagar y lleva ahí.
- Pasos según `02-comprador-entrega.html`: elegir horario, falta pagar, agendada, esperando el costo, aprobar el costo, esperar que salga, en camino o retirar, "¿Te llegó tu producto?", respondió que sí, respondió que todavía no, reclamo, no salió, devuelto, cancelada y cerrada. Los decide una función pura con lo que dice la base y la hora del servidor.
- Elegir: envío o retiro (solo si el vendedor lo permite), dirección, día y hora. En una subasta, "Confirmar y pagar" lleva al QR; en un live ya pagado, "Confirmar".
- Si el vendedor todavía no cargó sus horarios, se le dice que los va a ver ahí apenas los cargue. No se piden otros datos.
- Quien paga el envío se dice antes de confirmar: "Envío gratis" o que el costo llega antes para aprobarlo y se le paga al repartidor.
- `aprobar_envio` recibe el costo que se está mostrando. Ante `COSTO_DISTINTO` se muestra el nuevo y se vuelve a pedir la aprobación; nunca se aprueba solo.
- La dirección de retiro se muestra solo cuando la base la entrega (después de pagar).
- "Todavía no" frena la plata con un toque, sin texto ni foto. "Llegó con un problema" sigue pidiendo qué pasó y foto, sin vencer a las 24 horas mientras la plata esté retenida.
- Nada promete que la plata se libera sola.
- Se retira lo anterior: el panel de propuestas, sus acciones y la entrega con foto. Una propuesta vieja a medio confirmar se resuelve eligiendo un horario. Migración `20270117100000_entrega_retirar_propuestas.sql`: borra `proponer_entrega`, `confirmar_entrega` y `registrar_entrega`. Tiene que publicarse junto con la web nueva o después.
- No entra "Usar mi ubicación" ni la zona del vendedor antes de pagar, que figuran en el diseño: la primera necesita un servicio de mapas y la segunda, un dato que hoy no se pide.

## Detalles de T8

- **Etiqueta "Envío gratis"** en la tarjeta de la subasta, en su detalle y en el producto de un live, solo si quien vende eligió pagar el Yango y cargó horarios. Si no, no se muestra nada nuevo.
- La configuración es privada. Migración `20270118100000_entrega_envio_gratis.sql`: `public.vendedores_envio_gratis(p_vendedores uuid[]) returns setof uuid`, para `anon` y `authenticated`, con tope de cantidad y sin exponer dirección ni horarios. No devuelve cuentas suspendidas.
- **Lo ofrecido se cumple:** `ordenes.envio_gratis` se fija al crear la orden, por cualquiera de los caminos que la crean. Si está en verdadero, paga quien vende aunque después cambie su configuración. Si está en falso, vale la configuración del momento de elegir, como hasta ahora. Un viaje fallido sigue teniendo prioridad: lo paga quien faltó. Las órdenes anteriores quedan en falso.
- Si no se puede leer si hay envío gratis, la página abre igual, sin la etiqueta.
- Textos viejos: nada dice que la entrega se acuerda, que la foto es obligatoria ni que la plata se libera sola a las 24 o 72 horas. Revisar portada, avisos de los lives, cobros y ayuda.
- Recorrido final en Chrome con vendedor, comprador y Remata.

## Por comprobar

Con un viaje de prueba en la app de Yango: que el repartidor pueda cobrarle a quien recibe.

## Log

- 2026-12-27: plan escrito. Diseño en `design/entrega-horarios/`: `01-vendedor-envios.html` y `02-comprador-entrega.html`, aprobado por el usuario.
- 2026-12-27: T1 hecha (`20270113100000_entrega_horarios.sql`). Suite de la base: 52 archivos, 2126 pruebas. Queda para T3: cambiar el horario muchas veces no puede postergar sin fin el caso de "venta trabada"; se cuenta también desde el pago.
- 2026-12-27: T2 hecha (`20270114100000_entrega_envios.sql`), rehecha porque el usuario decidió que el Yango lo pida siempre el vendedor. Suite de la base: 53 archivos, 2337 pruebas. Sin probar: dos sesiones a la vez.
- 2026-12-27: T3 hecha (`20270115100000_entrega_respuesta.sql`). Suite de la base: 54 archivos, 2490 pruebas, dos corridas. La web sigue con los textos y la foto de antes hasta T5 a T8: no publicar la base sin esas pantallas. Sin probar: dos sesiones a la vez.
- 2026-12-27: T4 hecha (`20270116100000_entrega_avisos.sql`, `/api/avisos/telefono`). Base: 55 archivos, 2619 pruebas, dos corridas; web: 162 archivos, 1632 pruebas, tipos y lint. Se corrigieron las pruebas 29 y 54, que dependían del momento y del orden. No se mandó ningún SMS real. Por decidir: SMS al vendedor cuando queda agendada la entrega.
- 2026-12-27: T5 hecha. Web: 166 archivos, 1668 pruebas, tipos, lint y compilación. Recorrido en Chrome contra la base real a 390 y 320 px: configuración, envío pagado por cada parte, retiro, viaje fallido, envío que no salió y "Todavía no", con la hora del celular cambiada. El comprador actuó por la base: sus pantallas son T6.
- 2026-12-27: T6 hecha (`20270117100000_entrega_retirar_propuestas.sql`). Base: 55 archivos, 2563 pruebas, dos corridas. Web: 162 archivos, 1635 pruebas, tipos, lint y compilación. Recorridos en Chrome contra la base real, comprador y vendedor por pantalla, a 390 y 320 px: subasta con QR, live ya pagado, pagos apagados, costo que cambia, viaje fallido, envío que no salió, retiro, "Sí", "Todavía no" y "Llegó con un problema" pasadas las 24 horas. En la página de pago el QR quedó arriba de todo.
- 2026-12-27: T7 hecha. El panel muestra "sin respuesta", "envíos fallidos" y el Yango pedido sin cerrar, con cada envío, quién faltó, quién paga y cuánto. Web: 162 archivos, 1639 pruebas, tipos, lint y compilación. Base: 2563 pruebas. Recorrido en Chrome a 1280 y 320 px: los cuatro casos, un pago y una devolución, y lo que ve cada parte.
- 2026-12-27: T8 hecha (`20270118100000_entrega_envio_gratis.sql`). "Envío gratis" en subastas y lives, fijo desde que se crea la compra, y textos viejos corregidos. De paso, la cuenta regresiva ya no da error al abrir la página. Base: 56 archivos, 2590 pruebas, dos corridas. Web: 163 archivos, 1662 pruebas, tipos, lint y compilación. Recorrido en Chrome con los tres roles, a 320, 390 y 1280 px. Por decidir: fijar el envío gratis desde la primera puja.
