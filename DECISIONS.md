# REMATA — Registro de decisiones

> Este archivo documenta las decisiones importantes de producto y arquitectura.
> Cada decisión tiene contexto, opciones consideradas y la razón de la elección.
> Actualizar cuando se toma una decisión significativa.

---

## Decisiones de producto

### DEC-001 — Coordinación manual de entrega (no dispatch automático)
**Fecha:** 2025  
**Decisión:** Yango se dispatch SOLO después de que ambas partes confirmaron disponibilidad y horario.  
**Contexto:** El modelo de delivery de comidas no aplica aquí — el vendedor puede estar en el trabajo y el comprador en una reunión.  
**Opciones consideradas:**
- Dispatch automático al confirmarse la venta (descartado — genera deliveries fallidos)
- Coordinación manual con ventana de 12h (elegida)
**Razón:** Los deliveries fallidos son costosos y generan disputas. La coordinación previa protege a ambas partes y es culturalmente más cercana al comportamiento boliviano.

---

### DEC-002 — Remata Flash removido del MVP
**Fecha:** 2025  
**Decisión:** Flash (integración con TikTok Live) no está en el MVP.  
**Contexto:** El vendedor boliviano típico de TikTok es espontáneo — muestra lo que le piden en el momento, sin catálogo pre-cargado.  
**Razón:** Mal ejecutado destruye la confianza antes de tener usuarios. Necesita diseño cuidadoso con aprendizajes reales de producción. Se construye en V2 cuando las tiendas ya funcionan.

---

### DEC-003 — Registro por número de celular (no email)
**Fecha:** 2025  
**Decisión:** El único método de registro es número de celular boliviano + OTP SMS.  
**Razón:**
- El celular está vinculado a CI en Bolivia — más verificable que email
- Reduce cuentas falsas (cada número es diferente)
- El timer del OTP crea urgencia que reduce abandono en el registro
- Datos de contacto directos para coordinación de entrega

---

### DEC-004 — PostgreSQL (Supabase) sobre Firebase
**Fecha:** 2025  
**Decisión:** Supabase con PostgreSQL como base de datos principal.  
**Razón:**
- Las relaciones entre tablas (subastas → pujas → órdenes) son naturales en SQL
- Las transacciones atómicas son críticas para la lógica de pujas concurrentes
- Supabase Realtime usa WebSockets (sin costo por lectura vs Firestore)
- Más económico para el volumen inicial con usuarios mirando subastas en vivo

---

### DEC-005 — Tailwind puro sobre shadcn/ui como base
**Fecha:** 2025  
**Decisión:** Tailwind CSS v4 + componentes propios. shadcn/ui solo para componentes complejos (Dialog, DatePicker, Combobox).  
**Razón:** Remata tiene identidad visual muy marcada. Sobreescribir shadcn constantemente genera más trabajo que construir desde cero con Tailwind.

---

### DEC-006 — Web primero, mobile después
**Fecha:** 2025  
**Decisión:** Construir Next.js web completo antes de arrancar con React Native.  
**Razón:**
- Iteración más rápida en web (reload vs compilar)
- Prototipo mostrable sin que nadie descargue nada (para pitch con Yango)
- La lógica de Supabase probada en web se reutiliza directamente en mobile
- Lovable y Bolt son más efectivos generando web que React Native

---

## Decisiones de arquitectura

### DEC-007 — Funciones RPC para operaciones críticas
**Fecha:** 2025  
**Decisión:** Las operaciones críticas del negocio van en funciones PostgreSQL (RPC), no en Server Actions de Next.js.  
**Funciones creadas:**
- `procesar_puja()` — pujas atómicas con extensión de timer
- `crear_perfil_usuario()` — usuario + tienda en una transacción
**Razón:** Las transacciones atómicas a nivel de base de datos son más confiables que orquestar múltiples inserts desde el servidor de Next.js.

---

### DEC-008 — Zustand + React Query para estado del cliente
**Fecha:** 2025  
**Decisión:** Zustand para estado UI/auth entre pantallas. React Query para queries al servidor con caché.  
**Razón:**
- El flujo de auth (celular → OTP → perfil) necesita estado entre pantallas
- React Query elimina código manual de useEffect + useState para loading/error/refetch
- Supabase Realtime se usa directamente para subscripciones en tiempo real (pujas)

---

### DEC-009 — QR único por orden (no QR genérico del vendedor)
**Fecha:** 2025  
**Decisión:** Cada orden genera un código QR vinculado específicamente a esa transacción.  
**Razón:** El problema más común del pago manual: el vendedor recibe una transferencia y no sabe de quién era ni para qué producto. El QR único elimina esa ambigüedad completamente.

---

### DEC-010 — Lives con venta directa, adelantados desde V3
**Fecha:** 2026-12  
**Decisión:** Construir lives propios ahora, sin pujas: el primero que toca "Comprar" reserva y tiene 15 minutos para pagar. El reloj se detiene cuando el vendedor confirma el pago.  
**Excepción:** Solo en lives, el pago va antes de coordinar la entrega (regla 2 de `CLAUDE.md`).  
**Razón:** Es la forma de vender que los vendedores ya usan en TikTok, y pagar en el momento evita reservas que no se concretan.  
**Riesgo aceptado:** Si el vendedor no confirma a tiempo, quien pagó puede perder el producto, hasta tener un proveedor con aviso automático.

---

### DEC-011 — Amazon IVS Low-Latency para el video
**Fecha:** 2026-12  
**Decisión:** Un canal IVS `BASIC` por live, en `us-east-1`, detrás de un adaptador con proveedor simulado (como el de delivery).  
**Alternativa descartada:** IVS Real-Time. Menos demora, pero cerca del doble de costo estimado para 100 espectadores durante una hora (USD 8,48 contra 4,40 a precio de lista).

---

### DEC-012 — Moderadores de lives con permisos por live
**Fecha:** 2026-12  
**Decisión:** El vendedor suma ayudantes con tres permisos combinables: chat, productos y marcar vendido. Valen para un solo live y terminan con él. Qué sale en pantalla lo deciden el vendedor y quien tenga el permiso de productos (cambiado el 2026-12-25 a pedido del usuario; antes era solo el vendedor). Se los invita por nombre de usuario dentro de Remata o con un enlace.  
**Razón:** Quien vende en vivo suele tener ayuda para el chat y los cobros, y así no tiene que compartir su cuenta.  
**Alternativa descartada:** Moderadores permanentes de la cuenta. Un permiso olvidado seguiría dando acceso a los cobros de lives futuros.  
**Riesgo aceptado:** Un ayudante con "Marcar vendido" puede confirmar un pago que no llegó, y no se deshace. Por eso empieza apagado, muestra una advertencia y queda registrado quién lo hizo.
