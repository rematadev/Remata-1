# Pagos con QR y retención

Estado: **pendiente, nada construido** (anotado el 2026-12-26). Falta hablar con las empresas y elegir una. Sirve para subastas y lives.

## Idea

El comprador paga con un QR único por compra. El dinero queda retenido y se le paga al vendedor, menos la comisión, cuando se confirma la entrega.

Hoy ninguna parte existe: las subastas se frenan en "Pago pendiente" y en los lives el vendedor confirma el pago a mano. La portada ya promete la retención y la devolución (`apps/web/components/landing/por-que-remata.tsx`).

## Reglas

Pedidas o aceptadas por el usuario:

1. La entrega se registra con foto obligatoria.
2. El comprador toca **"Recibí mi producto"** y se ordena el pago al vendedor.
3. Si no confirma ni reclama en **24 horas** desde la entrega registrada, el pago se ordena solo.
4. Si reclama dentro de ese plazo, con fotos y un motivo concreto, el pago se frena hasta que Remata lo resuelva. "Me arrepentí" no es un motivo. Remata responde en un plazo fijo.
5. El vendedor ve siempre cuánto va a recibir, con la comisión descontada, y la fecha máxima en que se libera.
6. El vendedor cobra con **su QR**, no con datos bancarios: la mayoría de quienes venden usa apps como Yape o Yolo.
7. En los lives, el producto se marca vendido solo cuando entra el pago. Ni el vendedor ni el moderador lo confirman.

Descartadas por el usuario:

- Que el comprador le dé un código al vendedor para liberar el pago.
- Pedirle al vendedor banco, número de cuenta, titular y carnet.

Mensaje para el vendedor: "El comprador ya pagó. Entregá tranquilo, tu plata está asegurada." Solo se puede decir que el dinero lo guarda una empresa si de verdad lo retiene ella, y con su permiso para usar el nombre y el logo.

## Por decidir

- Qué empresa, y quién retiene el dinero: ella o una cuenta de Remata.
- Si la empresa elegida no puede pagarle a un QR: cambiar de empresa o pagar a mano escaneándolo.
- Cómo se controla el QR del vendedor: que sea suyo, sin monto fijo y sin vencer, y cómo se le avisa para renovarlo.
- Qué pasa con el permiso "Marcar vendido" de los moderadores, que deja de hacer falta.
- Plazo de Remata para resolver un reclamo.
- Quién registra la entrega y sube la foto, sobre todo si no va por Yango.
- Quién paga los costos de cobro, transferencia y devolución.
- Qué se hace con el pago contra entrega, que hoy ofrece la pantalla de la orden: no pasa por la retención.
- Qué exige Bolivia para retener dinero de otros: consultar con un abogado o contador.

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
> 1. ¿Pueden generar por API un QR por compra, con monto fijo y vencimiento de 15 minutos?
> 2. ¿Avisan automáticamente a nuestro sistema cuando se paga? ¿Cuánto demora?
> 3. ¿Pueden retener el dinero hasta que confirmemos la entrega, o lo depositan en nuestra cuenta?
> 4. ¿Podemos pagar por API a vendedores de distintos bancos y apps, descontando nuestra comisión?
> 5. ¿Cómo se hacen las devoluciones y qué pasa si alguien paga un QR vencido?
> 6. ¿Cuánto cuesta cada cobro y cada transferencia? ¿Hay costo fijo o mínimo mensual?
> 7. ¿Qué requisitos y contrato piden? ¿Tienen un entorno de prueba?
> 8. Cuando confirmemos la entrega, ¿pueden transferirle automáticamente al vendedor, use el banco o la app que use? ¿Funciona también de noche, fines de semana y feriados? ¿Cuánto tarda en llegarle?
> 9. La mayoría de nuestros vendedores cobra con el QR de apps como Yape o Yolo. ¿Pueden pagarle automáticamente a ese QR, sin que nadie lo escanee? ¿Sirve guardarlo una vez y usarlo siempre, o vence? Si no se puede, ¿qué dato mínimo necesitan?
> 10. ¿Pueden verificar que el QR esté a nombre del vendedor?
> 11. Si la transferencia falla, ¿nos avisan y dónde queda el dinero?
> 12. ¿Podemos usar su nombre y su logo para decir que el dinero está protegido?

Las que más pesan para elegir: 2, 3, 8 y 9.

### Respuestas

| Pregunta | Libélula | Multipago | BNB |
|---|---|---|---|
| 1 a 12 | | | |

## Pregunta para vendedores

Contarles las reglas a 5 o 10 personas que hoy venden por TikTok o Facebook: "¿Venderías así? ¿Qué te haría dudar?". Si varios frenan en lo mismo, se cambia esa regla.

## Para retomar

1. Completar las respuestas y elegir empresa.
2. Diseñar las pantallas: pago con QR, pago retenido, confirmar entrega, reclamo y QR del vendedor.
3. Construir con un pago simulado, detrás de un adaptador como el de delivery, y después conectar la empresa. El diseño y el simulado no dependen de la elección.
