# Lives de venta con Amazon IVS
Base: `32e1d88` · Branch: `feat/lives-venta`
Delivery: local reviewable commits; no push, hosted migration, AWS provisioning or deployment authorized.

## Specs
- S1: “Quiero que los lives sean scroleables como son los shorts en youtube o los en vivo en tiktok.” Vertical, full-screen, one live per screen.
- S2: “vamos a usar Amazon IVS”. IVS Low-Latency channels (see L6), behind a provider adapter with a mock, so it runs without an AWS account.
- S3: “en realidad no quiero que se conecten ya que el vendedor va mostrando sus productos, lo que hay que hacer es que si el vendedor los vende, se registren como comprados en Buy now y se acabe esa subasta.” / “El live ya no va con la subasta”. No bidding inside the live.
- S4: “el vendedor no escoge a quien vender lo tiene que comprar el primero” — “ellos muestran el producto y el primero que dice se lo lleva y tiene 15 minutos para pagarlos o vuelve a estar en venta”. The first verified viewer to tap buy reserves the product; the server decides who was first. The clock stops only when the seller confirms the payment (“Que el vendedor confirme el pago”). In lives the buyer pays first and delivery is coordinated afterwards.
- S5: “Sí, si el precio supera la puja más alta” — the price is strictly greater than the highest bid when the product is reserved. During the reservation the auction is paused (“Nadie puja mientras tanto; si paga, se cancela y se avisa; si no paga, sigue con el tiempo que le quedaba”). “La subasta se cancela y se avisa a los postores” on confirmed payment.
- S6: “El vendedor, editable durante el live” — “quien compra paga el precio que vio al confirmar”. The reservation fixes the price the buyer saw; if the price changed before the tap reached the server, nothing is reserved and the new price is shown.
- S7: “Cualquier usuario verificado” can go live; restricted accounts (`en_revision`, `baneada`) cannot stream, chat, sell or buy, and restricting a seller ends their live.
- S8: “Catálogo y carga rápida” — “Elige productos ya cargados o crea uno en el momento con foto, título y precio base”.
- S9: “Diseña la interfaz del stream”, including how it integrates with “el catalogo del vendendor”.

## Tasks
- T1 · S1, S3-S6, S8-S9 · Design artboards in `design/lives-venta/` · parent · done in headless Edge; not checked on a real phone
- T2 · — · Check whether a seller can directly edit price, winner or closing of an auction; fix if confirmed · own commit · done (12c8ccb, review-4a380cfa77e289e2 approved); not applied to the hosted database
- T3 · S3-S8 · Database: lives, live products, chat, 15-minute reservations, paused auctions, orders without a winning bid, bidder notices, pgTAP · own commit · in progress
- T4 · S2, S7 · Video provider adapter (mock + IVS), server-only keys, stream end on restriction · own commit · pending
- T5 · S1, S3-S6 · Viewer feed `/lives` with chat, catalogue sheet, reservation and payment countdown · pending
- T6 · S4-S8 · Seller studio: prepare, broadcast, show product, edit price, confirm payment, quick add with photo · pending
- T7 · all · Docs: CLAUDE.md (scope V3 → now, exception to rule 1, env vars), PRD, BACKLOG, DECISIONS · pending

## Log
- L1 (user): “Quiero que comencemos a trabajar la parte para poder hacer lives para las ventas. anda armando toca la estructura completa, vamos a usar Amazon IVS, Diseña la interfaz del stream, ver como podemos integrarlo con el catalogo del vendendor y la puja en vivo. Quiero que los lives sean scroleables como son los shorts en youtube o los en vivo en tiktok. Entendiste?”
- L2 (user): “en realidad no quiero que se conecten ya que el vendedor va mostrando sus productos, lo que hay que hacer es que si el vendedor los vende, se registren como comprados en Buy now y se acabe esa subasta.” / “El live ya no va con la subasta”. Supersedes “la puja en vivo” in L1.
- L3 (user selection): “Cualquier usuario verificado”; “Catálogo y carga rápida (recomendado)”.
- L4 (user selection): “El vendedor lo asigna a un espectador”; “Sí, si el precio supera la puja más alta”; “El vendedor, editable durante el live (recomendado)”.
- L5 (exploration, code reading only): no buy-now flow, photo upload, chat or notifications exist. `ordenes` is one per auction. `unique(producto_id)` on `subastas`. New tables do not inherit moderation policies. The vendor update policy may allow direct edits of price, winner and closing (T2, unproven).
- L6 (decision, agent): IVS Low-Latency over Real-Time. Sub-second latency only mattered for live bids (dropped in L2). Channels have a documented web player and an AWS swipe-feed sample. AWS list prices for South America, 60 min, 100 viewers: SD on a Basic channel USD 0.20 + 4.20 = 4.40; stages USD 8.48. The rate for viewers in Bolivia is unconfirmed. IVS has no sa-east-1 control plane; us-east-1 is the assumed region.
- L7 (default, agent; user may change): an offer expires 2 minutes after it is sent; one pending offer per product.
- L8 (T1 design): `design/lives-venta/` holds `01-video-completo.html` and `02-producto-a-la-vista.html` (viewer alternatives), `03-estudio-vendedor.html` and `04-preparar-live.html` (seller). Checked in headless Edge at 390 and 320 px: swipe snap, catalogue, request, offer, reopen, accept, and price below the highest bid rejected. Not checked on a real phone, nor with real video. Tokens come from `globals.css`; the token section of `design/system.md` is outdated.
- L9 (proposal, agent; awaiting the user): a “Lo quiero” button posts the request to the chat and lists the viewer in the seller's studio, so the seller can assign the sale from that list.
- L10 (T2, confirmed): a seller could directly update price, bids, winner, state and closing of their auction, and insert forged ones. `20261222120000_proteger_columnas_subasta.sql` blocks it with triggers. Independent verification on a temporary stack: 24 files, 627 pgTAP tests pass; without the migration, test 24 fails 17 of 26. No bypass found for existing auctions. The hosted database stays exposed until the migration is applied there, which needs the user's authorization.
- L11 (open, not fixed): a client insert may still set any `inicia_en`/`finaliza_en` (even `infinity`), `precio_reserva` and `moneda` on a new auction. From code reading only: `precio_base` and title stay editable during an auction. `productos` has no DELETE policy, so the publish rollback leaves an orphan product.
- L12 (T3 note): client flows that change `subastas` or `productos.estado` must go through `SECURITY DEFINER` functions. Port 54322 is used by the user's `Seminario` project; run database tests on a temporary copy with other ports and leave `Seminario` alone.
- L13 (user): “el vendedor no escoge a quien vender lo tiene que comprar el primero, por ejemplo quiero que funcione parecido a como funciona tiktok, que ellos muestran el producto y el primero que dice se lo lleva y tiene 15 minutos para pagarlos o vuelve a estar en venta.” Supersedes the seller assignment in L4, the 2-minute offer in L7 and the proposal in L9.
- L14 (user selection): “Que el vendedor confirme el pago”; “Sí, pagar primero (recomendado)”, an exception to CLAUDE.md rule 2 for lives only; auction “Se pausa (recomendado)”; viewer screen “1. Video completo (recomendado)”.
- L15 (risk of L14): the buyer can pay in time and still lose the product if the seller does not confirm within 15 minutes. The app does not process payments, so any refund would be between the parties. Mitigations to design: buyer's “Ya pagué” notice to the seller, and visible remaining time for both.
- L16 (T1 update): `01-video-completo.html` and `03-estudio-vendedor.html` now follow S4-S6; `02` was removed (see `eff75b5`). Checked in headless Edge at 390 and 320 px: reserve, release, “Ya pagué”, seller confirmation, expiry returning the product to sale, product reserved by someone else, no horizontal overflow. The QR is a drawing.
- L17 (defaults, agent; user may change): one tap on “Comprar” reserves, a chat message does not; the buyer can release the product before reporting payment; reservations outlive the end of the live; a viewer whose reservation expired cannot reserve that same product again in that live, so nobody can keep an auction paused; the order is created when the seller confirms the payment.
- L18 (open question, user): which QR the buyer pays with. The app has no QR or payment provider, and CLAUDE.md rule 6 forbids the seller's generic QR.
