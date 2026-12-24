# REMATA — Product Requirements Document

**Versión:** 1.0 — MVP  
**Mercado:** Santa Cruz de la Sierra, Bolivia  
**Año:** 2025  
**Estado:** En desarrollo

---

## 1. Visión del producto

Remata es la primera plataforma de subastas online con entrega garantizada de Bolivia. Permite a cualquier persona vender y comprar artículos usados o nuevos de forma segura, con pago retenido hasta confirmar la entrega y logística integrada con Yango en Santa Cruz de la Sierra.

> **Problema central:** Cientos de miles de bolivianos compran y venden por Facebook Marketplace y TikTok todos los meses sin ninguna protección. El pago se hace adelantado, la entrega se coordina manualmente, y si algo falla no hay recurso. Remata es la capa de confianza e infraestructura que ese mercado necesita.

### 1.1 Declaración de visión

Para compradores y vendedores bolivianos que realizan transacciones informales sin protección, Remata es una plataforma de comercio entre personas que — a diferencia de Facebook Marketplace — garantiza el pago, coordina la entrega y construye confianza mediante reputación verificada.

### 1.2 Objetivos de negocio

- Capturar el 1% del mercado informal de Santa Cruz en el primer año (4.000-5.000 transacciones/mes)
- Generar Bs 120.000-150.000 de ingreso mensual al finalizar el año 1
- Establecer a Remata como la plataforma de referencia para compraventa segura en Bolivia
- Cerrar partnership con Yango como infraestructura logística exclusiva en el primer año

---

## 2. Usuarios objetivo

### 2.1 Perfil del comprador

| Aspecto | Detalle |
|---|---|
| Edad | 18-45 años, Santa Cruz de la Sierra |
| Dispositivo | Smartphone Android o iPhone |
| Comportamiento | Usa Facebook, TikTok, WhatsApp diariamente |
| Experiencia previa | Realizó al menos una compra en Marketplace |

**Necesidades:**
- Saber que el vendedor es real y confiable
- No pagar adelantado sin garantía
- Recibir el artículo en su casa sin complicaciones
- Poder reclamar si algo falla

**Frustraciones:**
- Miedo a ser estafado con pagos adelantados
- Coordinar la entrega es lento y tedioso
- No sabe la condición real del artículo
- No tiene a quién reclamar si hay problemas

### 2.2 Perfil del vendedor

| Aspecto | Detalle |
|---|---|
| Edad | 20-50 años, Santa Cruz de la Sierra |
| Tipo | Vende artículos usados o importados |
| Canal actual | Activo en TikTok Live o Marketplace |
| Frecuencia | Vende ocasional o frecuentemente |

**Necesidades:**
- Llegar a más compradores potenciales
- Cobrar de forma segura y rápida
- No perder tiempo coordinando cada entrega
- Construir reputación que le permita vender más caro

**Frustraciones:**
- Compradores que no aparecen al punto de encuentro
- Negociaciones interminables por WhatsApp
- No sabe si el comprador es serio
- Difícil manejar múltiples ventas al mismo tiempo

---

## 3. Alcance del MVP

### 3.1 Lo que SÍ incluye el MVP

| Módulo 🔨 Subastas | Módulo 🏪 Tiendas | Infraestructura |
|---|---|---|
| Subastas en tiempo real | Catálogo de productos | Auth por celular + OTP SMS |
| Timer con extensión automática | Precio fijo | Pagos QR únicos por orden |
| Sistema de pujas concurrentes | Marcar como vendido externamente | Cash on delivery via Yango |
| Oferta y contraoferta | URL pública @slug | Coordinación de entrega |
| Condición estandarizada del item | Archivado automático 7 días | Chat acotado por orden |
| Bump — destacar en feed | Historial de precio | Sistema de reputación 1-5 |
| Notificaciones push | Métricas de visitas | Notificaciones en tiempo real |

**Lives con venta directa:** adelantados desde V3 (DEC-010). El primero que toca "Comprar" reserva y tiene 15 minutos para pagar. Reglas y activación en `docs/lives.md`.

### 3.2 Fuera del alcance del MVP

| Feature | Razón | Cuándo |
|---|---|---|
| Remata Flash (TikTok Live) | Requiere diseño cuidadoso y datos reales de comportamiento | V2 |
| Escrow automático con API bancaria | No existen APIs bolivianas con retención automática | Futuro |
| Oferta privada a visitantes | Necesita datos históricos de visitas | V2 |
| Precio sugerido por IA | Requiere volumen de transacciones previas | V2 |
| Verificación física de items | Requiere infraestructura física en SCZ | V3 |

---

## 4. Requerimientos funcionales

### 4.1 Autenticación

| ID | Requerimiento | Prioridad | Estado |
|---|---|---|---|
| AU-01 | El usuario se registra con su número de celular boliviano (8 dígitos, empieza en 6 o 7) | P0 | En desarrollo |
| AU-02 | Se envía un código OTP de 6 dígitos por SMS via Twilio Verify | P0 | En desarrollo |
| AU-03 | El código expira en 10 minutos y no puede reutilizarse | P0 | En desarrollo |
| AU-04 | Primera vez: el usuario completa su perfil (nombre, es_vendedor, slug) | P0 | En desarrollo |
| AU-05 | El slug de tienda es único y se valida en tiempo real | P0 | En desarrollo |
| AU-06 | El middleware protege rutas privadas y redirige con ?redirect= | P0 | En desarrollo |
| AU-07 | Un número de celular no puede tener dos cuentas | P0 | En desarrollo |

### 4.2 Subastas

| ID | Requerimiento | Prioridad | Estado |
|---|---|---|---|
| SU-01 | El vendedor publica un artículo con fotos, condición obligatoria, precio base y duración | P0 | Pendiente |
| SU-02 | Las pujas se muestran en tiempo real a todos los usuarios con la subasta abierta | P0 | Pendiente |
| SU-03 | La función `procesar_puja()` maneja concurrencia atómicamente en PostgreSQL | P0 | Pendiente |
| SU-04 | Si hay puja en el último minuto, el timer se extiende 2 minutos automáticamente | P0 | Pendiente |
| SU-05 | El vendedor no puede pujar en su propia subasta | P0 | Pendiente |
| SU-06 | Al terminar la subasta se crea una orden y se notifica al ganador | P0 | Pendiente |
| SU-07 | El comprador recibe notificación push cuando lo superan en una puja | P1 | Pendiente |
| SU-08 | El precio de subasta es vinculante y no se puede renegociar | P0 | Pendiente |

### 4.3 Tiendas

| ID | Requerimiento | Prioridad | Estado |
|---|---|---|---|
| TI-01 | Cada vendedor tiene una tienda en remata.bo/@slug con URL pública | P0 | Pendiente |
| TI-02 | El vendedor puede publicar productos en modo precio fijo o subasta | P0 | Pendiente |
| TI-03 | El vendedor puede marcar un producto como vendido externamente con un tap | P0 | Pendiente |
| TI-04 | Productos sin actividad en 7 días reciben aviso al día 6 y se archivan al día 7 | P1 | Pendiente |
| TI-05 | El historial de precio muestra cuánto bajó desde la publicación original | P1 | Pendiente |
| TI-06 | El bump destaca el producto en el feed por 24 horas previo pago | P1 | Pendiente |
| TI-07 | La tienda es indexable por Google con metadata correcta (SEO) | P1 | Pendiente |

### 4.4 Oferta y contraoferta

| ID | Requerimiento | Prioridad | Estado |
|---|---|---|---|
| OF-01 | El comprador puede hacer una oferta en items de precio fijo | P1 | Pendiente |
| OF-02 | El vendedor tiene 24 horas para aceptar, rechazar o contraoferta | P1 | Pendiente |
| OF-03 | Si no hay respuesta en 24 horas la oferta expira automáticamente | P1 | Pendiente |
| OF-04 | Solo puede haber una negociación activa por producto por comprador | P1 | Pendiente |
| OF-05 | Si el vendedor acepta se crea una orden automáticamente | P1 | Pendiente |

### 4.5 Coordinación de entrega

| ID | Requerimiento | Prioridad | Estado |
|---|---|---|---|
| CE-01 | Al cerrarse una venta ambas partes reciben notificación para coordinar | P0 | Pendiente |
| CE-02 | El vendedor indica cuándo puede tener el item listo | P0 | Pendiente |
| CE-03 | El comprador elige: delivery a domicilio o pickup en el vendedor | P0 | Pendiente |
| CE-04 | Remata propone un horario compatible y ambos lo confirman | P0 | Pendiente |
| CE-05 | Yango se dispatch solo después de que ambas partes confirmaron | P0 | Pendiente |
| CE-06 | Si el vendedor no responde en 12 horas recibe penalización de reputación | P0 | Pendiente |
| CE-07 | Si el comprador no responde en 12 horas pierde la reserva | P0 | Pendiente |
| CE-08 | La entrega máxima es 72 horas desde que se coordinó | P0 | Pendiente |

### 4.6 Pagos

| ID | Requerimiento | Prioridad | Estado |
|---|---|---|---|
| PA-01 | El pago se procesa después de coordinar la entrega, nunca antes | P0 | Pendiente |
| PA-02 | Cada orden genera un QR único vinculado a esa transacción específica | P0 | Pendiente |
| PA-03 | Los fondos quedan retenidos hasta que se confirme la entrega | P0 | Pendiente |
| PA-04 | La foto de entrega obligatoria libera los fondos al vendedor | P0 | Pendiente |
| PA-05 | El cash on delivery permite al repartidor cobrar en efectivo | P0 | Pendiente |
| PA-06 | La comisión de Remata es 7% del precio final, mínimo Bs 5 | P0 | Pendiente |

---

## 5. Requerimientos no funcionales

| Categoría | Requerimiento | Métrica |
|---|---|---|
| Rendimiento | Las pujas deben reflejarse en menos de 500ms para todos los viewers | < 500ms latencia en Realtime |
| Disponibilidad | La plataforma debe estar disponible el 99% del tiempo | < 7.2 horas de downtime/mes |
| Seguridad | Ninguna key secreta puede estar expuesta en código cliente | 0 secrets en bundle de cliente |
| Seguridad | Row Level Security activa en todas las tablas | 100% tablas con RLS |
| Escalabilidad | La arquitectura debe soportar 10x el volumen inicial sin refactoring | Supabase + Vercel Edge |
| Usabilidad | La app debe funcionar correctamente en pantallas de 375px | Mobile-first, 375px mínimo |
| SEO | Las tiendas deben ser indexables por Google | Server-side rendering con metadata |
| Accesibilidad | Contraste mínimo AA en todos los textos | WCAG 2.1 AA |
| TypeScript | Cero errores de TypeScript en producción | `npx tsc --noEmit` = 0 errores |

---

## 6. Stack técnico

| Capa | Tecnología | Razón |
|---|---|---|
| Web | Next.js 15 + TypeScript | App Router, SSR para SEO, Server Actions |
| Mobile (V2) | React Native + Expo SDK 52 | iOS + Android desde un código, compatible con vibe coding |
| Base de datos | Supabase (PostgreSQL) | Relacional, transacciones atómicas, Realtime integrado |
| Tiempo real | Supabase Realtime | WebSockets nativos para pujas en vivo |
| Auth | Supabase Auth + Twilio | OTP SMS por número de celular boliviano |
| Styling | Tailwind CSS + shadcn/ui | Diseño consistente, mobile-first |
| Delivery | Yango API | Red activa en Santa Cruz, API empresarial |
| Deploy web | Vercel | CI/CD automático, Edge Network global |
| Deploy mobile | Expo EAS | Build y publicación en App Store + Play Store |
| SMS | Twilio Verify | Verificación OTP confiable en Bolivia |
| IA asistida | Claude Code + Context7 | Desarrollo acelerado con documentación actualizada |

---

## 7. Modelo de datos

El schema completo está en Supabase. Estas son las entidades principales y sus relaciones.

| Tabla | Propósito | Relaciones clave |
|---|---|---|
| `usuarios` | Perfiles de compradores y vendedores | 1:1 con auth.users |
| `tiendas` | Catálogo público del vendedor (@slug) | 1:1 con usuarios |
| `productos` | Artículos publicados en cualquier modo | N:1 con tiendas |
| `subastas` | Subastas activas con timer y precio actual | 1:1 con productos |
| `pujas` | Historial de pujas por subasta | N:1 con subastas y usuarios |
| `ofertas` | Negociación en precio fijo | N:1 con productos |
| `ordenes` | Transacción generada al cerrarse una venta | N:1 con productos |
| `coordinacion_entrega` | Disponibilidad de ambas partes | 1:1 con ordenes |
| `mensajes` | Chat acotado por orden | N:1 con ordenes |
| `calificaciones` | Reputación 1-5 por transacción | N:1 con ordenes |
| `notificaciones` | Alertas en tiempo real por usuario | N:1 con usuarios |
| `bumps` | Historial de destacados pagados | N:1 con productos |
| `visitas_producto` | Tracking para oferta privada (V2) | N:1 con productos |
| `categorias` | 10 categorías bolivianas fijas | 1:N con productos |

### 7.1 Función crítica

```sql
-- Llamar siempre esta función para procesar pujas
-- Maneja concurrencia, extensión automática y validaciones atómicamente
procesar_puja(subasta_id uuid, comprador_id uuid, monto numeric) → jsonb
```

### 7.2 Enums importantes

```
condicion_producto: nuevo_con_etiqueta | nuevo_sin_etiqueta | como_nuevo | buen_estado | aceptable | para_reparar

estado_producto: borrador | activo_precio_fijo | en_subasta | reservado | vendido | vendido_externamente | archivado | pausado

estado_orden: pendiente_coordinacion | coordinando | coordinada | pagada | en_preparacion | en_delivery | entregada | completada | cancelada | en_disputa

estado_oferta: pendiente | aceptada | rechazada | contraoferta_enviada | expirada | cancelada
```

---

## 8. Flujos de usuario principales

### 8.1 Flujo de compra por subasta

1. Comprador ve el feed de subastas activas
2. Abre una subasta y ve el precio actual y el timer
3. Ingresa un monto mayor al actual + incremento mínimo
4. La puja se procesa atómicamente en PostgreSQL
5. Todos los viewers ven el nuevo precio en tiempo real
6. Si alguien puja en el último minuto, el timer se extiende 2 min
7. Al terminar, el ganador recibe notificación
8. Ambas partes coordinan la entrega dentro de 12 horas
9. El comprador paga por QR o elige cash on delivery
10. Yango recoge el artículo y lo entrega con foto obligatoria
11. La foto libera los fondos al vendedor automáticamente
12. Ambas partes se califican mutuamente

### 8.1.b Flujo de compra en un live

1. El vendedor prepara el live con productos de su catálogo o de la carga rápida y transmite
2. Muestra un producto; el primero que toca "Comprar" lo reserva al precio que ve
3. Si el producto está en subasta, la subasta queda en pausa
4. El comprador paga dentro de los 15 minutos y avisa; el vendedor confirma que recibió el dinero
5. Se crea la orden y las partes coordinan la entrega
6. Sin confirmación a tiempo, el producto vuelve a la venta y la subasta sigue con el tiempo que le quedaba

### 8.2 Flujo de venta en precio fijo

1. Vendedor publica producto en su tienda con precio fijo
2. Comprador puede comprarlo directo o hacer una oferta
3. Si hace oferta: vendedor acepta, rechaza o contraoferta en 24h
4. Si el vendedor acepta: se crea una orden automáticamente
5. Flujo de coordinación y entrega idéntico al de subasta

### 8.3 Flujo de registro

1. Usuario abre la app y toca "Entrar con tu celular"
2. Ingresa su número boliviano (8 dígitos, empieza en 6 o 7)
3. Recibe SMS con código OTP de 6 dígitos
4. Ingresa el código en los 6 inputs individuales
5. Si es primera vez: completa nombre y opcionalmente activa vendedor
6. Si activa vendedor: elige slug único para su tienda
7. Se crea el perfil y la tienda en una sola transacción atómica (`crear_perfil_usuario`)
8. Redirige al feed principal

---

## 9. Modelo de ingresos

| Fuente | Monto | Descripción |
|---|---|---|
| Comisión por venta | 7% del precio (mín Bs 5) | Se descuenta automáticamente al liberar fondos |
| Margen de delivery | Bs 5-15 por envío | Diferencia entre costo Yango y lo cobrado al usuario |
| Bump — destacar item | Bs 5-20 según valor | Producto al tope del feed por 24 horas |
| Seguro opcional | 1-2% del valor | Para artículos de alto valor |

### 9.1 Proyección año 1

| Métrica | Mes 1 | Mes 3 | Mes 6 | Mes 12 |
|---|---|---|---|---|
| Transacciones / mes | 200 | 800 | 2.000 | 5.000 |
| Ticket promedio (Bs) | 150 | 180 | 200 | 220 |
| Ingreso bruto / mes (Bs) | 2.100 | 9.600 | 28.000 | 82.500 |
| Ingreso aprox. USD / mes | ~$300 | ~$1.400 | ~$4.000 | ~$11.800 |

---

## 10. Roadmap

| Fase | Periodo | Qué se lanza | Objetivo |
|---|---|---|---|
| MVP | Mes 1-2 | Auth + Subastas + Coordinación + Pagos QR + Yango | Flujo completo de punta a punta |
| V1.1 | Mes 3-5 | Tiendas + Precio fijo + Oferta/contraoferta + Bump + Historial precio | Utilidad diaria para el vendedor |
| V1.2 | Mes 5-6 | App móvil React Native + Expo (iOS y Android) | Llegar a usuarios mobile-only |
| V2 | Mes 6+ | Remata Flash (TikTok Live) + Oferta privada a visitantes | Canal viral de adquisición |
| V3 | Con inversión | Verificación física de items | Confianza premium |

---

## 11. Métricas de éxito

### Métricas de adquisición
- Nuevos usuarios registrados por semana
- Tasa de conversión: visitante → registro
- Costo de adquisición por usuario (CAC)
- Fuente de adquisición (TikTok, orgánico, referido)

### Métricas de producto
- Transacciones completadas por mes
- Tasa de disputas sobre total de transacciones
- Tiempo promedio de coordinación de entrega
- NPS (Net Promoter Score) mensual

### Métricas de negocio
- Ingreso bruto mensual (GMV)
- Comisiones recaudadas por mes
- Ticket promedio por transacción
- LTV (lifetime value) por usuario

### Métricas de salud
- Tasa de cancelación post-coordinación
- Tiempo hasta primera transacción por vendedor
- Porcentaje de vendedores con catálogo activo
- Calificación promedio de vendedores y compradores

---

## 12. Riesgos y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Yango no acepta el partnership | Media | Alto | Identificar couriers alternativos en SCZ como plan B |
| Baja adopción de vendedores | Media | Alto | Onboarding manual de los primeros 50 vendedores |
| Fraude entre usuarios | Media | Alto | Sistema de escrow, foto obligatoria, penalizaciones de reputación |
| Competidor copia el modelo | Baja | Medio | Velocidad de ejecución y partnership exclusivo con Yango |
| Twilio con problemas en Bolivia | Baja | Alto | Tener Vonage o AWS SNS como proveedor de backup |
| Regulación de pagos en Bolivia | Baja | Alto | Flujo manual de pagos al inicio, sin procesar dinero directamente |
| Vendedores que venden fuera de Remata | Alta | Medio | Hacer el flujo dentro de Remata más conveniente que WhatsApp |

---

## 13. Reglas de negocio críticas

Estas reglas no se pueden violar en ningún caso:

1. **El precio de subasta es vinculante** — no se renegocia después de que termina
2. **El pago va DESPUÉS de coordinar la entrega** — nunca antes
3. **Yango se dispatch SOLO cuando ambas partes confirmaron** el horario
4. **El timer se extiende 2 minutos** si hay puja en el último minuto
5. **Producto sin actividad 7 días** se archiva automáticamente
6. **El QR de pago es ÚNICO por orden** — no el QR genérico del vendedor
7. **El vendedor NO puede pujar** en su propia subasta
8. **La foto de entrega es OBLIGATORIA** para liberar fondos al vendedor

---

## 14. Paleta de colores y diseño

| Token | Valor | Uso |
|---|---|---|
| `--color-primary` | `#FF5C1A` | Naranja Remata — botones principales, acentos |
| `--color-bg-dark` | `#0D0D0D` | Fondo oscuro — pantalla de bienvenida |
| `--color-bg-light` | `#FAF8F5` | Fondo claro — pantallas internas |
| `--color-grey-text` | `#6B6560` | Texto secundario |
| `--color-grey-light` | `#F0EDE8` | Fondos de cards |
| `--color-white` | `#FFFFFF` | Texto sobre fondo oscuro |

**Principios de diseño:**
- Mobile-first siempre — 375px mínimo
- Todos los textos de UI en español boliviano
- Estados loading con skeletons, no spinners genéricos
- Mensajes de error claros y humanos en español

---

*Remata PRD v1.0 — Confidencial — 2025*
