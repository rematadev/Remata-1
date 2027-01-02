# Panel de administración y niveles

Estado: **aprobado el 2026-12-31 ("si a todo"), sin código**. Lo marcado (P) lo propuso el asistente. Antes de programar se le muestran las pantallas al usuario.
Antecedente: `odd/tasks/moderacion-admin.md` (base de cuentas e historial; sus T3 y T4 quedaron pendientes).

## Pedidos del usuario

- 2026-12-31: "Primero quiero hacer un plan para el panel de admin y las opciones que tendria un admin de la pagina, y si seria bueno tener 'Niveles de admins' que tengan distintas opciones ya sea en el panel de admin o en las mismas publicaciones y lives. [...] Que cosas serian necesarias poder Moderar, borrar, ocultar y editar"
- Anterior: "Necesito que hayan cuentas de admin que tanga la capacidad de editar posteos, banear cuentas, etc."
- Anterior: "Buscar usuarios y publicaciones, editar contenido, retirar o restaurar avisos, suspender y reactivar cuentas, y ver el historial de acciones."
- Vigente: una subasta frenada por revisión la reinicia o archiva el vendedor; las pujas anteriores no pasan a la nueva y no se toca ninguna orden creada.

## Qué hay hoy (leído en el código, 2026-12-31)

- Un solo nivel: `public.es_admin_remata()`, usado en unas 24 funciones y permisos de la base. Se agrega un administrador a mano en `moderacion.administradores`.
- Con pantalla: buscar cuentas, historial, cierres con falla, quitar tags, casos y devoluciones, QR de vendedores, verificaciones.
- Con base y sin pantalla: `moderar_cuenta` (revisión, baneo, reactivar) y `dar_de_baja_qr_cobro`.
- No existe: ocultar o cancelar una publicación, cortar un live, moderar el chat como Remata, silenciar, denunciar, ocultar calificaciones o tiendas, editar categorías, palabras o ajustes.
- `/admin` no tiene enlace desde el sitio.
- Huecos: el vendedor puede cambiar por fuera de la web título, descripción y condición de un producto con pujas (`proteger_producto_cliente` solo cuida estado y vendedor); un administrador puede marcar devuelto su propio pago o quitar tags de su propio live.

## Reglas propuestas

- R1 (P). Tres niveles: **Moderador de Remata** (contenido), **Pagos y soporte** (plata, reclamos, QR, identidad) y **Dueño** (todo, más baneo definitivo, equipo y ajustes). Una persona puede tener los dos primeros.
- R2 (P). El permiso se comprueba en la base, no solo escondiendo botones.
- R3 (P). Ocultar en vez de borrar. Pujas, ventas, pagos, reclamos e historial nunca se borran.
- R4 (P). Toda acción sobre otra persona pide motivo, queda en el historial y el afectado ve el motivo.
- R5 (P). Nadie actúa sobre lo propio ni sobre otro administrador, salvo el Dueño sobre su equipo. Siempre queda al menos un Dueño.
- R6 (P). Nunca se editan precio, pujas, condición, duración ni ganador. Sin pujas se pueden corregir título, descripción y categoría, guardando el antes y el después. Con pujas, solo la categoría; si el aviso engaña, se cancela.
- R7 (P). Una subasta oculta con pujas queda frenada; restaurarla sigue la regla vigente: el vendedor reinicia o archiva. No se anulan pujas sueltas.
- R8 (P). El Moderador pone una cuenta "en revisión"; solo el Dueño banea.
- R9 (P). Solo Pagos y soporte y el Dueño abren carnets, QR y evidencias.
- R10 (P). "Moderador de Remata" no es el moderador que elige el vendedor en su live; no comparten permisos.

## Etapas propuestas

### Etapa 1, antes de abrir al público

- T1. Niveles en la base, equipo (sumar, cambiar, quitar) y cierre de los huecos.
- T2. Cuentas: ver, poner en revisión, reactivar y banear desde el panel.
- T3. Publicaciones: buscar, ocultar, restaurar y cancelar, con botón "Moderar" en la subasta.
- T4. Lives: cortar, ocultar mensajes, sacar un producto, con botón "Moderar" en el live.
- T5. Inicio del panel con lo pendiente, historial con filtros y enlace desde el perfil.

### Etapa 2

- T6. "Denunciar" en subasta, live, mensaje, tienda y usuario; cola de denuncias.
- T7. Silenciar o sacar a alguien del chat.
- T8. Ocultar calificaciones y tiendas; quitar foto de perfil y corregir nombres.
- T9. Corregir título, descripción y categoría; quitar una foto.

### Etapa 3

- T10. Palabras bloqueadas, categorías y artículos prohibidos (lista: abogado).
- T11. Ajustes: comisión, plazos, pagos encendidos o apagados.
- T12. Números del sitio.

## Decisiones del usuario (2026-12-31, "si a todo")

1. Tres niveles: Moderador de Remata, Pagos y soporte, Dueño (R1).
2. Remata corrige textos ajenos solo si la subasta no tiene pujas (R6).
3. Solo el Dueño banea para siempre (R8).
4. Se arranca por la Etapa 1, con las pantallas a la vista antes de programar.

## Log

- L1 (2026-12-31). Usuario: "si a todo". No autoriza publicar: la base real y `main` piden permiso nuevo.
- L2 (2026-12-31). Maquetas de la Etapa 1 en `design/panel-admin/`: 01-inicio, 02-cuentas, 03-publicaciones, 04-moderar, 05-equipo-e-historial. Esperan el visto bueno del usuario. Propuestas nuevas por confirmar: el Dueño puede deshacer un baneo por error; quienes pujaron ven que Remata canceló la subasta, sin el motivo; Pagos y soporte mira cuentas, pero no sanciona.
- L3 (2026-12-31). Usuario: "Si" a las pantallas y a los detalles de abajo. Autoriza programar la Etapa 1, no publicarla. Falta su respuesta: número de WhatsApp para "Escribir a Remata" (se suma después; no frena).
- L4 (2027-01-01). Etapa 1 programada en `feat/panel-admin`, unida con `main` (`fe6101f`), sin publicar. Migraciones `20270130100000_admin_niveles.sql` y `20270130110000_admin_acciones.sql`; pruebas 70, 71 y 72. Una revisión independiente de permisos no encontró escaladas de nivel; lo que marcó está corregido.
- L5 (2027-01-01). Usuario: "Si avisar" a quienes pujaron cuando se oculta una subasta (ver D2); un producto sacado de un live se puede subastar igual ("Si déjalo así"); las apelaciones van "por Mail solamente", no por WhatsApp. Falta la dirección de correo: el lugar es `EscribirARemata` en `components/avisos-remata/cuenta-restringida.tsx`, que hoy no muestra nada.
- L6 (2027-01-01). Usuario: "Si publícalo". Etapa 1 publicada: base real hasta `20270130110000` y web por `main`.
- L7 (2027-01-01). Apelaciones (reemplaza lo dicho en L5 sobre `EscribirARemata`, que ya no existe). Diseño en `design/apelaciones`, aprobado con "Está bien": se apela dentro de Remata, una vez por decisión, 20 a 1.000 letras y hasta 3 fotos; en revisión responden Dueño o Moderador, cerrada solo el Dueño; Pagos y soporte no ve la sección, pero sí la respuesta en el Historial. Base: `20270131100000_apelaciones.sql`. Publicadas el 2027-01-01 con permiso ("si publicalo"), `d48e492`.
- L8 (2027-01-01). Aviso por correo desde `rematadev@gmail.com` (dirección elegida por el usuario, provisoria). Programado con Gmail y contraseña de aplicación; la página pide el correo, opcional, solo si `CORREO_USUARIO` y `CORREO_CLAVE` están cargadas. Base: `20270201100000_apelaciones_correo.sql`. Pasos en `docs/pagos-retencion.md`. Publicado el 2027-01-01 con permiso ("publicalo"), `892ba3c`; clave cargada en Vercel y aceptada por Gmail. Falta probar un envío real con una segunda cuenta.

## Detalles aprobados con las pantallas

- D1. Una cuenta baneada solo la reactiva el Dueño, con motivo. El Moderador reactiva las que están en revisión.
- D2. Al cancelar una subasta, quienes pujaron ven "Remata canceló esta subasta", sin el motivo; el vendedor ve el motivo. Al ocultar una con pujas ven "Remata ocultó esta subasta. Tu puja ya no cuenta.", porque con pujas no vuelve igual. Hay un solo aviso por persona y subasta: si después se cancela, queda el último.
- D3. Pagos y soporte mira cuentas, pero no sanciona.
- D4. El historial lo ven los tres niveles; nadie lo edita ni lo borra.
- D5. Una subasta con orden creada no se oculta ni se cancela desde Publicaciones.
- D6. Cierres con falla y tags de lives: Moderador y Dueño.
- D7. Agregar, cambiar o quitar a alguien del equipo pide motivo; esa persona lo ve.

## Contrato de T1 en la base

- `moderacion.administradores` suma `niveles text[]`: subconjunto no vacío y sin repetidos de `moderador`, `pagos`, `dueno`; `dueno` va solo. Las filas actuales y las altas a mano quedan `{dueno}`.
- `moderacion.tiene_nivel(p_nivel text)`: verdadero si quien llama tiene ese nivel o es Dueño, y su cuenta no está restringida. `public.mis_niveles_remata()` devuelve los propios, o vacío.
- `public.es_admin_remata()` pasa a significar **solo Dueño**: si una función queda sin revisar, queda cerrada y no abierta. Cada función, política y trigger que la usa se pasa al nivel que corresponde.
- Equipo, solo Dueño, jsonb `{ok}`/`{ok:false,codigo}`: `equipo_admin()`, `buscar_para_equipo(p_usuario text)`, `guardar_en_equipo(p_usuario_id uuid, p_niveles text[], p_motivo text)`, `quitar_del_equipo(p_usuario_id uuid, p_motivo text)`. Códigos: `NO_AUTORIZADO`, `NO_ENCONTRADA`, `NIVELES_INVALIDOS`, `MOTIVO_INVALIDO`, `ULTIMO_DUENO`, `CUENTA_RESTRINGIDA`. Con dos Dueños quitándose a la vez queda al menos uno. Todo deja evento.
- Huecos: nadie actúa sobre lo propio (`ES_PROPIA`) en pagos, reclamos, QR ni tags; con pujas el vendedor no cambia por fuera título, descripción, condición ni categoría.

## Contrato de T2 a T5 en la base

Ajustes a T1 (regla R5 y R6, ya aprobadas):
- El Dueño sí resuelve casos, devoluciones, QR, identidades y tags de alguien de su equipo, nunca los propios. Los demás niveles no. Las cuentas del equipo no se sancionan desde Cuentas: primero salen del equipo.
- Con pujas, el vendedor tampoco cambia por fuera `precio_base`, `incremento` ni `moneda`.

Funciones nuevas, jsonb `{ok}`/`{ok:false,codigo}`. Códigos comunes: `NO_AUTORIZADO`, `NO_ENCONTRADA`, `ES_PROPIA`, `ES_DEL_EQUIPO`, `MOTIVO_INVALIDO` (1 a 500). Toda acción deja evento y es segura ante doble toque.
- Cuentas: `cuenta_admin(p_usuario_id uuid)` (los tres niveles): nombre, usuario, celular tapado por la base, verificada, ventas, publicaciones activas y totales, estado, motivo vigente, si es del equipo, e historial de esa cuenta. Acciones: `moderar_cuenta`.
- Publicaciones (Moderador y Dueño): `publicaciones_admin(p_busqueda text, p_estado text, p_usuario_id uuid, p_antes_de timestamptz)`, `ocultar_subasta(p_subasta_id uuid, p_motivo text)`, `restaurar_subasta(...)`, `cancelar_subasta_admin(...)`. Códigos: `CON_VENTA`, `ESTADO_INVALIDO`. Sin pujas vuelve tal cual; con pujas queda frenada y el vendedor reinicia o archiva. Cancelar no se deshace y cierra sin ganador.
- Lives (Moderador y Dueño): `cortar_live_admin(p_live_id uuid, p_motivo text)`, `ocultar_mensaje_live_admin(p_mensaje_id, p_motivo text)`, `sacar_producto_live_admin(...)`. Las ventas y reservas hechas siguen.
- Inicio: `pendientes_admin()` devuelve solo los números del nivel de quien llama.
- Historial: `historial_admin` suma filtros con valores por defecto (persona, acción, desde, hasta, antes de); la llamada sin argumentos sigue sirviendo. Sin datos de pagos, QR ni carnets para el Moderador.
- Persona afectada: `mi_situacion_remata()` (su cuenta y su lugar en el equipo, con motivo; funciona aunque esté restringida) y `mis_avisos_remata()` (sus subastas ocultas, restauradas o canceladas, lives cortados, productos sacados y mensajes ocultos, con motivo). Quien pujó ve que Remata la ocultó o la canceló, sin motivo.

## T6 Denuncias: reglas aprobadas y contrato de la base (2027-01-01)

El usuario aprobó pantallas (`design/denuncias`) y reglas con «Si están bien». Sin permiso de publicación.

- Nada se oculta por cantidad: siempre decide una persona. El denunciado no sabe quién lo denunció; a quien denuncia solo se le dice que se recibió.
- Las ven Dueño y Moderador. Pagos y soporte no (ni en Inicio ni en Historial).
- Una por persona y por cosa, 20 por día. Motivo obligatorio; texto hasta 500, obligatorio con «Otra cosa».
- Nadie del equipo ve las denuncias en su contra. Las que son contra alguien del equipo solo las resuelve el Dueño, sobre el contenido; para tocar esa cuenta, primero hay que sacarla del equipo.
- Tomar una medida desde cualquier parte del panel cierra las denuncias de esa misma cosa. Poner la cuenta en revisión no cierra las de sus otras publicaciones. Sacar un producto de un live cierra las del live solo si se hace desde Denuncias: con «Moderar» el resto del live sigue por revisar.
- Las denuncias contra el único Dueño no las puede resolver nadie hasta que haya otro Dueño (pendiente de decidir con el usuario).

Estado (2027-01-01): programado, revisado y probado en local (base 3.727, página 2.255, recorrido completo en el navegador). Falta el permiso para publicar y verlo en un celular real.

Migración `20270202100000_denuncias.sql`, prueba `75_denuncias.test.sql`. Tipos: `subasta`, `live`, `mensaje`, `cuenta`.

- Persona: `mi_denuncia(tipo, id)` → `denuncia: {creado_en, revisada} | null`; `denunciar(tipo, id, motivo, detalle)` → `CUENTA_RESTRINGIDA`, `NO_AUTORIZADO`, `MOTIVO_INVALIDO`, `DETALLE_INVALIDO`, `YA_DENUNCIADA`, `NO_ENCONTRADA`, `ES_PROPIA`, `LIMITE`. Repetir el mismo envío da `ok`.
- Motivos: subasta y live `prohibido falso pago_fuera ofensivo otro`; mensaje `insultos pago_fuera datos_ajenos repetido otro`; cuenta `suplanta estafa ofensivo otro`.
- Equipo: `denuncias_admin(resueltas)`; `denuncia_admin(tipo, id, resolucion_id)` (si ya no está pendiente, `NO_ENCONTRADA` con `resolucion_id`); `resolver_denuncias(tipo, id, medida, texto, hasta, live_producto_id)` con `descartar ocultar cancelar cortar sacar_producto revisar_cuenta cerrar_cuenta` → `YA_RESUELTA`, `ESTADO_INVALIDO`, `MOTIVO_INVALIDO`, `ES_DEL_EQUIPO` y los de cada medida. `hasta` evita descartar una denuncia que nadie leyó.

## T7 a T9 Moderación: reglas aprobadas y contrato de la base (2027-01-01)

Pantallas: `design/moderacion/` (40b0543). Pantallas, reglas y cierre de los dos huecos aprobados con "si".

Común a las tres:

- Lo hacen Dueño y Moderador de Remata. Pagos y soporte no. Nunca sobre uno mismo; sobre alguien del equipo, solo el Dueño (`moderacion.bloqueo_sobre`).
- Motivo obligatorio (`moderacion.tomar_accion_contenido`), que la persona afectada lee tal cual. Levantar o volver a mostrar: motivo opcional.
- Todo queda en `moderacion.eventos` y en el Historial. Ninguna de estas decisiones dice a la persona quién la tomó.
- Estas decisiones no cierran denuncias pendientes, salvo silenciar desde Denuncias: corregir un título no responde si el artículo está prohibido.
- Tablas nuevas en el esquema `moderacion`, con RLS y sin acceso directo. Funciones `security definer set search_path = ''`, con `revoke all` y `grant` puntual.

### T7 Silenciar en los chats (`20270203100000_silencios.sql`, prueba 76)

- Alcance: `live` (solo ese live), `24h` o `7d` (todos los lives, también el propio). No hay "para siempre".
- No se puede silenciar a la vendedora en su propio live: para eso está "Cortar el live".
- Solo a quien escribió en ese live. Silenciada, la persona sigue mirando y comprando.
- `moderacion.silencios`: persona, live (null = todos), desde, hasta (null solo si es de un live), motivo, quién, levantado en y por quién.
- `personas_chat_admin(p_live_id)`: quienes escribieron, lo más nuevo primero, con último texto visible, cantidad de mensajes visibles y si ya está silenciada. Sin la vendedora ni el equipo de Remata.
- `silenciar_chat_admin(p_live_id, p_usuario_id, p_alcance, p_motivo, p_ocultar_mensajes)`. Toma el mismo candado por persona que `enviar_mensaje_live`, para que no se cuele un mensaje. Ocultar los mensajes usa el mismo camino que ocultar uno. Un silencio que ya corre y cubre lo mismo o más: `YA_SILENCIADA`; uno más largo reemplaza.
- `levantar_silencio_admin(p_silencio_id, p_motivo default null)`.
- `mi_silencio(p_live_id)` para la persona: hasta, motivo, alcance, o null.
- `enviar_mensaje_live` responde `SILENCIADO` con `hasta` y `motivo`.
- Denuncias de un mensaje: medida `silenciar` (oculta el mensaje y silencia 24 horas en todos los lives); cierra la denuncia con la acción `persona_silenciada`.
- `cuenta_admin` suma `silencio` (el que corre) y `silencios_30d`.
- Eventos: `persona_silenciada`, `silencio_levantado`.

### T8 Perfiles y tiendas (`20270203110000_perfiles_moderados.sql`, prueba 77)

- Foto: se quita y la persona no puede subir otra por 7 días. Nombre: se corrige y no puede cambiarlo por 7 días; pierde "Verificado" con la regla que ya existe, y el nombre de sus mensajes de chat también cambia.
- El equipo conserva una copia privada de la foto: bucket privado `fotos-retiradas`. La base no puede mover archivos, así que anota la foto en `moderacion.fotos_retiradas` y la tarea de cada minuto (`/api/pagos/limpieza`) la copia y borra la pública. La limpieza de fotos sueltas no borra una foto anotada sin copiar. Las copias se borran a los 90 días.
- Tienda oculta: nadie más la abre; subastas y lives siguen. La persona ve el motivo y puede cambiar la dirección; al cambiarla queda por revisar y Remata la vuelve a mostrar. Las que están por revisar suman en el Inicio.
- Calificaciones: ocultar solo el comentario (las estrellas siguen contando) o toda (no cuenta en el promedio ni en la cantidad). El comentario oculto sale de la tabla pública y se guarda en `moderacion`, porque la lectura es pública. Se puede volver a mostrar. Lo lee quien escribió; a quien recibió la calificación no se le avisa.
- Funciones: `quitar_foto_perfil_admin(p_usuario_id, p_motivo)`, `corregir_nombre_admin(p_usuario_id, p_nombre, p_apellido, p_motivo)`, `ocultar_tienda_admin(p_usuario_id, p_motivo)`, `mostrar_tienda_admin(p_usuario_id, p_motivo default null)`, `tiendas_por_revisar_admin()`, `ocultar_calificacion_admin(p_calificacion_id, p_alcance, p_motivo)` con alcance `comentario` o `toda`, `mostrar_calificacion_admin(p_calificacion_id, p_motivo default null)`, `calificaciones_admin(p_usuario_id)`, `mi_perfil_moderado()`, `mis_calificaciones_ocultas()`, `tienda_disponible(p_slug)` si la página la necesita.
- `cuenta_admin` suma lo que ven los demás: foto, tienda (dirección, oculta, por revisar) y fotos quitadas.
- Eventos: `foto_quitada`, `nombre_corregido`, `tienda_ocultada`, `tienda_mostrada`, `calificacion_ocultada`, `calificacion_mostrada`.

### T9 Corregir una publicación (`20270203120000_corregir_publicaciones.sql`, prueba 78)

- Se corrigen título, descripción, categoría y subcategoría, y se quitan fotos; nunca la última. Precio, condición y pujas no se tocan.
- Solo subastas que todavía no terminaron, también las ocultas. Con pujas se puede: siguen en pie y se avisa a quienes pujaron qué cambió (`moderacion.avisar_postores`).
- Lo que corrigió Remata no lo puede volver atrás quien vende: ese campo queda fijo, y si se quitó una foto no puede sumar fotos.
- `moderacion.correcciones`: subasta, producto, antes, después, fotos quitadas, motivo, quién, cuándo. Las fotos quitadas pasan por `moderacion.fotos_retiradas`.
- `publicacion_admin(p_subasta_id)` para el formulario y `corregir_publicacion_admin(p_subasta_id, p_titulo, p_descripcion, p_categoria, p_subcategoria, p_fotos_quitar, p_motivo, p_leido)`; si cambió desde que se leyó: `CAMBIO`. Sin cambios: `SIN_CAMBIOS`.
- `correccion_publica(p_subasta_id)`: solo la fecha, para mostrar "Corregida por Remata". `mis_avisos_remata` suma la corrección con antes, después y motivo.
- **Huecos que se cierran:** con pujas, quien vende no puede cambiar las fotos, ni la descripción desde un live (`editar_producto_live`).
- Evento: `publicacion_corregida`.
