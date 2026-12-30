# Cierre de pendientes

Goal: terminar lo empezado antes de sumar funciones. Ramas `fix/cierre-pendientes` (C2 a C5) y `feat/login-sms-cierre` (C1). Sin publicar hasta que el usuario lo pida.

## Specs

- S1. Portada: del asistente, aceptado: "Dice 'Tu plata queda retenida hasta que confirmés la entrega', pero eso todavía no funciona con plata real. Cambiaría el texto hasta que se active." Ningún texto público promete retención, devolución, garantía, verificación ni precio fijo mientras no existan. Se conserva lo que sí es cierto: el precio con el que se gana no cambia, cada quien elige día y lugar o coordina por WhatsApp, y las calificaciones vienen de compras hechas en Remata.
- S2. Las horas y fechas se ven siempre en hora de Bolivia (`America/La_Paz`), igual en el servidor y en el navegador. Corrige el error React #418 de `/subastas/[id]`.
- S3. PRD TI-04: "Productos sin actividad en 7 días reciben aviso al día 6 y se archivan al día 7". Hoy vale para lo que está "Sin publicar" (estado `borrador`): una subasta ya termina sola.
- S4. El aviso del día 6 se ve en "Mis publicaciones", junto al producto. Sin SMS. Lo archivado no se borra: el vendedor lo recupera con un toque y vuelve a "Sin publicar" con 7 días nuevos.
- S5. No se archiva lo que está en un live abierto (preparando o en vivo) ni lo que tiene una reserva o una compra en curso. Editar o recuperar un producto, o que termine el live donde estaba, reinicia los 7 días. Al publicar esto nadie pierde nada de golpe: los productos que ya existen cuentan desde ese día.
- S6. Borrador de `/terminos` y `/privacidad`, en español simple y fiel a lo que hace la app. Lo revisa un abogado antes de publicarse. Mientras falten los datos del responsable o la revisión, las páginas no existen para el público y el ingreso no dice que la persona aceptó algo que no puede leer.
- S7. `BACKLOG.md` y `CLAUDE.md` dicen lo que de verdad está hecho y lo que falta.

## Tasks

- [x] C1 · Ingreso con SMS (`odd/tasks/login-sms-equipo.md`, en su rama)
- [x] C2 · Portada (S1)
- [x] C3 · Horas de Bolivia y archivado (S2 a S5). Migración `20270124100000_archivar_inactivos.sql`, pruebas `62_archivar_inactivos.test.sql`
- [x] C4 · Términos y privacidad (S6)
- [x] C5 · Lista de pendientes (S7)
- [x] C6 · Pruebas completas y recorrido en Chrome
- [x] C7 · Calificar solo con una subasta ganada y fecha real de la tienda. Migración `20270124110000_calificaciones_reales.sql`, pruebas `63_calificaciones_reales.test.sql`

## Log

- L1. "Que toca hacer. Quiero terminar todo antes que pasar a una nueva funcionalidad"
- L2. "Hace los 5 puntos de lo que podes cerrar"
