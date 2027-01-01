# REMATA: pendientes

> Qué está hecho y qué falta. Revisado contra el código el 2026-12-29.
> Al terminar algo, moverlo a "Hecho" en el mismo cambio.

## En curso

Plan: `odd/tasks/cierre-pendientes.md`.

- [x] Ingreso con contraseña y código por SMS, con "recordar este equipo" (`docs/login-sms.md`): publicado y probado en el sitio el 2026-12-29. Falta probar ahí el alta de una cuenta nueva y la recuperación de contraseña
- [x] Fotos obligatorias al publicar una subasta (`odd/tasks/fotos-subasta.md`): publicadas el 2026-12-29, con la cámara probada en un celular real
- [x] La insignia automática pasa de "Verificado" a "Buen vendedor": publicado el 2026-12-29

## Falta para salir

### Para construir

- [ ] **Controles al crear una subasta desde fuera del formulario.** La base revisa estado, pujas, ganador y precio inicial, pero no la duración, la moneda ni `precio_reserva`; un producto nuevo puede entrar con cualquier estado.
- [x] **Verificado por Remata** (`odd/tasks/verificado.md`): carnet de los dos lados y selfie, solo los ve Remata. Publicado el 2026-12-30 por decisión del usuario, antes de la revisión del abogado.

### Depende de decisiones o cuentas

- [ ] Elegir la empresa de pagos y conectarla. Hoy los pagos son simulados y están apagados (`docs/pagos-retencion.md`, "Por decidir")
- [ ] Twilio: probar los códigos con más números (ya llegó a uno el 2026-12-28) y conectar Messaging para los avisos de entrega
- [ ] Amazon IVS y sus claves en Vercel, con prueba de video real (`docs/lives.md`)
- [ ] Dominio `remata.bo`: los enlaces de los SMS apuntan ahí
- [ ] **Abogado, pendiente y prioritario:** "Verificado por Remata" ya recibe carnets y selfies en el sitio publicado y la política de privacidad sigue oculta. Tiene que revisar: guardar carnets y selfies, términos y privacidad (con los datos del responsable), y retener plata de otros. El contador también ve lo último
- [ ] Copias de seguridad de la base real
- [x] Borrado de fotos privadas configurado y comprobado en el sitio real el 2026-12-30 (`docs/pagos-retencion.md`)
- [ ] Decidir qué pasa con el pago contra entrega cuando se activen los pagos

### Última prueba

- [ ] Una venta completa con plata real, en subasta y en live, con teléfonos Android y iPhone

## Deuda técnica

- [ ] El email no se verifica: alguien podría registrar el de otra persona (decidido: "Solo se guarda")
- [x] Cinco arreglos de `odd/tasks/cierre-cinco.md`, publicados el 2026-12-31:
  - [x] La base controla duración, inicio, moneda y estado al crear una subasta por fuera del formulario
  - [x] El ingreso no dice que mandó un código cuando se llegó al límite
  - [x] Una subasta que falla al cerrarse queda anotada, se reintenta cada vez más espaciado y se ve en `/admin`
  - [x] Un guardado de tags atrasado no pisa a uno más nuevo
  - [x] Pruebas de envío en los formularios de datos y de ingreso
- [ ] Tags, caso muy raro: con dos guardados colgados a la vez y la página recargada, podría quedar el más viejo

## Después de salir

- [ ] Orden 2-1-1 en lives y subastas: aprobado, sin aplicar. Espera unas dos semanas de vistas reales y el visto bueno (`odd/tasks/lives-tags.md`)
- [ ] Precio fijo fuera de los lives, con oferta y contraoferta
- [ ] Marcar un producto como vendido por fuera
- [ ] Destacar publicaciones (bump) con pago por QR
- [ ] Notificaciones en la app y centro de notificaciones
- [ ] Avisar por SMS al vendedor apenas le pagan (sin decidir)
- [x] Verificación de personas: ver "Verificado por Remata"
- [ ] Compartir una subasta
- [ ] Reportar a una persona o publicación
- [ ] Modo oscuro y guía para vendedores nuevos

### Más adelante

- [ ] Remata Flash con TikTok Live
- [ ] Oferta privada a visitantes frecuentes y precio sugerido
- [ ] App móvil
- [ ] Verificación física de artículos caros
- [ ] API para vendedores frecuentes
- [ ] Más ciudades

## Hecho y publicado

- [x] Registro, ingreso con usuario y contraseña, recuperación y bloqueo por intentos
- [x] Subastas en tiempo real, pujas, extensión de tiempo y cierre automático
- [x] Tiendas opcionales, subcategorías, "Mis publicaciones" y panel de vendedor
- [x] Calificaciones, solo de quien ganó la subasta
- [x] Administración: panel con tres niveles (Moderador, Pagos y soporte, Dueño): cuentas, publicaciones, lives, equipo e historial. Denuncias, silenciar y corregir textos son la Etapa 2 (`odd/tasks/panel-admin.md`)
- [x] Lives: feed, chat, compra con reserva de 15 minutos, estudio, lista de productos y moderadores. El video real espera la cuenta de Amazon
- [x] Tags y buscador de lives
- [x] Registro de vistas de lives y subastas
- [x] Pagos con QR y retención, simulados y apagados
- [x] Plazo de 24 horas para pagar y volver a publicar
- [x] Entrega entre comprador y vendedor: días y lugares, o coordinación por WhatsApp
- [x] Portada sin promesas que todavía no se cumplen y horas siempre en hora de Bolivia
- [x] Archivado a los 7 días de lo que quedó "Sin publicar", con aviso un día antes
- [x] Borrador de términos y privacidad, oculto hasta la revisión de un abogado

## Descartado

- **Chat por compra:** lo reemplaza WhatsApp (propuesto el 2026-12-29).
- **Remata pide y cobra el Yango:** lo coordinan ellos. El código quedó en `apps/web/lib/entrega/delivery/` por si se retoma.
- **Foto obligatoria al entregar** y **código del comprador para liberar el pago.**
- **12 horas para responder:** lo reemplazan el plazo de pago y la revisión de Remata a las 24 horas sin respuesta.
