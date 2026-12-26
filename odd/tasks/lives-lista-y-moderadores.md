# Lives: lista de productos y moderadores

Estado: **hecha** en local el 2026-12-26 (planificado el 2026-12-24); falta publicarla, con autorización del usuario. Sigue a `odd/tasks/lives-venta.md`, en la rama `feat/lives-venta`.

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

- [x] T1 · P2, P3 · Diseño de la lista en `design/lives-lista/`: preparación, estudio ("Ahora", "Siguientes", "Ya pasaron") y comprador ("Próximamente")
- [x] T1b · P1, P4 · Diseño en `design/lives-moderadores/`: invitar y dar permisos, aceptar la invitación y pantalla del moderador
- [x] T2 · P2, P3 · Base: orden de la lista, pasar al siguiente, volver a mostrar, reordenar y quitar; descripción en la carga rápida; pgTAP
- [x] T3 · P2, P3 · Estudio: armar y ordenar la lista antes y durante el vivo, botón "Pasar al siguiente", editar y quitar
- [x] T4 · P1, P4 · Base: moderadores del live con permisos separados (chat, productos), alta y baja, registro de quién hizo cada cambio; pgTAP de accesos
- [x] T5 · P1 · Moderador de chat: invitación y pantalla propia con el video, escribir y ocultar mensajes
- [x] T6 · P1 · Moderador de productos: agregar, quitar y modificar productos de la lista
- [x] T7 · P4 · Marcar vendido por un moderador, según la respuesta a D1
- [x] T8 · done · Recorrido completo con vendedor, moderadores y comprador; documentación (`docs/lives.md`, `CLAUDE.md`, `DECISIONS.md`)

## Decisiones del usuario

- D1 (**decidido** 2026-12-25): un moderador puede marcar vendido solo si el vendedor le da ese permiso.
- D2 (**decidido** 2026-12-24): se pasa al siguiente cuando alguien toca "Comprar". Si no paga, el producto vuelve a la lista.
- D3 (**decidido** 2026-12-24): el siguiente entra solo tras unos segundos; el vendedor puede frenarlo o adelantarlo.
- D4 (**decidido** 2026-12-24): los siguientes se ven como "Próximamente" y se compran recién cuando salen. Cambia lo de hoy.
- D5 (**decidido** 2026-12-25): sin límite de moderadores. Los permisos se combinan en una misma persona.
- D6 (**decidido** 2026-12-25, el usuario lo dejó a criterio del agente): el permiso vale para un live y termina con él. El vendedor puede volver a sumar con un toque a quien ya lo ayudó.

## Reglas de la lista (aprobadas el 2026-12-25 con el diseño)

- Tras una compra, el siguiente entra a los 5 segundos, con "Esperar" y "Pasar ya".
- Un producto reservado que no se paga vuelve al final de "Siguientes" y se avisa al vendedor.
- Un producto que ya salió y no se vendió se puede seguir comprando: solo los que no salieron esperan su turno.
- El orden se cambia con botones de subir y bajar, que sirven con el dedo y con teclado.
- Comprar un producto que ya pasó no mueve el que está en pantalla.

## Reglas de los moderadores (aprobadas el 2026-12-25 con el diseño)

- Tres permisos separados: "Chat", "Productos" y "Marcar vendido". Este último empieza apagado y avisa que no se deshace y que la plata llega a la cuenta del vendedor.
- Se invita con un enlace para compartir. Cada enlace sirve para una persona y deja de servir al aceptarlo, al anularlo o al terminar el live.
- A quien ya ayudó en otro live se lo suma sin enlace: ve la invitación en `/lives` y la acepta.
- El vendedor puede cambiar permisos o quitar a un moderador en cualquier momento, también al aire. El cambio vale al instante.
- El moderador de productos agrega, edita, quita, ordena y elige qué sale en pantalla (cambio pedido por el usuario el 2026-12-25). No quita el que se está mostrando.
- El vendedor ve quién hizo cada cambio.
- Cada invitación puede llevar una nota opcional, "¿Para quién es?", que solo ve el vendedor.
- El moderador no puede comprar en ese live mientras ayuda.

## Propuestas del agente, sin confirmar

- El moderador es un usuario verificado, no puede comprar en ese live ni terminarlo.
- El moderador de productos trabaja solo con productos del vendedor; lo que carga queda a nombre del vendedor. Hay que resolver la subida de fotos, que hoy se guarda en la carpeta de quien la sube.
- Un producto reservado o vendido no se quita ni se modifica. Quitar no borra el producto de "Mis publicaciones".
- Un cambio de precio no afecta una reserva hecha (S6 de `lives-venta.md`).

## Límites vigentes

Las migraciones de lives en la base publicada, la cuenta de AWS y el despliegue siguen sin autorización.

## Log

- 2026-12-24: el usuario decidió D2, D3 y D4 según lo propuesto. Empieza T1; la pantalla del moderador pasa a T1b.
- 2026-12-24: T1 diseñada en `design/lives-lista/` (`01-preparar-lista.html`, `02-estudio-lista.html`, `03-comprador-proximos.html`). Falta la aprobación del usuario. La primera versión usó los colores viejos de `design/system.md`; se corrigió con los valores de `apps/web/app/globals.css`. `design/system.md` sigue desactualizado. Propuesta nueva: comprar un producto que ya pasó no mueve el que está en pantalla.
- 2026-12-25: el usuario vio las pantallas y las reglas y respondió "Está perfecto". T1 cerrada. También se actualiza `design/system.md` con los tokens actuales.
- 2026-12-25: T2 hecha en `20261227100000_lives_lista.sql` y `38_lives_lista.test.sql`. pgTAP completo: 38 archivos, 1084 pruebas, en una base temporal aparte (`Seminario` ocupa los puertos locales). Decisiones: quitar es una marca (`quitado_en`), porque las reservas apuntan a la fila; un producto quitado ya se puede publicar como subasta aunque el live siga abierto; si no se paga y el producto sigue en pantalla, se queda ahí disponible en vez de ir al final. En la revisión se reprodujo un bloqueo mutuo entre `vencer_reservas_live` y una compra, y se corrigió salteando las reservas ocupadas. No se probó Realtime de punta a punta: queda para T8.
- 2026-12-25: T3 hecha, comprador y estudio. Se recorrió con datos de muestra en Chrome a 320 y 390 px: armar, ordenar, abrir editar y quitar, salir en vivo, pase automático y "Esperar". En ese recorrido el aviso del pase quedaba fuera de la vista al desplazar el panel o con la lista abierta; ahora queda siempre visible. El panel de cobros sigue como estaba, sin pasar a la hoja del prototipo. `vencer_reservas_live` conserva el permiso público que ya tenía desde `20261223130000_lives_reservas.sql`. No se probó contra Supabase real ni en un teléfono: queda para T8.
- 2026-12-25: el usuario respondió D1 ("Si"), D5 ("Sin límite") y D6 ("Lo que veas más conveniente en tu lógica"). Empieza T1b.
- 2026-12-25: T1b aprobada por el usuario en `design/lives-moderadores/`, con el campo "¿Para quién es?" agregado. Recorrida en Chrome a 320, 390 y 1280 px.
- 2026-12-25: T4 hecha, en `20261228100000_lives_moderadores.sql` y `39_lives_moderadores.test.sql` (172 pruebas; suite completa: 39 archivos, 1256). Una revisión de código encontró 5 defectos y 2 pruebas flojas, ya corregidos. La revisión de accesos por subagente no llegó a correr (la cortó un filtro del proveedor); la hizo el agente principal en la base temporal: 45 acciones con 11 tipos de persona, live terminado, y unas 1.300 operaciones simultáneas sin deadlock.
- 2026-12-25: "Marcar vendido" se guarda pero no habilita nada hasta T7. El moderador no puede quitar el producto en pantalla ni reactivarse con un enlace anterior a su baja. La persona invitada ve la invitación dirigida al entrar o recargar `/lives`.
- 2026-12-25: hallazgo previo, sin tocar: `productos_select_public` (abril de 2026) deja leer a cualquiera los productos en borrador, incluso sin sesión. Falta que el usuario decida si se cierra.
- 2026-12-25: el usuario aprobó cerrar la lectura de borradores ("Si, hacelo"). Hecho en `20261229100000_borradores_privados.sql` y `40_borradores_privados.test.sql`: un borrador lo ve su dueño; los demás, solo si está en un live al aire, si ya tuvo subasta (sin ganador vuelve a borrador y su página es pública) o si lo reservaron. Suite: 40 archivos, 1276 pruebas. En la base publicada sigue abierto hasta que se autorice subir las migraciones.
- 2026-12-25: T5 hecha. Gestión de moderadores en el estudio, invitación por enlace (el código va en el fragmento de la URL, no llega al servidor al abrir la página) y dirigida, pantalla del moderador con chat, etiqueta "ayuda" y bloqueo de compra a quien modera. En la revisión se bajó la altura del video en el celular para que se vea el chat y se corrigió el texto de la actividad propia. `test:web` 125 archivos y 1279 pruebas, tipos y lint en verde; recorrido en Chrome con datos de muestra a 320, 390 y 1280 px. Sin probar con Supabase, Realtime ni video reales: queda para T8.
- 2026-12-25: T6 hecha. El moderador con "Productos" agrega del catálogo del vendedor, carga con foto en su propia carpeta, edita, quita y ordena; no tiene controles de pantalla y ve por qué no puede tocar un reservado o vendido. Al perder el permiso se cierran las hojas y se avisa. Si vendedor y moderador reordenan a la vez los mismos productos, queda el último guardado (`LISTA_CAMBIO` solo salta si cambió el conjunto). `test:web` 127 archivos y 1286 pruebas, tipos y lint en verde; recorrido en Chrome con datos de muestra a 320, 390 y 1280 px. Sin probar con Supabase ni Realtime reales: queda para T8.
- 2026-12-25: T7 hecha. Base en `20261230100000_lives_moderador_vendido.sql` y `41_lives_moderador_vendido.test.sql` (41 archivos, 1318 pruebas). El permiso se vuelve a mirar con el live tomado: comprobado con dos sesiones a la vez que quitarlo antes impide confirmar y que una doble confirmación deja una sola orden. El moderador ve producto, precio, nombre corto y aviso de pago; no recibe el id de la orden. Como no puede leer `live_reservas`, su lista se relee cada 10 segundos con la pestaña visible.
- 2026-12-25: T8, primera parte. Con la base local completa (Auth, Storage, Realtime) y tres cuentas en Chrome: armar, invitar, aceptar, cargar con foto, salir en vivo, chat, comprar, pase automático, avisar el pago, marcar vendido, sacar el permiso y terminar, a 320, 390 y 1280 px. Los cambios llegan en cerca de medio segundo y una cuenta ajena no recibe reservas, moderadores ni invitaciones. Se corrigieron dos errores: en computadora el aviso del pase ocupaba una columna propia, y al terminar el live un borrador sin vender aparecía como "Producto". Falta: teléfono real. El video es el simulado; IVS sigue sin probar.
- 2026-12-25: el usuario probó con un teléfono Android y pidió cuatro arreglos. (1) La pantalla del comprador no se actualizaba al entrar desde otra pantalla con Realtime: supabase-js cerraba la conexión al navegar; ahora se conserva, y si se cortan los avisos se relee cada 10 segundos. (2) El moderador con "Productos" pasa al siguiente y elige qué mostrar: `20261231100000_lives_moderador_muestra.sql` y `42_lives_moderador_muestra.test.sql`. (3) El live tiene un botón para volver a Remata y, en pantallas grandes, conserva la barra de arriba. (4) En el chat el nombre va en una etiqueta de color. pgTAP: 42 archivos, 1337 pruebas; `test:web`: 129 archivos, 1307 pruebas. Falta repetir la prueba en el teléfono.
- 2026-12-25: en el teléfono el usuario no encontró cómo empezar un live: `/lives` no tenía entrada y, sin lives, tapaba el menú. Ahora hay "Transmitir en vivo" cuando no hay lives (con el menú visible) y "+ Live" dentro de un live. Recorrido en Chrome de 320 a 1280 px; `test:web` 1308 pruebas.
- 2026-12-25: el usuario pidió que "Lives" sea solo para mirar y que empezar un live esté en la barra. Se quitaron los botones de `/lives` y se agregó "Transmitir" en la barra de arriba (solo ícono en tablets), para quien tiene sesión.
- 2026-12-25: el usuario pidió entrar como moderador sin que le manden el enlace. El vendedor invita por nombre de usuario (`20270101100000_lives_invitar_por_usuario.sql`, `43_lives_invitar_por_usuario.test.sql`) y a la persona le aparece en una franja de Remata, en `/lives` y en la página nueva `/lives/ayudar`, desde donde también vuelve a entrar. El enlace queda como segunda opción. Archivos 38 a 43 de pgTAP: 356 pruebas (la suite completa no se corrió para no borrar el live de prueba del usuario); `test:web` 130 archivos y 1315 pruebas; recorrido real en Chrome sin fallas, con la franja a 320, 390, 768 y 1280 px.
- 2026-12-25: el usuario pidió que al vendedor y al moderador les llegue un aviso cuando alguien compra, avisa que pagó o ya no lo quiere. Se agregó `live_avisos` (`20270102100000_lives_avisos_reservas.sql`, `44_lives_avisos_reservas.test.sql`) y los carteles en el estudio y en la pantalla del moderador. Recorrido en Chrome con tres cuentas: llegan en menos de un segundo. Falta la suite pgTAP completa con la base limpia.
- 2026-12-25: el usuario avisó que había que recargar para ver un live nuevo o una invitación, y pidió que la hoja de pago se cierre al marcar vendido. `/lives` no buscaba lives nuevos y la pantalla de un live terminado no miraba invitaciones; ahora las dos se actualizan solas, y la franja revisa cada 10 segundos en vez de 30. Las hojas de pago se cierran en las tres pantallas, y también el cartel "avisó que pagó" (`20270103100000_lives_avisos_venta.sql`). Recorrido en Chrome con tres cuentas: live nuevo en menos de 1 segundo sin nada para ver y hasta 10 mirando otro; invitación en 5 segundos o menos; hojas cerradas en menos de 1. `test:web` 1325 pruebas; pgTAP 38 a 44 en verde.
- 2026-12-25: el usuario pidió que el moderador pueda pasar al siguiente sin abrir la lista. El botón se ocultaba cuando no quedaban productos sin mostrar; ahora está siempre y en ese caso recorre los que ya salieron sin venderse. Recorrido en Chrome a 1200, 390 y 320 px.
- 2026-12-25: el usuario pidió el chat como en TikTok: círculo con iniciales (las cuentas no tienen foto), nombre arriba, mensaje abajo, sin recuadro y desvanecido arriba (`mensaje-chat.tsx`, en las tres pantallas), con sombra suave para leerlo sobre imágenes claras. "Pasar al siguiente" del vendedor quedó igual que el del moderador (`elegirSiguiente`). Recorrido en Chrome con tres cuentas.
- 2026-12-25: el usuario pidió que los avisos se puedan tocar y lleven a su destino. En el estudio y en la pantalla del moderador abren directo el registro del pago (o la lista, si fue una cancelación), también con otra ventana abierta; los del comprador llevan a Mis pujas o a los productos del live. Recorrido en Chrome con tres cuentas, 14 pasos sin fallas.
- 2026-12-25: en computadora, el recipiente vacío de los avisos corría el vivo del moderador a la derecha; ya no ocupa lugar. La descripción pasa a ser opcional también para el moderador y al editar (`20270104100000_lives_descripcion_opcional.sql`, `45_lives_descripcion_opcional.test.sql`). Recorrido en Chrome a 1280, 1024, 844 y 390 px.
- 2026-12-25: el usuario pidió poder quitarle el bloqueo a quien tocó "Ya no lo quiero". El vendedor y los moderadores con "Productos" tienen "Dejar que vuelva a comprar"; sirve también si se venció el pago (`20270105100000_lives_volver_a_comprar.sql`, `46_lives_volver_a_comprar.test.sql`). Recorrido en Chrome con tres cuentas: el comprador lo ve en menos de 1 segundo. `test:web` 1334 pruebas; pgTAP 46 en verde.
- 2026-12-25: el usuario pidió la foto de perfil. Se agrega, cambia y quita en `/perfil`, y se ve en la barra, en el live y en el chat (`20270106100000_foto_perfil.sql`, `47_foto_perfil.test.sql`). La prueba 91 de `39_lives_moderadores` ahora descarta las políticas atadas solo a `fotos-perfil`. Recorrido en Chrome con tres cuentas a 320, 390 y 1280 px. `test:web` 1342 pruebas; pgTAP 34 a 36, 39 y 47 en verde.
- 2026-12-25: el usuario pidió que el chat identifique mejor al moderador: "ayuda" pasa a ser "Moderador" con un escudo, y "vende" pasa a "Vendedor" (`mensaje-chat.tsx`).
- 2026-12-26: T8 cerrada. El usuario probó en su teléfono, pidió los cambios anotados arriba y dio el cierre; no detalló el resultado de cada punto (cámara, micrófono, fotos). Suite pgTAP completa desde una base limpia: 47 archivos, 1433 pruebas en verde, después de sumar `foto_perfil` a las columnas esperadas de `perfiles_publicos` en `03_usuarios_tiendas_rls` y `07_datos_cuenta`. `next build` en verde. Se quitó el enlace con el teléfono y se borró la base temporal. Para publicar faltan: video real con AWS, mostrar al comprador cómo pagar, y aplicar las migraciones desde `20261223100000` antes del deploy.
