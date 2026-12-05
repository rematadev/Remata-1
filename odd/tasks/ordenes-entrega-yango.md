# Feature: órdenes, coordinación de entrega y adaptador Yango
Branch `feat/ordenes-entrega-yango` from `269abca`. Orders are created when an auction closes, both parties confirm a delivery schedule, and only then a delivery provider (Yango, mock first) is dispatched.
Business rules in CLAUDE.md ("Reglas de negocio CRÍTICAS") stay binding, especially 2, 3 and 6.

## Specs
- S1 Order: "Las dos en orden — Primero órdenes y coordinación de entrega, después el adaptador de Yango con una versión falsa (mock)."
- S2 Closing: "pg_cron + respaldo al cargar — Una función SQL que se puede correr dos veces sin duplicar nada, ejecutada cada minuto por pg_cron (lo activás en el panel de Supabase). Además se llama al abrir la subasta o la orden, por si el cron se atrasa."
- S3 No winner: "Si la subasta termina sin pujas, o sin llegar al precio de reserva, no se crea orden." → "Vuelve a borrador — El vendedor lo ve en Mis subastas y puede volver a publicarlo."
- S4 Verification: "Supabase local con Docker — Agrego supabase/config.toml y tests de las funciones SQL contra una base local. Necesitás Docker Desktop instalado."
- S5 URLs: "Mantener id de subasta — Cada subasta tiene a lo sumo una orden: busco la orden por subasta_id. No se rompen los links ni las calificaciones."
- S6 Delivery coordination: table `coordinacion_entrega` with dual buyer/seller schedule confirmation (CLAUDE.md rule 3: "Yango se dispatch **SOLO** cuando ambas partes confirmaron horario").
- S8 Bid fix: "arreglalo" — `procesar_puja` runs with the caller's permissions and RLS only lets the seller update `subastas`, so a buyer's bid is stored but the auction's price, winner and timer are not updated; it also trusts `p_comprador_id` instead of the authenticated user.
- S7 Yango adapter: "Yango con un adaptador. Lo pensaría como una interfaz `DeliveryProvider` con una versión falsa (mock), porque todavía no sabés si Yango Bolivia ofrece API empresarial (tema #002). Si al final no la hay, cambiás de courier sin rehacer el flujo."

## Tasks
- [ ] T1 S4 — Supabase local tooling (CLI devDependency, `supabase/config.toml`, pgTAP test harness) — inline — commit: _
- [ ] T0 S8 — Fix `procesar_puja`: SECURITY DEFINER with fixed search_path, reject `p_comprador_id <> auth.uid()`, revoke anon execute, SQL tests; seed migration made reset-safe — inline — commit: _
- [ ] T2 S1,S2,S3,S5 — Migration `ordenes` + idempotent `finalizar_subastas_vencidas()` + pg_cron schedule + RLS + types + SQL tests — inline — commit: _
- [ ] T3 S2,S5 — App: lazy finalize on subasta/orden load, order queries from `ordenes` with mock fallback, pages show real order state — inline — commit: _
- [ ] T4 S6 — Migration `coordinacion_entrega` + confirmation RPC + SQL tests + "Indicar disponibilidad" UI — inline — commit: _
- [ ] T5 S7 — `DeliveryProvider` interface, mock provider, Yango stub behind env config, dispatch only after dual confirmation, vitest tests — inline — commit: _
- [ ] T6 S1 — Docs: BACKLOG, CLAUDE.md env vars, Supabase local + pg_cron setup — inline — commit: _

## Log
- L1 User: "quiero saber todas las funcionalidades que tiene le proyecto hace mucho que lo deje y no me acuerdo en que quede, tiene alguna configuracion para incluir la api de yango?" → then "si" → chose "Las dos en orden".
- L2 Decisions (2026-12-05): closing = pg_cron + load fallback; no winner = product back to `borrador`; verification = local Supabase with Docker; URLs keep subasta id.
- L3 Evidence: Docker Desktop installed but daemon not running; Supabase CLI not installed. No finalization logic exists today; `procesar_puja` is not SECURITY DEFINER and trusts `p_comprador_id`; `types.ts` is hand-written; `calificaciones.orden_id` is text holding the subasta id.
- L4 User on the `procesar_puja` finding: "arreglalo".
- L5 Evidence: fresh `supabase start` failed on `20260410180000_seed_demo_subastas.sql` (usuarios FK to auth.users, demo ids missing); seed now inserts demo auth.users rows `on conflict do nothing`.
