# Lives: lista de productos y moderadores

Estado: **planificado, sin empezar** (guardado el 2026-12-24 para otra sesión). Sigue a `odd/tasks/lives-venta.md`, en la rama `feat/lives-venta`.

## Pedido del usuario (textual)

- P1: "El vendedor puede tener moderadores de chat y puede tener moderador que pueda agregar, quitar o modificar productos."
- P2: "que haya siguientes productos que el vendedor puede hacer una lista de los productos que se vvan a vender en el live para tener organizado caso no tenga ayuda. por ejemplo el hace la lista de productos que va vender con precio, descripcion y todo lo necesario y cuando vende el producto o el decide pasar al proximo entra el nuevo producto."
- P3: "tambien puede volver a mostrar el producto que ya paso si decide."
- P4 (mensajes anteriores): "un moderador en su live que tiene el poder de ayudarlo a marcar vendido y moderar el chat"; "tener moderador o 2 moderadores"; "poder ir añadiendo los producots que van a salir en venta mientras esta corriendo en el vivo".
- P5: "guarda esto que lo vamos ahcer en otra sesion y en orden".

## Lo que ya existe

- El vendedor escribe en el chat y oculta mensajes.
- Al preparar el live elige productos y precios. Al aire, "Agregar" suma uno del catálogo y "Cargar nuevo" crea uno con foto, título, precio y condición.
- Tocar un producto de la tira lo muestra en pantalla, también si ya pasó (cubre P3 en parte).

## Lo que falta en el código

- `live_productos` no tiene orden ni forma de saber cuál sigue y cuál ya pasó.
- No existe quitar un producto del live. `live_reservas` lo referencia con `on delete restrict`: con reservas no se puede borrar la fila.
- La carga rápida no pide descripción. En el live solo se puede cambiar el precio.
- No existen moderadores: las funciones de productos, chat y pago comprueban `vendedor_id = auth.uid()`.
- Todos los productos del live se pueden comprar desde el catálogo apenas se agregan, estén o no en pantalla.

## Tareas, en orden

La lista va primero porque sirve sin ayuda y el moderador de productos trabaja sobre ella.

- [ ] T1 · P2, P3 · Diseño: lista en la preparación y en el estudio ("Ahora", "Siguientes", "Ya pasaron"), y pantalla del moderador
- [ ] T2 · P2, P3 · Base: orden de la lista, pasar al siguiente, volver a mostrar, reordenar y quitar; descripción en la carga rápida; pgTAP
- [ ] T3 · P2, P3 · Estudio: armar y ordenar la lista antes y durante el vivo, botón "Pasar al siguiente", editar y quitar
- [ ] T4 · P1, P4 · Base: moderadores del live con permisos separados (chat, productos), alta y baja, registro de quién hizo cada cambio; pgTAP de accesos
- [ ] T5 · P1 · Moderador de chat: invitación y pantalla propia con el video, escribir y ocultar mensajes
- [ ] T6 · P1 · Moderador de productos: agregar, quitar y modificar productos de la lista
- [ ] T7 · P4 · Marcar vendido por un moderador, según la respuesta a D1
- [ ] T8 · todo · Recorrido completo con vendedor, moderadores y comprador; documentación (`docs/lives.md`, `CLAUDE.md`, `DECISIONS.md`)

## Decisiones pendientes del usuario

- D1: ¿un moderador puede marcar vendido? No se deshace, y el dinero llega a la cuenta del vendedor. Propuesta: solo si el vendedor le da ese permiso.
- D2: ¿"cuando vende" es cuando alguien toca "Comprar" o cuando se confirma el pago? Propuesta: al tocar "Comprar", para no esperar hasta 15 minutos. Si no paga, el producto vuelve a la lista.
- D3: ¿el siguiente entra solo o el vendedor toca un botón? Propuesta: entra solo tras unos segundos, con opción de frenarlo.
- D4: ¿los "siguientes" se ven antes de su turno, y se pueden comprar? Propuesta: se ven como "Próximamente" y se compran recién cuando salen. Cambia lo de hoy.
- D5: ¿máximo 2 moderadores en total o 2 de cada tipo? ¿Una persona puede tener los dos permisos? Propuesta: 2 en total, con permisos combinables.
- D6: ¿el permiso vale para un live o para todos los del vendedor? Propuesta: un live.

## Propuestas del agente, sin confirmar

- El moderador es un usuario verificado, no puede comprar en ese live ni terminarlo.
- El moderador de productos trabaja solo con productos del vendedor; lo que carga queda a nombre del vendedor. Hay que resolver la subida de fotos, que hoy se guarda en la carpeta de quien la sube.
- Un producto reservado o vendido no se quita ni se modifica. Quitar no borra el producto de "Mis publicaciones".
- Un cambio de precio no afecta una reserva hecha (S6 de `lives-venta.md`).

## Límites vigentes

Las migraciones de lives en la base publicada, la cuenta de AWS y el despliegue siguen sin autorización.
