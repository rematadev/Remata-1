# REMATA — Contexto permanente del proyecto

> Leer este archivo completo antes de hacer cualquier cosa.
> El PRD completo está en `PRD.md` en la raíz del proyecto.

---

## Qué es Remata

Primera plataforma de subastas online con entrega garantizada de Bolivia.
Foco inicial: Santa Cruz de la Sierra.

Resuelve la desconfianza en el comercio informal (Facebook Marketplace, TikTok)
agregando pagos en escrow, coordinación de entrega, logística con Yango y
sistema de reputación verificada.

---

## Stack tecnológico

| Capa | Tecnología |
|---|---|
| Web | Next.js 15 + App Router (TypeScript estricto) |
| Mobile (V2) | React Native + Expo SDK 52 (TypeScript) |
| Base de datos | Supabase (PostgreSQL + Realtime + Auth + Storage) |
| Styling | Tailwind CSS v4 — componentes propios |
| UI compleja | shadcn/ui solo para: Dialog, DatePicker, Combobox |
| Estado cliente | Zustand |
| Estado servidor | TanStack React Query |
| Auth | Supabase Auth (celular + contraseña, verificación y recuperación por SMS) + Twilio |
| Delivery | Yango API (integrar en V1.1) |
| Video en vivo | Amazon IVS Low-Latency, con proveedor simulado en desarrollo (ver `docs/lives.md`) |
| SMS | Twilio Verify |
| Deploy web | Vercel |
| Deploy mobile | Expo EAS |

---

## Estructura del proyecto

```
remata/
├── CLAUDE.md              ← este archivo
├── PRD.md                 ← requerimientos completos
├── AGENTS.md              ← instrucciones para agentes
├── apps/
│   ├── web/               ← Next.js 15 (construir primero)
│   │   ├── app/           ← App Router
│   │   ├── components/    ← componentes reutilizables
│   │   ├── lib/           ← supabase, utils, hooks
│   │   └── stores/        ← Zustand stores
│   └── mobile/            ← React Native + Expo (V2)
├── packages/
│   └── shared/            ← tipos TypeScript compartidos
└── supabase/
    └── migrations/        ← schema ya corrido en Supabase
```

---

## Variables de entorno (apps/web/.env.local)

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=     # SOLO servidor: login y recuperación resuelven usuario → celular (lib/supabase/admin.ts)
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=
TWILIO_VERIFY_SERVICE_SID=
NEXT_PUBLIC_MOCK_MODE=        # 'true' = datos mock, sin Supabase
DELIVERY_PROVIDER=            # 'mock' (default) | 'yango'
YANGO_API_URL=                # solo con DELIVERY_PROVIDER=yango
YANGO_API_KEY=                # solo con DELIVERY_PROVIDER=yango
LIVE_VIDEO_PROVIDER=          # 'mock' (default en desarrollo) | 'ivs' (default en producción, donde 'mock' se rechaza)
IVS_ACCESS_KEY_ID=            # SOLO servidor, con LIVE_VIDEO_PROVIDER=ivs
IVS_SECRET_ACCESS_KEY=        # SOLO servidor, con LIVE_VIDEO_PROVIDER=ivs
IVS_REGION=                   # default 'us-east-1'
LIVES_LIMPIEZA_SECRET=        # SOLO servidor, 32+ caracteres: corta el video de los lives terminados
PAGOS_LIMPIEZA_SECRET=        # SOLO servidor, 32+ caracteres: borra los carnets ya revisados y las fotos de órdenes sin usar
AVISOS_TELEFONO_SECRET=       # SOLO servidor, 32+ caracteres: manda por SMS los avisos de entrega (usa TWILIO_*; sin ellas no manda nada)
```

## Desarrollo local de la base (Supabase CLI + Docker)

```
pnpm db:start     # levanta Supabase local (requiere Docker Desktop corriendo)
pnpm db:reset     # recrea la base local aplicando todas las migraciones
pnpm test:db      # tests pgTAP en supabase/tests/database/
```

Nunca correr migraciones contra el remoto sin decidirlo explícitamente.
En Supabase hosted, `pg_cron` tiene que estar habilitado (Database → Extensions)
para que `finalizar_subastas_vencidas()` corra cada minuto.

---

## Reglas de negocio CRÍTICAS — nunca violarlas

1. El precio de subasta es **VINCULANTE** — no se renegocia después. En un live el vendedor puede cambiar el precio, pero el comprador paga el que vio al tocar "Comprar"
2. El pago va **DESPUÉS** de coordinar entrega, **NUNCA** antes. Única excepción: las ventas en lives se pagan primero, en 15 minutos (DEC-010)
3. Yango se dispatch **SOLO** cuando ambas partes confirmaron horario
4. Timer se extiende **2 minutos** si hay puja en el último minuto
5. Producto sin actividad **7 días** se archiva automáticamente
6. El QR de pago es **ÚNICO por orden** — no el QR genérico del vendedor
7. El vendedor **NO puede pujar** en su propia subasta (cualquier usuario puede vender: se compara con `subastas.vendedor_id`; no hay rol vendedor y la tienda es opcional)
8. La foto de entrega es **OBLIGATORIA** para liberar fondos
9. En un live **no hay pujas**: el primero que toca "Comprar" reserva y el vendedor no elige a quién vender
10. Un moderador de live solo hace lo que el vendedor le habilitó, en ese live y mientras dure. La venta es siempre del vendedor, y quien modera no compra ahí (DEC-012)

---

## Pantallas del proyecto

### Públicas (sin login)
| Ruta | Descripción | Estado |
|---|---|---|
| `/` | Landing con hero, subastas showcase, categorías, CTA | ✅ Construida |
| `/subastas` | Feed con sidebar filtros, SearchBar, grid + SEO | ✅ Construida |
| `/subastas/[id]` | Detalle con Realtime, countdown, puja form, historial + SEO | ✅ Construida |
| `/tiendas/[slug]` | Tienda pública con tabs activas/finalizadas + SEO | ✅ Construida |
| `/lives`, `/lives/[id]` | Feed vertical de lives: video, chat, catálogo y compra | ✅ Construida (falta video y pago reales) |
| `/lives/ayudar` | Invitaciones para ayudar en lives y acceso a los lives donde ya ayuda | ✅ Construida |
| `/lives/[id]/moderador` | Moderador del live: chat, lista de productos y confirmar pagos, según sus permisos | ✅ Construida |
| `/auth` | Usuario y contraseña, recordar equipo y mantener sesión | ✅ Construida |
| `/auth/login-sms` | Código por SMS después de la contraseña (ver `docs/login-sms.md`) | Implementada localmente, activación coordinada pendiente |
| `/auth/registro` | Alta: usuario, celular, contraseña → código SMS | ✅ Construida |
| `/auth/verificar` | Código SMS (registro o cuentas anteriores) | ✅ Construida |
| `/auth/recuperar` | Recuperar contraseña: usuario → código SMS → `/auth/nueva-contrasena` | ✅ Construida |
| `/auth/celular` | Alta de acceso para cuentas anteriores sin usuario; no es login por SMS | ✅ Construida |

### Privadas (requieren login)
| Ruta | Descripción | Estado |
|---|---|---|
| `/auth/completar-perfil` | Nombre, Apellido, email (obligatorios), Ciudad, Zona, mostrar celular (sin rol: todos compran y venden) | ✅ Construida |
| `/auth/completar-datos` | Cuentas existentes completan Nombre, Apellido y email (obligatorios) | ✅ Construida |
| `/auth/crear-acceso` | Confirmación de usuario y contraseña del alta nueva o anterior con SMS reciente; vuelve al ingreso normal | ✅ Construida |
| `/auth/nueva-contrasena` | Nueva contraseña (exige código SMS de los últimos 10 min) | ✅ Construida |
| `/publicar` | Formulario Zod + server action atómica producto + subasta | ✅ Construida |
| `/lives/estudio` | Estudio del vendedor: preparar, transmitir, carga rápida y confirmar pagos | ✅ Construida (falta video real) |
| `/ordenes/live/[id]` | Orden de una venta en un live | ✅ Construida |
| `/mis-subastas` | Tabs por estado + contadores + grid + "Sin publicar" + ventas en lives | ✅ Construida |
| `/mis-ordenes` | Tabs pujando/ganadas | ✅ Construida |
| `/mis-ordenes/[id]` | Timeline orden, producto, vendedor, resumen pago | ✅ Construida |
| `/ordenes/[id]` | Coordinación dual vendedor/comprador, 5 pasos, reglas | ✅ Construida |
| `/perfil` | Avatar, editar nombre, links, sign out | ✅ Construida |
| `/vender` | Dashboard stats, acciones rápidas, subastas recientes | ✅ Construida |
| `/tienda/editar` | Pestaña "Mi tienda": crear tienda opcional o editar su slug | ✅ Construida |

---

## Componentes compartidos existentes

```
components/
├── ui/
│   ├── navbar.tsx             ← Desktop sticky navbar con links contextuales
│   ├── navbar-mobile.tsx      ← Bottom nav mobile con tabs según rol
│   └── skeleton.tsx           ← Primitivos de loading (Skeleton, SkeletonCardGrid, etc.)
├── subastas/
│   ├── subasta-card.tsx       ← Card de subasta para grids (next/image + countdown)
│   ├── subastas-grid.tsx      ← Grid responsivo de SubastaCards
│   ├── subasta-detail-view.tsx ← Vista detalle con Realtime + pujas en vivo
│   ├── countdown-timer.tsx    ← Timer con zona caliente (Client Component)
│   ├── puja-form.tsx          ← Formulario de puja con Server Action
│   ├── pujas-historial.tsx    ← Lista de pujas con Realtime
│   ├── categorias-filter.tsx  ← Filtro por categorías horizontal
│   ├── search-bar.tsx         ← Barra de búsqueda del feed
│   ├── subastas-sidebar.tsx   ← Sidebar de filtros (categorías, condición, precio, tiempo)
│   └── feed-header.tsx        ← Header del feed con contador
└── landing/
    ├── hero.tsx               ← Hero section con gradiente
    ├── hero-search.tsx        ← Búsqueda en hero
    ├── subastas-showcase.tsx  ← Grid de subastas para landing
    ├── categorias-landing.tsx ← Grid de categorías
    ├── como-funciona.tsx      ← Sección "Cómo funciona"
    ├── por-que-remata.tsx     ← Diferenciadores
    └── cta-final.tsx          ← CTA final
```

---

## Supabase — tablas principales

```
usuarios          → perfiles (id = auth.users.id)
tiendas           → catálogo público (@slug)
productos         → artículos en cualquier modo
subastas          → subastas activas con timer
pujas             → historial de pujas
ofertas           → negociación en precio fijo
ordenes           → una por subasta con ganador (subasta_id único); la crea finalizar_subastas_vencidas(). O una por venta en un live (live_reserva_id único); la crea confirmar_pago_reserva()
lives             → transmisiones (preparando, en_vivo, finalizado)
live_canales      → canal de video; solo service_role
live_productos    → productos, precio y orden dentro de un live (quitar es una marca: quitado_en)
live_mensajes     → chat del live (usuario_id no se expone)
live_reservas     → reservas de 15 minutos
live_moderadores  → quién ayuda en cada live y con qué permisos
live_avisos       → compra, aviso de pago, cancelación y venta (cierra el cartel) para el vendedor y quienes moderan
live_invitaciones → enlaces e invitaciones para moderar
live_actividad    → quién hizo cada cambio (solo lo ve el vendedor)
avisos_postores   → aviso de subasta cancelada por una venta en un live
coordinacion_entrega → propuesta de entrega + confirmación dual (proponer_entrega / confirmar_entrega con revision)
mensajes          → chat acotado por orden
calificaciones    → reputación 1-5
notificaciones    → alertas en tiempo real
bumps             → destacados pagados
visitas_producto  → tracking (V2)
categorias        → 10 categorías bolivianas (ya insertadas)
```

## Supabase — función crítica para pujas

```typescript
// SIEMPRE usar esta función para procesar pujas (es la única forma de insertar pujas)
// Maneja concurrencia atómica, extensión de timer y validaciones
// p_comprador_id tiene que ser el usuario autenticado (auth.uid()), si no se rechaza
const { data } = await supabase.rpc('procesar_puja', {
  p_subasta_id: subastaId,
  p_comprador_id: compradorId,
  p_monto: monto
})
// data.ok === false → mostrar data.error al usuario
```

## Supabase — función crítica para crear perfil

```typescript
// SIEMPRE usar esta función — crea usuario + tienda atómicamente
const { data } = await supabase.rpc('crear_perfil_usuario', {
  p_user_id: userId,
  p_nombre: nombre,
  p_telefono: telefono,
  p_es_vendedor: esVendedor,
  p_slug: slug ?? null,
  p_nombre_tienda: nombre ?? null
})
// data.ok === false → mostrar data.error al usuario
```

---

## Estado global — Zustand stores

```
stores/
├── auth.store.ts      → sesión, usuario, teléfono temporal para OTP
├── ui.store.ts        → loading global, modales, toasts
└── subasta.store.ts   → subasta activa, pujas en tiempo real
```

---

## Convenciones de código

- **TypeScript estricto** — sin `any`, sin `as unknown`
- **Server Components por defecto** — Client solo cuando hay interactividad
- **Supabase server:** `createServerClient` con cookies
- **Supabase client:** `createBrowserClient`
- **Formularios:** react-hook-form + zod
- **Errores:** siempre manejar, nunca catch vacío
- **Nombres en español** para variables de dominio (subasta, puja, vendedor)
- **Nombres en inglés** para infraestructura (handler, middleware, config)
- **Comentarios** solo en lógica no obvia — no comentar cada línea

---

## Paleta de colores Remata

```css
--color-primary:    #FF5C1A  /* naranja — botones, acentos */
--color-bg-dark:    #0D0D0D  /* fondo oscuro — landing */
--color-bg-light:   #FAF8F5  /* fondo claro — pantallas internas */
--color-grey-text:  #6B6560  /* texto secundario */
--color-grey-light: #F0EDE8  /* fondos de cards */
--color-white:      #FFFFFF  /* texto sobre fondo oscuro */
```

---

## Features del MVP (construir ahora)

- [x] Auth con usuario + contraseña; recuperación por SMS
- [ ] Código SMS tras la contraseña (implementación local; no activar sin el despliegue coordinado)
  - Activación coordinada con `public.login_access_token_hook`: ver `docs/login-sms.md`. Recordar el equipo por 30 días no mantiene abierta la sesión.
  - El usuario es único, en minúsculas (3-20, letras/números/_) e inmutable una vez definido
  - Nunca exponer el celular: `telefono_de_usuario()` solo lo ejecuta service_role
  - Mismo mensaje para usuario inexistente y contraseña incorrecta: "Usuario o contraseña incorrectos."
  - Contraseña: 8+ caracteres, mayúscula, minúscula, número y símbolo ASCII (`lib/validations/auth/password.ts`); Supabase lo exige con `password_requirements = "lower_upper_letters_digits_symbols"` (en hosted: configurarlo en el dashboard)
  - Contraseñas filtradas: se rechazan con Have I Been Pwned (solo se envían 5 caracteres del SHA-1; si el servicio no responde, se permite y se registra)
  - Bloqueo: 5 intentos fallidos en 15 min bloquean ese usuario 15 min (`reservar_intento_login`, atómico); los intentos se purgan cada hora con pg_cron
  - Contraseñas viejas que no cumplen la regla: al entrar se exige cambiarla en `/auth/actualizar-contrasena`
- [x] Feed de subastas activas en tiempo real
- [ ] Publicar producto con fotos y condición obligatoria (faltan las fotos en subastas: hoy solo las llevan los productos de lives)
- [x] Subastas con timer en tiempo real (Supabase Realtime)
- [x] Tiendas de vendedor con URL pública (@slug), opcionales
- [x] Cierre automático de subastas + creación de orden (pg_cron + respaldo al abrir la página)
- [x] Entrega entre comprador y vendedor: días y lugares del vendedor, o coordinación por WhatsApp. Remata no pide ni cobra el envío
- [ ] Pago QR único por orden (simulado y apagado; falta elegir la empresa, ver `docs/pagos-retencion.md`)
- [ ] Oferta/contraoferta en precio fijo
- [ ] Bump para destacar productos
- [ ] Lives con venta directa (código listo; faltan pago real, cuenta de AWS y activación, ver `docs/lives.md`)
- [x] Sistema de reputación y calificaciones

## Features fuera del MVP — NO construir ahora

- Remata Flash (TikTok Live) → V2
- Dispatch automático de Yango → siempre hay coordinación previa
- Escrow automático con API bancaria → flujo manual al inicio
- Precio sugerido por IA → V2
- Oferta privada a visitantes → V2

---

## Documentación — usar context7 para

- Next.js 15 App Router
- Supabase JS v2
- TanStack React Query v5
- Zustand v5
- Tailwind CSS v4
- Expo SDK 52
- React Native 0.76
