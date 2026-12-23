# Lives de venta con Amazon IVS
Base: `32e1d88` · Branch: `feat/lives-venta`
Delivery: local reviewable commits; no push, hosted migration, AWS provisioning or deployment authorized.

## Specs
- S1: “Quiero que los lives sean scroleables como son los shorts en youtube o los en vivo en tiktok.” Vertical, full-screen, one live per screen.
- S2: “vamos a usar Amazon IVS”. IVS Low-Latency channels (see L6), behind a provider adapter with a mock, so it runs without an AWS account.
- S3: “en realidad no quiero que se conecten ya que el vendedor va mostrando sus productos, lo que hay que hacer es que si el vendedor los vende, se registren como comprados en Buy now y se acabe esa subasta.” / “El live ya no va con la subasta”. No bidding inside the live.
- S4: “El vendedor lo asigna a un espectador” — “Se acuerda por chat y el vendedor marca a quién se lo vendió; esa persona tiene que aceptar”. The order exists only after acceptance.
- S5: “Sí, si el precio supera la puja más alta” — “La subasta se cancela y se avisa a los postores”. The price is strictly greater than the highest bid, checked again when the buyer accepts.
- S6: “El vendedor, editable durante el live” — “quien compra paga el precio que vio al confirmar”. A price edit never changes an offer already sent.
- S7: “Cualquier usuario verificado” can go live; restricted accounts (`en_revision`, `baneada`) cannot stream, chat, sell or buy, and restricting a seller ends their live.
- S8: “Catálogo y carga rápida” — “Elige productos ya cargados o crea uno en el momento con foto, título y precio base”.
- S9: “Diseña la interfaz del stream”, including how it integrates with “el catalogo del vendendor”.

## Tasks
- T1 · S1, S3-S6, S8-S9 · Design artboards in `design/lives-venta/` · parent · artboards ready, viewer direction awaiting the user
- T2 · — · Check whether a seller can directly edit price, winner or closing of an auction; fix if confirmed · own commit · fixed and verified locally, not applied to the hosted database
- T3 · S3-S8 · Database: lives, live products, chat, direct-sale offers, orders without a winning bid, bidder notices, pgTAP · own commit · pending
- T4 · S2, S7 · Video provider adapter (mock + IVS), server-only keys, stream end on restriction · own commit · pending
- T5 · S1, S3-S6 · Viewer feed `/lives` with chat, catalogue sheet and offer acceptance · pending
- T6 · S4-S8 · Seller studio: prepare, broadcast, show product, edit price, assign sale, quick add with photo · pending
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
