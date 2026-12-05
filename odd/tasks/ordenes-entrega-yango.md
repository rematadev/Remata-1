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
- [x] T1 S4 — Supabase local tooling (CLI devDependency, `supabase/config.toml`, pgTAP test harness) — inline — commit: 9115f84
- [x] T0 S8 — Fix `procesar_puja`: SECURITY DEFINER with fixed search_path, reject `p_comprador_id <> auth.uid()`, revoke anon execute, SQL tests; seed migration made reset-safe — inline — commit: df0c142, c3db0df (also drops direct `pujas` insert policy; native review approved review-1a8f092adad58bf4)
- [x] T2 S1,S2,S3,S5 — Migration `ordenes` + idempotent `finalizar_subastas_vencidas()` + pg_cron schedule + RLS + types + SQL tests — inline — commit: 76b397e, f2445d9 (native review approved review-033a742cbc277cfd)
- [x] T2b S2 — Harden closing: per-auction error isolation (one bad row must not block the rest), FOR UPDATE SKIP LOCKED, guarded realtime publication; tests for on-conflict path, single-auction side effects, reserve equality — worker — commit: 8064afb (native review approved review-02d1737c4f4afaa8)
- [x] T3 S2,S5 — App: lazy finalize on subasta/orden load, order queries from `ordenes` with mock fallback, pages show real order state — inline — commit: 03bec25, a792147
- [ ] T4 S6 — Migration `coordinacion_entrega` + confirmation RPC + SQL tests + "Indicar disponibilidad" UI — inline — commit: 7889755 (verify: blocker, correcting)
- [ ] T5 S7 — `DeliveryProvider` interface, mock provider, Yango stub behind env config, dispatch only after dual confirmation, vitest tests — inline — commit: _
- [ ] T6 S1 — Docs: BACKLOG, CLAUDE.md env vars, Supabase local + pg_cron setup — inline — commit: _

## Log
- L1 User: "quiero saber todas las funcionalidades que tiene le proyecto hace mucho que lo deje y no me acuerdo en que quede, tiene alguna configuracion para incluir la api de yango?" → then "si" → chose "Las dos en orden".
- L2 Decisions (2026-12-05): closing = pg_cron + load fallback; no winner = product back to `borrador`; verification = local Supabase with Docker; URLs keep subasta id.
- L3 Evidence: Docker Desktop installed but daemon not running; Supabase CLI not installed. No finalization logic exists today; `procesar_puja` is not SECURITY DEFINER and trusts `p_comprador_id`; `types.ts` is hand-written; `calificaciones.orden_id` is text holding the subasta id.
- L4 User on the `procesar_puja` finding: "arreglalo".
- L5 Evidence: fresh `supabase start` failed on `20260410180000_seed_demo_subastas.sql` (usuarios FK to auth.users, demo ids missing); seed now inserts demo auth.users rows `on conflict do nothing`.
- L6 T0 verify: S8 met; found pre-existing direct `pujas` insert bypass (seller Bs 1 bid) → fixed in c3db0df. Native review approved; advisory: service_role/server callers without JWT now rejected (none exist today), min-increment rejection test checks only `ok`.
- L7 T2 verify: S1-S3,S5 met. Commission: SQL stores 7% rounded to cents (min Bs 5); `ordenes/[id]/page.tsx:241,255` rounds to whole Bs. Decision: stored `ordenes.comision` is the source of truth; T3 page reads it. pg_cron observed running locally (2 succeeded runs). Native review approved with advisories R4-001 (poison-pill batch), R4-002 (lock waits, use SKIP LOCKED), R3-005 (publication add not idempotent), R3-002/3/4 test gaps → T2b.
- L8 T2b: 70/70 pgTAP after local db reset. Review advisories (follow-up, not done): poison auctions retried every run with no failure marker; no batch LIMIT (subxact cache >64); SKIP LOCKED path untested with two sessions; targeted call returns 0 when row is locked.
- L9 T3: web tests 32/32, typecheck and lint clean. Found pre-existing bug: `supabase.rpc` copied unbound in actions.ts (procesar_puja) and getReputacion → TypeError in real mode; fixed with bind in a792147 (RED observed: "Cannot read properties of undefined (reading 'rest')").
- L10 T4 design (agent decision under S6, rules 2-3): one `coordinacion_entrega` row per order. The buyer makes the first proposal (modalidad delivery|pickup, dirección required for delivery, horario in the future); after that either party can counter-propose the horario. Every new proposal clears both confirmations and marks the proposer as confirmed. The other party confirms. Once both confirm, the row is locked and the order goes `pendiente_coordinacion`/`coordinando` → `pago_pendiente` (payment only after coordination). Order goes to `coordinando` on the first proposal. Only the two parties, only via SECURITY DEFINER RPCs.
- L11 T4 verify (7889755): S6 unmet. Blocker: seller `proponer_entrega` with explicit modalidad/direccion returns ok and silently keeps the buyer's values (it came from the parent's handoff wording "ignoring the args"). Correction decided: a seller call with non-null modalidad or non-blank direccion is rejected with "Solo el comprador puede elegir la modalidad y la dirección." and changes nothing; seller counter-proposal passes NULL, NULL. Also decided: the datetime-local input always means Bolivia time (America/La_Paz, UTC-4, no DST), independent of the browser zone; the panel labels it "hora de Bolivia".
