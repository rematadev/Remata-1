# REMATA — Backlog

> Tareas pendientes organizadas por fase y prioridad.
> Actualizar este archivo a medida que se completan tareas.

---

## Estado actual

**Fase:** MVP — UI Completa, pendiente lógica backend  
**Última actualización:** 2026-12-05

---

## ✅ Completado

### Infraestructura
- [x] Monorepo pnpm con Next.js 15 + Tailwind v4 (CSS-first)
- [x] Vitest configurado en apps/web
- [x] TypeScript estricto — 0 errores
- [x] Mock mode para probar sin Supabase (15 subastas, 5 vendedores)
- [x] next/image en todos los componentes (0 tags `<img>`)
- [x] next.config.ts con remotePatterns (picsum.photos, supabase.co)

### Schema Supabase
- [x] Schema completo corrido (categorias, productos, subastas, pujas, usuarios, tiendas)
- [x] Función `procesar_puja()` — pujas atómicas con extensión de timer
- [x] Función `complete_vendedor_onboarding()` — usuario + tienda en una transacción
- [x] RLS + Realtime habilitado en subastas y pujas
- [x] Seed de datos demo

### Auth
- [x] Sistema de auth construido (celular → OTP → perfil)
- [x] Middleware de protección de rutas (con `/subastas/` como ruta pública)
- [x] `createProfile` usa RPC atómico
- [x] Validaciones Zod (phone, verification, profile)
- [x] Sign out funcional

### Pantallas — TODAS construidas
- [x] Landing con hero, subastas showcase, categorías, cómo funciona, CTA
- [x] Feed de subastas con sidebar filtros, SearchBar, grid
- [x] Detalle de subasta con Realtime, countdown, puja form, historial
- [x] Tienda pública con tabs activas/finalizadas
- [x] Auth: celular, verificar OTP, completar perfil
- [x] Publicar producto (Zod + server action atómica)
- [x] Mis subastas (tabs por estado + contadores)
- [x] Mis órdenes (tabs pujando/ganadas)
- [x] Detalle de orden (timeline 6 pasos, producto, vendedor, pago)
- [x] Coordinación de entrega (vista dual vendedor/comprador, 5 pasos, reglas)
- [x] Perfil (avatar, editar nombre, links, sign out)
- [x] Panel de vendedor (stats, acciones rápidas, subastas recientes)
- [x] Editar tienda (slug + nombre con check disponibilidad + danger zone)

### Navegación y UI
- [x] Navbar desktop sticky + bottom nav mobile
- [x] Loading skeletons (7 rutas con loading.tsx)
- [x] Error boundary global (error.tsx + not-found.tsx)
- [x] SEO metadata dinámica en /subastas/[id] y /tiendas/[slug]

---

## 🔴 P0 — Crítico (MVP bloqueante)

### Módulo: Auth
- [ ] Integrar Twilio Verify para envío real de SMS
- [ ] Crear Twilio Verify Service y agregar SID al `.env.local`
- [ ] Probar flujo completo con número boliviano real

### Módulo: Publicar
- [ ] Upload de fotos real (múltiples, Supabase Storage)
- [ ] Modo: precio fijo o subasta (UI existe pero sin precio fijo aún)

### Módulo: Órdenes
- [x] Creación automática de orden al terminar subasta (`finalizar_subastas_vencidas()` + pg_cron cada minuto + respaldo al abrir la página)
- [x] Coordinación de horario de entrega con confirmación dual (`coordinacion_entrega`)
- [ ] Generación de QR único por orden
- [ ] Confirmación de pago
- [ ] Lógica de 12 horas para responder o penalización

### Módulo: Entrega
- [x] Adaptador `DeliveryProvider` (`apps/web/lib/entrega/delivery/`) con proveedor mock y guard de despacho (delivery + ambas confirmaciones + `pago_confirmado`)
- [ ] Integración real con Yango API (hoy es stub sin llamadas de red; depende de #002)
- [ ] Upload de foto de entrega obligatoria
- [ ] Liberación de fondos post-foto
- [ ] Dispatch a Yango post-confirmación (conectar `despacharEnvio` cuando exista la confirmación de pago, y guardar el envío en una tabla)

### Deuda técnica (datos de la cuenta, 2026-12-06)
- [ ] El email no se verifica: alguien podría registrar el email de otra persona antes que ella (decisión: "Solo se guarda")
- [ ] Faltan tests del envío de los formularios de datos (navegación y errores en pantalla)

### Deuda técnica (login con usuario y contraseña, 2026-12-06)
- [ ] Si falla la contraseña en `/auth/crear-acceso` después de fijar el usuario, nada lo vuelve a llevar ahí; hoy debe usar "¿Olvidaste tu contraseña?"
- [ ] Reenvío de código con límite de SMS alcanzado igual dice "te enviamos un código"; sin enfriamiento en el cliente
- [ ] `weak_password` siempre se muestra como "mínimo 8 caracteres"; el límite de 72 se cuenta en caracteres, no bytes
- [ ] Faltan tests de los formularios de auth al enviar (navegación y errores en pantalla)
- [ ] Antes de aplicar en el remoto: revisar políticas existentes de `usuarios`/`tiendas`, nombres de constraints y si hay filas con `incremento_minimo` < 10

### Deuda técnica (de la revisión de órdenes/entrega, 2026-12-05)
- [ ] Subastas que fallan al cerrar se reintentan cada minuto sin marca de fallo; sin LIMIT por lote
- [ ] Panel de coordinación dice "El siguiente paso es el pago" también después del pago o si la orden se cancela
- [ ] Error al leer `coordinacion_entrega` se muestra como "sin propuesta"
- [ ] `/mis-ordenes/[id]` no muestra la coordinación; `coordinacion_entrega` no está en Realtime
- [ ] Comisión: la DB guarda centavos; revisar el resto de pantallas que calculen comisión por su cuenta

---

## 🔴 Lives con venta directa (adelantado desde V3, DEC-010)

- [x] Feed, chat, compra con reserva de 15 minutos, estudio del vendedor, carga rápida y "Sin publicar"
- [x] Proveedor de video simulado y Amazon IVS
- [ ] Pago real: QR por reserva y aviso automático (en evaluación: Multipago)
- [ ] Cuenta de AWS, variables y prueba con video real (`docs/lives.md`)
- [ ] Migraciones de lives en el remoto, corte automático y limpieza de fotos
- [ ] Probar en teléfonos reales (Android y iPhone)
- [x] El vendedor escribe en el chat desde el estudio
- [ ] **Moderador del live** (pedido por el usuario): una o dos personas que el vendedor suma a su live para ayudarlo a marcar vendido y moderar el chat
  - Moderar el chat: ocultar mensajes. Hoy `ocultar_mensaje_live` solo acepta al vendedor
  - Marcar vendido: confirmar el pago de una reserva. Hoy `confirmar_pago_reserva` solo acepta al vendedor, crea la orden y no se deshace
  - Por definir: cómo se lo invita y se lo quita, si vale para un live o para todos, cómo sabe el moderador que el pago llegó a la cuenta del vendedor, si ve los datos de la reserva, y registrar quién confirmó cada venta
  - Propuesta: el moderador no puede comprar en ese live, ni cambiar precios, ni terminarlo

### Deuda técnica encontrada al construir los lives
- [ ] `obtener_reputacion` falla siempre (`uuid = text`) y no cuenta las ventas en lives
- [ ] `countdown-timer.tsx` da error de hidratación con menos de una hora restante
- [ ] Un cliente puede crear una subasta con fechas, moneda o `precio_reserva` arbitrarios, y un producto con cualquier estado
- [ ] Publicar una subasta nueva son dos inserts no atómicos y el rollback no borra nada
- [ ] Sin variables de Supabase, producción trata a cada visitante como el usuario de muestra

---

## 🟡 P1 — Importante (MVP deseable)

### Módulo: Tiendas
- [ ] Catálogo con precio fijo
- [ ] Marcar como vendido externamente
- [ ] Archivado automático a los 7 días

### Módulo: Oferta/Contraoferta
- [ ] Botón "Hacer oferta" en items de precio fijo
- [ ] Flujo completo: oferta → contraoferta → aceptar/rechazar
- [ ] Expiración automática a las 24 horas

### Módulo: Bump
- [ ] Botón "Destacar" en panel del vendedor
- [ ] Lógica de pago por QR para el bump
- [ ] Badge "Destacado" visible en el feed por 24h

### Módulo: Reputación
- [ ] Sistema de calificación 1-5 post-entrega
- [ ] Mostrar calificación en perfil y tienda
- [ ] Badge de vendedor verificado

### Módulo: Chat
- [ ] Chat acotado por orden
- [ ] Restricción: no renegociar precio
- [ ] Notificación de nuevo mensaje

### Módulo: Notificaciones
- [ ] Notificaciones push en tiempo real
- [ ] Centro de notificaciones en la app
- [ ] Marcar como leídas

---

## 🟢 P2 — Mejoras (post-MVP)

- [ ] Compartir subasta (link directo)
- [ ] Modo oscuro completo
- [ ] Onboarding tutorial para nuevos vendedores
- [ ] Reportar un usuario o producto
- [ ] Validación UI vendedor no puede pujar en su subasta (RPC ya lo valida)

---

## 🔵 V2 (con tracción)

- [ ] Remata Flash — integración con TikTok Live
- [ ] Oferta privada a visitantes frecuentes
- [ ] Precio sugerido basado en datos históricos
- [ ] App móvil React Native + Expo
- [ ] Tracking de Yango embebido en la app
- [ ] Expansión a La Paz y Cochabamba

---

## 🟣 V3 (con inversión)

- [ ] Verificación física de items de alto valor
- [ ] API pública para vendedores frecuentes
- [ ] Panel de administración interno

---

## 🐛 Issues conocidos

| ID | Descripción | Prioridad | Estado |
|---|---|---|---|
| #001 | Flujo COD (cash on delivery) con Yango no está definido en detalle | P0 | Pendiente |
| #002 | Confirmar si Yango Bolivia expone tracking por API empresarial | P1 | Pendiente |
| #003 | Definir qué pasa si el comprador no está disponible para el delivery | P0 | Pendiente |
| #004 | Mecanismo de escrow manual al inicio — definir el flujo exacto | P0 | Pendiente |
