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

Descartada por el usuario: que el comprador le dé un código al vendedor para liberar el pago.

Mensaje para el vendedor: "El comprador ya pagó. Entregá tranquilo, tu plata está asegurada." Solo se puede decir que el dinero lo guarda una empresa si de verdad lo retiene ella, y con su permiso para usar el nombre y el logo.

## Propuestas sin confirmar

- El vendedor carga una sola vez banco, número de cuenta, titular y carnet, en lugar de su QR. Un QR puede estar vencido, tener un monto fijo o ser de otra persona.
- En los lives, "Marcar vendido" pasa a ser automático cuando entra el pago: ni el vendedor ni el moderador lo confirman.

## Por decidir

- Qué empresa, y quién retiene el dinero: ella o una cuenta de Remata.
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
> 4. ¿Podemos pagar por API a vendedores con cuentas de distintos bancos, descontando nuestra comisión?
> 5. ¿Cómo se hacen las devoluciones y qué pasa si alguien paga un QR vencido?
> 6. ¿Cuánto cuesta cada cobro y cada transferencia? ¿Hay costo fijo o mínimo mensual?
> 7. ¿Qué requisitos y contrato piden? ¿Tienen un entorno de prueba?
> 8. Cuando confirmemos la entrega, ¿pueden transferirle automáticamente al vendedor, a cualquier banco de Bolivia? ¿Funciona también de noche, fines de semana y feriados? ¿Cuánto tarda en llegarle?
> 9. ¿Qué datos del vendedor necesitan? ¿Pueden pagarle a su QR o tiene que ser a su cuenta?
> 10. ¿Pueden verificar que la cuenta esté a nombre del vendedor?
> 11. Si la transferencia falla, ¿nos avisan y dónde queda el dinero?
> 12. ¿Podemos usar su nombre y su logo para decir que el dinero está protegido?

Las que más pesan para elegir: 2, 3, 4 y 8.

### Respuestas

| Pregunta | Libélula | Multipago | BNB |
|---|---|---|---|
| 1 a 12 | | | |

## Pregunta para vendedores

Contarles las reglas a 5 o 10 personas que hoy venden por TikTok o Facebook: "¿Venderías así? ¿Qué te haría dudar?". Si varios frenan en lo mismo, se cambia esa regla.

## Para retomar

1. Completar las respuestas y elegir empresa.
2. Diseñar las pantallas: pago con QR, pago retenido, confirmar entrega, reclamo y cuenta del vendedor.
3. Construir con un pago simulado, detrás de un adaptador como el de delivery, y después conectar la empresa. El diseño y el simulado no dependen de la elección.
