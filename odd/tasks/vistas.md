# Registro de vistas de lives y subastas

Goal: saber cuántas personas distintas vieron cada live y cada subasta, para poder ordenar después con el 2-1-1 (`odd/tasks/lives-tags.md`). Esta etapa solo cuenta: no cambia ningún orden ni nada que la gente vea.

## Specs

- S1. Del usuario: aprobó empezar a registrar las vistas unas dos semanas antes de cambiar el orden.
- S2. Cada persona cuenta una sola vez por live o subasta. Con cuenta se usa su usuario; sin cuenta, un número al azar guardado en su navegador.
- S3. El vendedor no suma en lo suyo. Una cuenta restringida tampoco.
- S4. Cuenta cuando se vio 3 segundos seguidos: el live en pantalla, la tarjeta de la subasta con al menos la mitad a la vista, o su página abierta. Con la pestaña oculta no cuenta.
- S5. Solo cuentan lives al aire y subastas activas.
- S6. Nadie puede leer quién vio qué. No se arma un perfil de intereses. El detalle por persona se borra 30 días después de que termina; queda solo el total.
- S7. Las personas con cuenta y sin cuenta se cuentan por separado, porque sin cuenta es fácil inflar el número. Hay un tope por pedido y por visitante.
- S8. Si el registro falla, la página funciona igual y la persona no ve nada.

## Contrato entre base y web

Migración `supabase/migrations/20270123100000_vistas.sql`, pruebas en `61_vistas.test.sql`.

- `public.registrar_vistas(p_tipo text, p_ids uuid[], p_visitante uuid) returns void`: para `anon` y `authenticated`. `p_tipo` es `live` o `subasta`. Hasta 50 ids por pedido. Lo que no corresponde se ignora sin avisar. Con sesión, `p_visitante` se ignora.
- `moderacion.vistas(tipo, objetivo_id, persona, con_cuenta, vista_en)`: detalle, sin acceso desde la web.
- `moderacion.vistas_total(tipo, objetivo_id, con_cuenta, personas)`: totales, sin acceso desde la web.
- Tarea diaria `limpiar-vistas`: borra el detalle de lo que terminó hace más de 30 días.

## Tasks

- [x] V1 · Base (S2, S3, S5, S6, S7)
- [x] V2 · Web: lives, tarjetas y página de subasta (S2, S4, S8)
- [x] V3 · Pruebas completas y recorrido en Chrome

## Log

- 2026-12-28: V1 a V3 terminadas. Base: 2550 pruebas. Web: 1728 pruebas, tipos, lint y compilación. Recorrido en Chrome: 7 pasos, sin errores.
- Las tarjetas cuentan en todos los lugares donde aparecen (inicio, tiendas, listas propias), no solo en `/subastas`.
- El tope es de 300 vistas nuevas por hora y por visitante sin cuenta. Se puede esquivar cambiando el número del navegador: por eso los totales van separados.
- Un vendedor que mira lo suyo sin iniciar sesión sí cuenta, porque no se lo puede reconocer. Una persona que mira con y sin cuenta suma una vez en cada total.
