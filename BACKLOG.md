# REMATA: pendientes

> Qué está hecho y qué falta. Revisado contra el código el 2026-12-29.
> Al terminar algo, moverlo a "Hecho" en el mismo cambio.

## Listo, falta publicar

Plan: `odd/tasks/cierre-pendientes.md`. Probado junto el 2026-12-29 en la rama `feat/login-sms-cierre`.

- [x] Ingreso con contraseña y código por SMS, con "recordar este equipo" (`docs/login-sms.md`)
- [x] Portada sin promesas que todavía no se cumplen
- [x] Horas siempre en hora de Bolivia
- [x] Archivar a los 7 días lo que quedó "Sin publicar"
- [x] Borrador de términos y privacidad, oculto hasta la revisión de un abogado
- [x] Calificar solo con una subasta ganada, y "Miembro desde" con la fecha real de la tienda
- [ ] Publicar: la base y la web salen juntas, y el ingreso por SMS necesita Twilio y su propia ventana (`docs/login-sms.md`)

## Falta para salir

### Para construir

- [ ] **Fotos al publicar una subasta.** El formulario no las pide y `lib/publicar/actions.ts` guarda `fotos: []`. Solo la carga rápida de lives sube fotos.
- [ ] **Controles al crear una subasta desde fuera del formulario.** La base revisa estado, pujas, ganador y precio inicial, pero no la duración, la moneda ni `precio_reserva`; un producto nuevo puede entrar con cualquier estado.
- [ ] **Publicar en un solo paso.** Son dos altas separadas; si falla la segunda, el producto puede quedar suelto, porque el vendedor no tiene permiso para borrarlo.

### Depende de decisiones o cuentas

- [ ] Elegir la empresa de pagos y conectarla. Hoy los pagos son simulados y están apagados (`docs/pagos-retencion.md`, "Por decidir")
- [ ] Twilio: Verify para los códigos y Messaging para los avisos de entrega, con prueba en un número boliviano
- [ ] Amazon IVS y sus claves en Vercel, con prueba de video real (`docs/lives.md`)
- [ ] Dominio `remata.bo`: los enlaces de los SMS apuntan ahí
- [ ] Abogado o contador: retener plata de otros, guardar carnets, y revisar términos y privacidad
- [ ] Copias de seguridad de la base real
- [ ] Configurar el borrado de fotos privadas (`docs/pagos-retencion.md`)
- [ ] Decidir qué pasa con el pago contra entrega cuando se activen los pagos

### Última prueba

- [ ] Una venta completa con plata real, en subasta y en live, con teléfonos Android y iPhone

## Deuda técnica

- [ ] El email no se verifica: alguien podría registrar el de otra persona (decidido: "Solo se guarda")
- [ ] Faltan pruebas de envío en los formularios de datos y de ingreso
- [ ] El reenvío de código dice "te enviamos un código" aunque se haya llegado al límite
- [ ] Una subasta que falla al cerrarse se reintenta cada minuto, sin marca de error ni tope por vuelta
- [ ] Un guardado de tags cortado por tiempo podría llegar después de uno más nuevo

## Después de salir

- [ ] Orden 2-1-1 en lives y subastas: aprobado, sin aplicar. Espera unas dos semanas de vistas reales y el visto bueno (`odd/tasks/lives-tags.md`)
- [ ] Precio fijo fuera de los lives, con oferta y contraoferta
- [ ] Marcar un producto como vendido por fuera
- [ ] Destacar publicaciones (bump) con pago por QR
- [ ] Notificaciones en la app y centro de notificaciones
- [ ] Avisar por SMS al vendedor apenas le pagan (sin decidir)
- [ ] Verificación de vendedores: la insignia existe, falta el proceso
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
- [x] Calificaciones después de la compra
- [x] Administración: moderación de cuentas y publicaciones, casos y tags
- [x] Lives: feed, chat, compra con reserva de 15 minutos, estudio, lista de productos y moderadores. El video real espera la cuenta de Amazon
- [x] Tags y buscador de lives
- [x] Registro de vistas de lives y subastas
- [x] Pagos con QR y retención, simulados y apagados
- [x] Plazo de 24 horas para pagar y volver a publicar
- [x] Entrega entre comprador y vendedor: días y lugares, o coordinación por WhatsApp

## Descartado

- **Chat por compra:** lo reemplaza WhatsApp (propuesto el 2026-12-29).
- **Remata pide y cobra el Yango:** lo coordinan ellos. El código quedó en `apps/web/lib/entrega/delivery/` por si se retoma.
- **Foto obligatoria al entregar** y **código del comprador para liberar el pago.**
- **12 horas para responder:** lo reemplazan el plazo de pago y la revisión de Remata a las 24 horas sin respuesta.
