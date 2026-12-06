# Feature: todos venden y compran; tienda opcional
Branch `feat/login-usuario-password` (continues it). Removes the buyer/seller role: every user can buy and publish auctions; a store is optional and created from a "Mi tienda" tab.
Risk: item 1 (productos.tienda_id constraint/FK change) for T1; T2-T3 are UI/flow.

## Specs
- S1 User: "ahora necesito cambiar a que todos los usuarios puedan crear su tienda, todos tienen que tener la opción y en esa pestaña eligen si crean una tienda o no. Todos los usuarios pueden ser vendedor y comprador."
- S2 Tab: "Pestaña \"Mi tienda\" para todos — Saco el interruptor \"soy vendedor\" de completar perfil. En el menú todos ven \"Mi tienda\": si no tienen tienda, ven \"Crear mi tienda\" para elegir el nombre corto, o \"Ahora no\". Si ya tienen, ven su panel de vendedor."
- S3 Publish without store: "No es necesario que todos los usuarios tengan tiendan alguno usuarios puede iniciar subastas si necesidad de una tienda"

## Tasks
- [x] T1 S3 — DB: productos.tienda_id nullable, FK on delete set null, trigger: a product's store must belong to its vendedor; pgTAP — worker — commit: 70a59fd (native review approved review-3f6903b2587db269)
- [x] T2 S1,S3 — App: remove isSeller gates (navbar, publicar, mis-subastas, vender, perfil), completar-perfil without seller toggle/slug, publicar without store (attach own store if it exists), seller display without store (name, link only when slug) — worker — commit: 59319a3 (native review approved review-260938c3a64a5d45)
- [x] T3 S2 — "Mi tienda" tab for everyone → /tienda/editar: no store → "Crear mi tienda" (slug + availability) or "Ahora no"; with store → slug edit + links to public store and /vender — worker — commit: ee93c28, 08894dc (native review approved review-544e3819a7cbb1a1)

## Log
- L1 User: "ahora necesito cambiar a que todos los usuarios puedan crear su tienda, todos tienen que tener la opción y en esa pestaña eligen si crean una tienda o no. Todos los usuarios pueden ser vendedor y comprador."
- L2 Answers: tab "Pestaña \"Mi tienda\" para todos"; publish: "No es necesario que todos los usuarios tengan tiendan alguno usuarios puede iniciar subastas si necesidad de una tienda".
- L3 Design (agent): keep `usuarios.es_vendedor` in the DB but stop reading/writing it in the app (no drop: avoids touching views/RPC signatures/tests for no benefit). `complete_vendedor_onboarding` stays in the DB, unused by the app. Store creation = direct insert into `tiendas` under the existing own-row RLS. Deleting a store keeps its products (tienda_id → null). "Seller cannot bid on own auction" keeps working via `subastas.vendedor_id`. Exploration map: es_vendedor/isSeller uses in navbar, navbar-mobile, /vender, /publicar, /mis-subastas, /tienda/editar, /perfil, completar-perfil (form, schema, action), get-current-user, mocks; tiendaSlug assumed in subasta-card, subasta-detail-view, ordenes/[id], mis-ordenes/[id], mis-ordenes, subastas/[id] metadata, queries.ts/ordenes.ts mapping; publicar/actions.ts:88-107 requires a store.
- L4 T1 done: 374 pgTAP. Advisories: FK dropped by assumed name; invariant only checked on productos writes (tiendas.usuario_id cannot be changed to another user under RLS with check auth.uid() = usuario_id); vendedor_id branch of the trigger untested. No delete policy on tiendas (deleting a store from the app would need one).
- L5 T2 done: 395 vitest. Review: blocker R1-001 refuted (legacy isSeller field silently ignored). Advisories → T3: /tienda/editar no-store branch is a dead end (must create the store); tiendas lookup error handling in get-current-user and publicar untested; es_vendedor relies on DB default false.
- L6 T3 done: 422 vitest. Follow-up fixes from the review in 08894dc: live availability checks (crear tienda, editar tienda, nombre de usuario) no longer leave the submit disabled or 'Verificando' stuck when the check fails, ignore stale answers, and hide the previous submit's slug error once edited. Remaining advisories: tiendas read error shows the create form to a store owner; constraint-name based error mapping.
