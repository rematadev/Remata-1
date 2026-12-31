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
