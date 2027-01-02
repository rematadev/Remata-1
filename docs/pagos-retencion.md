# Pagos con QR y retención

Estado: **diseño aprobado en `design/pagos-retencion/` y pago simulado hecho en local** (`odd/tasks/pagos-simulado.md`, 2026-12-26). Todavía no se mueve plata de verdad: falta hablar con las empresas, elegir una y conectarla. Sirve para subastas y lives.

## Idea

El comprador paga con un QR único por compra. El dinero queda retenido y se le paga al vendedor, menos la comisión, cuando se confirma la entrega.

En la versión publicada todavía no existe, y en el código viene apagado (ver "Cómo funciona hoy"): las subastas se frenan en "Pago pendiente" y en los lives el vendedor confirma el pago a mano. La portada ya promete la retención y la devolución (`apps/web/components/landing/por-que-remata.tsx`).

## Cómo funciona hoy

El proveedor se elige en `moderacion.pagos_config`. Vacío (así queda con las migraciones), todo sigue como antes. Con `simulado`, que solo se usa en la base local, funciona el camino completo sin plata real:

| Quién | Dónde | Qué hace |
|---|---|---|
| Comprador | Hoja de pago del live, `/mis-ordenes/[id]`, `/ordenes/[id]` | Paga con el QR. En una subasta, después de acordar la entrega; en un live, antes |
| Comprador | `/mis-ordenes/[id]`, `/ordenes/live/[id]` | Ve la foto de la entrega, toca "Recibí mi producto" o reclama |
| Vendedor | `/perfil/qr` | Carga su QR; si es de otra persona, manda las fotos |
| Vendedor | `/perfil/cobros` | Ve cuánto cobra y cuándo, registra la entrega con foto y da su versión |
| Vendedor y moderadores | Estudio y pantalla del moderador | La venta se marca sola al entrar el pago; "Marcar vendido" no aparece |
| Remata | `/admin/pagos` | Resuelve reclamos y ventas trabadas, registra devoluciones y revisa los QR |

La plata pasa por `retenido`, `por_pagar` y `pagado`; un reclamo la deja en `frenado` y una devolución en `devuelto`. La plata nunca se libera sola: hace falta el "Sí, me llegó" del comprador o la decisión de Remata. Una tarea de la base paga cada minuto a los QR aprobados.

Para conectar una empresa real hace falta: un proveedor nuevo en `apps/web/lib/pagos/`, recibir su aviso y pasarlo por `moderacion.acreditar_pago`, que ya compara identificador, monto y moneda, y ordenar de verdad el pago al vendedor y la devolución, que hoy son solo cambios de estado.

## Reglas

Pedidas o aceptadas por el usuario:

1. El vendedor marca la entrega, sin fotos.
2. El comprador responde "¿Te llegó tu producto?". Con **"Sí, me llegó"** se ordena el pago al vendedor.
3. Si no responde en **24 horas** desde la entrega marcada, lo revisa Remata. El pago no se ordena solo.
4. Con "Todavía no" el pago se frena al instante. Si llegó con un problema, reclama con fotos y un motivo concreto mientras la plata siga retenida, y el pago se frena hasta que Remata lo resuelva. "Me arrepentí" no es un motivo. Remata responde en un plazo fijo.
5. El vendedor ve siempre cuánto va a recibir, con la comisión descontada, y la fecha máxima en que se libera.
6. El vendedor cobra con **su QR**, no con datos bancarios: la mayoría de quienes venden usa apps como Yape o Yolo. El QR se crea **sin monto y con vencimiento de 2 años**.
7. En los lives, el producto se marca vendido solo cuando entra el pago. Ni el vendedor ni el moderador lo confirman.
8. Si un pago entra tarde y el producto sigue libre, se lo queda quien pagó. Si ya se vendió a otra persona, se le devuelve el dinero.
9. Si el QR del vendedor está a nombre de otra persona, pasa por una revisión de Remata antes de usarse. Las dos personas mandan su carnet y una foto sosteniéndolo.

Descartadas por el usuario:

- Que el comprador le dé un código al vendedor para liberar el pago.
- Pedirle al vendedor banco, número de cuenta, titular y carnet.

Mensaje para el vendedor: "El comprador ya pagó. Entregá tranquilo, tu plata está asegurada." Solo se puede decir que el dinero lo guarda una empresa si de verdad lo retiene ella, y con su permiso para usar el nombre y el logo.

## QR a nombre de otra persona

Reglas aprobadas por el usuario. Descartó pedirle al titular un código desde su celular: su autorización es la foto con el carnet y el papel.

1. **Se comprueba el nombre de todos los QR nuevos**, no solo de los declarados como ajenos: alguien puede marcar "está a mi nombre" sin que sea cierto. Lo hace la empresa si puede (pregunta 10); si no, Remata, viendo el nombre que muestre una app bancaria al escanearlo, sin pagar.
2. Cada persona manda el carnet de ambos lados y una foto sosteniéndolo junto a un papel escrito a mano con "Remata", la fecha y el usuario del vendedor, para que no sirva una foto vieja o robada.
3. Las dos personas son mayores de edad. El nombre del carnet coincide con el del QR.
4. Un mismo QR o titular sirve para un solo vendedor. No se aceptan los de cuentas suspendidas.
5. Remata responde en 24 horas. Mientras tanto se puede vender, pero el dinero queda retenido. Si se rechaza, se explica el motivo y el vendedor carga otro QR: el dinero no se pierde.
6. Cambiar el QR avisa al vendedor y el nuevo empieza a usarse a las 24 horas, por si le robaron la cuenta. Un QR de otra persona se revisa de nuevo.
7. El titular puede pedirle a Remata que deje de usarse su QR.
8. Las fotos son privadas: solo las ve quien revisa, queda registrado quién las abrió y se borran siempre al decidir, también si se rechaza: el vendedor las manda de nuevo. Queda el resultado, quién lo aprobó y la fecha. Cuánto hay que guardar lo define el abogado.

## Muchos lives a la vez (propuesta técnica)

El QR no es del live ni del producto: es de **cada reserva**. Lo crea el sistema cuando alguien toca "Comprar", sin intervención de nadie.

1. La reserva ya es única por producto. Con ella se le pide a la empresa un QR de un solo uso, con el monto exacto, y se guarda su identificador junto a la reserva.
2. El aviso de pago trae ese identificador. Se busca la reserva por él, nunca por monto o nombre: dos compras de Bs 100 en dos lives no se confunden.
3. Se comprueba que el aviso venga de la empresa y que coincidan monto y moneda. Un aviso repetido no crea otra venta.
4. Si el aviso no llega, el sistema consulta el estado del QR, y siempre lo hace antes de vencer la reserva.
5. Si el pago entra tarde, se aplica la regla 8.
6. Si la empresa no responde al crear el QR, se reintenta; si sigue fallando, se libera el producto y se avisa al comprador. Los 15 minutos corren desde que el QR está listo.
7. Remata ve en un panel los QR creados, pagados, vencidos y con problemas, y recibe una alerta si la empresa deja de responder.

## Decidido el 2026-12-26

- Pago tardío con el producto otra vez en subasta y con pujas: se devuelve el dinero completo y la subasta sigue. Sin pujas, se lo queda quien pagó.
- Producto devuelto: el vendedor lo puede volver a publicar desde "Mis cobros", después de confirmar que ya lo tiene. Se crea una publicación nueva en "Sin publicar" y la venta anterior queda como estaba. Lo que Remata retiró no se puede volver a publicar así.

## Entrega: la arreglan entre ellos (decidido el 2026-12-27)

Plan en `odd/tasks/entrega-whatsapp.md`. Reemplaza las reglas 1 y 3, el reclamo "no llegó" y la versión anterior, donde Remata seguía el costo del Yango, su aprobación, quién lo pagaba y el "envío gratis".

**Remata no tiene nada que ver con el envío ni con su pago.** No pregunta cuánto cuesta, quién lo paga ni si ya se pidió.

1. Como en TikTok, el vendedor carga qué días, a qué hora y en qué lugar entrega.
2. Eso se ve antes de comprar. Por eso se le avisa al vendedor que el lugar es público.
3. Con la compra pagada, el comprador elige una de esas entregas o toca "No quiero esperar".
4. Si no quiere esperar, coordinan por WhatsApp un Yango o que pase a recogerlo.
5. El botón de WhatsApp aparece recién con la compra pagada, y solo entre el comprador y el vendedor de esa compra. Cada uno ve el número del otro.
6. Nadie saca fotos para confirmar la entrega.
7. Al marcarse como entregado, al comprador le aparece "¿Te llegó tu producto?". "Sí, me llegó" ordena el pago al vendedor. "Todavía no" frena la plata al instante, sin fotos ni explicaciones.
8. Si no contesta en 24 horas, **la plata no se libera sola**: Remata lo revisa siempre antes de pagar.
9. Los avisos llegan al teléfono por SMS y, cuando exista, también por la app de Remata.

Agregado al construirlo e informado al usuario, sin objeción hasta ahora:

- También lo revisa Remata si pasan 14 días desde el pago sin entrega.
- Si llegó con un problema, el comprador puede reclamar, con foto, mientras la plata siga retenida. Antes vencía a las 24 horas.

Remata no ve lo que hablan por WhatsApp: en un reclamo, cada uno cuenta su versión.

### Si se quiere volver a que Remata pida el Yango

Según sus páginas públicas, vistas el 2026-12-27:

- Yango tiene una [conexión para empresas](https://yandex.com/support/delivery-profile/en/api/express/quickstart) que consulta el costo, pide el envío, lo programa, lo sigue y lo cancela. También funciona fuera de Rusia, con una cuenta y una clave que da un gerente de Yango.
- **No está confirmada para Bolivia.** Las páginas de [Colombia](https://delivery.yango.com/co-es) y [Perú](https://delivery.yango.com/pe-es) la ofrecen; la de [Bolivia](https://delivery.yango.com/bo-es) solo habla de envíos personales.
- El precio vale unos 10 minutos: el comprador tendría que aprobarlo en ese plazo o se vuelve a consultar.
- No dice que quien recibe pueda pagar el viaje. El "pago al recibir" que figura parece ser por el producto.

## Plazo para pagar (decidido el 2026-12-27)

Quien gana una subasta tiene **24 horas** para pagar. Si no paga, la compra se cancela sola y el vendedor puede volver a publicar el producto. En los lives no cambia nada: la reserva ya vence a los 15 minutos. Con los pagos apagados no corre ningún plazo, porque no habría forma de pagar. Plan en `odd/tasks/plazo-pago.md`.

## Por decidir

- Qué empresa, y quién retiene el dinero: ella o una cuenta de Remata.
- Si la empresa elegida no puede pagarle a un QR: cambiar de empresa o pagar a mano escaneándolo.
- Si se avisa un mes antes para renovar el QR, como hoy, o con otra anticipación.
- Adónde se devuelve el dinero al comprador: a la cuenta desde la que pagó, si la empresa puede, o a un QR suyo.
- Quién paga los costos de cobro, transferencia y devolución.
- Qué se hace con el pago contra entrega, que hoy ofrece la pantalla de la orden: no pasa por la retención.
- Qué exige Bolivia para retener dinero de otros, pagarle a un tercero y guardar carnets: consultar con un abogado o contador.
- Si el QR está a nombre de una empresa: qué documento se pide.

## Empresas

Según sus páginas públicas, vistas el 2026-12-26. Ninguna muestra ahí precios ni dice si puede retener dinero de terceros.

| Empresa | Qué publica | Contacto |
|---|---|---|
| Libélula | Cobro con QR por API y transferencias automáticas (ACH) con aviso en tiempo real | +591 70621222, soporte@libelula.bo |
| Multipago | Cobros por web, app y puntos físicos; sin información técnica | +591 78005026, +591 78080754 |
| BNB | QR de un solo uso, con monto y fecha de vencimiento, y consulta de estado; no se encontró aviso automático ni pago al QR de otra persona | [Open Banking](https://www.bnb.com.bo/PortalBNB/Api/OpenBanking) |

## Preguntas para las empresas

> Hola, soy de Remata, una plataforma boliviana de subastas y ventas en vivo. Queremos cobrar con QR y pagarle al vendedor cuando el comprador confirme que recibió el producto. Quisiera saber:
>
> 1. ¿Pueden generar por API un QR por compra, de un solo uso, con monto fijo y vencimiento de 15 minutos?
> 2. ¿Avisan automáticamente a nuestro sistema cuando se paga, con el identificador del QR? ¿Cuánto demora? ¿También podemos consultar el estado de un QR?
> 3. ¿Pueden retener el dinero hasta que confirmemos la entrega, o lo depositan en nuestra cuenta?
> 4. ¿Podemos pagar por API a vendedores de distintos bancos y apps, descontando nuestra comisión?
> 5. ¿Cómo se hacen las devoluciones? ¿Vuelven solas a la cuenta de quien pagó? ¿Qué pasa si alguien paga un QR vencido?
> 6. ¿Cuánto cuesta cada cobro y cada transferencia? ¿Hay costo fijo o mínimo mensual?
> 7. ¿Qué requisitos y contrato piden? ¿Tienen un entorno de prueba?
> 8. Cuando confirmemos la entrega, ¿pueden transferirle automáticamente al vendedor, use el banco o la app que use? ¿Funciona también de noche, fines de semana y feriados? ¿Cuánto tarda en llegarle?
> 9. La mayoría de nuestros vendedores cobra con el QR de apps como Yape o Yolo. ¿Pueden pagarle automáticamente a ese QR, sin que nadie lo escanee? Lo crearían sin monto y con vencimiento de 2 años: ¿podemos guardarlo y usarlo para todos sus cobros? Si no se puede, ¿qué dato mínimo necesitan?
> 10. ¿Pueden verificar que el QR esté a nombre del vendedor?
> 11. Si la transferencia falla, ¿nos avisan y dónde queda el dinero?
> 12. ¿Podemos usar su nombre y su logo para decir que el dinero está protegido?
> 13. Vamos a tener muchas ventas en vivo a la vez. ¿Cuántos QR podemos crear por minuto y cuánto tarda cada uno? ¿Podemos anular un QR antes de que venza?
> 14. ¿Permiten pagar la venta a un QR a nombre de otra persona, con su autorización? ¿Qué documentos exigen?

Las que más pesan para elegir: 2, 3, 8 y 9.

### Respuestas

| Pregunta | Libélula | Multipago | BNB |
|---|---|---|---|
| 1 a 14 | | | |

## Pregunta para vendedores

Contarles las reglas a 5 o 10 personas que hoy venden por TikTok o Facebook: "¿Venderías así? ¿Qué te haría dudar?". Si varios frenan en lo mismo, se cambia esa regla.

## Para retomar

1. Completar las respuestas y elegir empresa.
2. Conectar la empresa elegida, detrás del mismo adaptador (ver "Cómo funciona hoy").
3. Al publicar, configurar antes el borrado de fotos (abajo).

## Borrado automático de fotos privadas (para cuando se publique)

Los carnets se borran apenas Remata decide, y las fotos de entrega o reclamo que se subieron y nunca se usaron, al día siguiente. La base avisa cada minuto a la web, solo si hay algo para borrar, y la web las borra (`POST /api/pagos/limpieza`).

**Sin configurarlo, los carnets no se borran**: hay que hacerlo antes de aceptar un QR a nombre de otra persona.

1. En Vercel: `PAGOS_LIMPIEZA_SECRET`, 32 caracteres o más, al azar. También usa `SUPABASE_SERVICE_ROLE_KEY`.
2. En el SQL Editor, con la dirección pública de la app y el mismo secreto:

   ```sql
   select vault.create_secret('<dirección de la app>/api/pagos/limpieza', 'pagos_limpieza_url');
   select vault.create_secret('<el mismo secreto>', 'pagos_limpieza_secret');
   ```

3. Comprobar que `net._http_response` tenga estado 200. Con 503, algo no se pudo borrar: el registro de la web dice qué parte, sin rutas ni nombres, y se reintenta solo.

El mismo camino guarda las fotos que Remata retira (foto de perfil o de producto): las copia al espacio privado `fotos-retiradas`, borra la pública si nadie más la usa y confirma.
A los 90 días borra la copia. Borrar la pública no limpia la caché del CDN: puede verse un rato más en su enlace directo.
Si no está ni la pública ni la copia, se registra y se da por hecha; cualquier otra falla responde 503 y se reintenta.

## Avisos por SMS de la entrega (para cuando se publique)

La base anota qué avisar y llama cada minuto a la web, solo si hay algo pendiente (`POST /api/avisos/telefono`). Cada SMS lo paga Remata. Mientras falte algo de esta lista no sale ninguno, y lo pendiente vence solo.

1. En Twilio: un número que pueda mandar SMS a Bolivia (+591) y los envíos a ese país habilitados.
2. En Vercel: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` y `AVISOS_TELEFONO_SECRET` (32 caracteres o más, al azar).
3. En el SQL Editor, con la dirección pública de la app y el mismo secreto:

   ```sql
   select vault.create_secret('<dirección de la app>/api/avisos/telefono', 'avisos_telefono_url');
   select vault.create_secret('<el mismo secreto>', 'avisos_telefono_secret');
   ```

4. Probarlo con una venta propia: que los SMS lleguen a un Entel, un Tigo y un Viva, y que el enlace abra la orden.

Límite actual: 20 SMS por minuto. Alcanza para empezar; con muchas entregas a la misma hora, los recordatorios salen repartidos en varios minutos.

## Correos de las apelaciones

Cuando Remata responde una apelación, la persona recibe un correo que solo avisa que hay respuesta; se lee dentro de Remata. Sale por el mismo camino que el borrado de fotos (`POST /api/pagos/limpieza`), así que no hace falta otro secreto en la base. Mientras falte la clave, la página no pide el correo y no sale ninguno.

1. Entrar a la cuenta de Gmail de Remata y activar la verificación en dos pasos.
2. En https://myaccount.google.com/apppasswords crear una contraseña de aplicación llamada "Remata". No es la contraseña de la cuenta, y se puede anular cuando se quiera.
3. En Vercel, para Production: `CORREO_USUARIO` (la dirección) y `CORREO_CLAVE` (las 16 letras). Volver a publicar para que las tome.
4. Probarlo con una apelación propia y ver que llegue, también mirando en spam.

Cada aviso se intenta hasta 5 veces durante tres días. Si Gmail rechaza la clave, el registro de la web dice "correos de apelaciones: falló enviar", sin direcciones. Gmail limita cuántos correos se mandan por día: alcanza para estos avisos, no para correos masivos. Para cambiar de dirección alcanza con cambiar las dos variables.
