# Proposal: Real-time public auctions feed

## Intent

Make the public `/subastas` feed reflect changes to active auctions without requiring visitors to navigate away or manually reload. The first slice will keep the server-rendered feed as the authoritative view and use Supabase Realtime only as an invalidation signal that triggers a debounced Next.js route refresh.

## Problem statement

The current `/subastas` page is rendered from a server-side snapshot. Auction cards update their countdowns locally, but feed-visible data such as current price, bid count, extended end time, active-auction count, urgency ordering, newly published auctions, and auctions that become inactive remains stale until navigation or manual refresh.

This inconsistency weakens confidence in the auction experience: a visitor can see a ticking timer beside an outdated price or miss an active auction altogether. For a marketplace whose value depends on trustworthy, time-sensitive bidding, the active feed should remain aligned with authoritative server data while it is open.

## Goals

- Keep the public `/subastas` active-auctions feed current when `public.subastas` rows are inserted, updated, or deleted.
- Reflect accepted bids in card price, bid count, and end time after the authoritative auction row changes.
- Add newly published active auctions and remove auctions that are no longer active without manual reload.
- Preserve server-side URL filtering, active count, urgency ordering, joined card data, empty states, and SEO-oriented rendering as the source of truth.
- Coalesce bursts of Realtime events so high bidding activity does not cause one route refresh per event.
- Preserve the existing feed when browser Supabase configuration is unavailable.

## Non-goals

This change will not include or redesign:

- Auction expiry or finalization scheduling.
- Order generation or notifications.
- `procesar_puja`, bid validation, seller-bid prevention, bid concurrency, or the two-minute final-minute timer extension rule.
- Optimistic feed updates or client-side reconstruction of feed cards.
- A new client cache architecture.
- Pagination or infinite scrolling.
- Realtime behavior for the landing page, public store pages, private auction feeds, or any route other than `/subastas`.
- Realtime subscriptions to product, seller, category, reputation, or `pujas` records.
- Any payment, delivery-coordination, Yango, unique-order-QR, archival, binding-price, or delivery-photo business rule.

## Proposed first-slice scope

1. Add a narrow client-only subscription component mounted by the public `/subastas` route.
2. Create the browser Supabase client only when the required public environment configuration is available.
3. Subscribe to PostgreSQL changes on `public.subastas` for `INSERT`, `UPDATE`, and `DELETE` events.
4. Subscribe to all auction rows rather than filtering only active rows, because an update that moves an auction out of `activa` must still invalidate the feed.
5. Treat each event only as an invalidation signal and trigger a debounced `router.refresh()`.
6. Remove the Realtime channel and clear pending debounce work when the component unmounts.
7. Keep the existing server query and rendering pipeline responsible for filtering, joining product/seller/store data, ordering, count, empty state, and final card output.
8. Safely no-op when Supabase browser configuration is unavailable, retaining the existing static/mock behavior without surfacing an error to the visitor.
9. Add focused component tests for event registration, refresh debouncing, cleanup, and the unavailable-configuration path.

### Preserved architecture decision

The implementation will use a **client-only Supabase Realtime subscription on `public.subastas` `INSERT`/`UPDATE`/`DELETE`, followed by debounced `router.refresh()`**. It will not reconstruct or patch card data from Realtime payloads.

This boundary is intentional: `subastas` payloads do not contain the joined product, seller, store, and optional reputation data required by cards. Refreshing the route reuses the established server-side query and prevents duplicated filtering, hydration, and ordering rules in the browser. A separate `pujas` feed subscription is unnecessary because every accepted bid updates its parent `subastas` row through the existing atomic flow.

## Affected areas

- Public web route: `/subastas`.
- A small client-side feed subscription component colocated with or reusable by the auction feed.
- Browser Supabase client integration already used elsewhere in the web app.
- Component/unit tests around the subscription lifecycle and route refresh behavior.
- Supabase Realtime usage for the already-published `public.subastas` table.

No database migration is expected because exploration found that `public.subastas` is already included in the Realtime publication and public reads are governed by existing RLS.

## Business impact

- Improves trust that Remata is showing the current competitive state of auctions.
- Reduces the chance that buyers act on stale prices, bid counts, or end times.
- Improves discovery of newly published auctions while visitors browse the feed.
- Supports the MVP promise of real-time auctions without expanding into auction lifecycle automation.
- Keeps delivery, payment, seller restrictions, timer-extension, and binding-price policies unchanged.

## User impact

### Buyers and public visitors

Visitors keeping `/subastas` open should see auction changes after a short debounce and server refresh, without taking manual action. Existing search and URL-based filters remain applied, so an inserted or updated auction appears only when it matches the current view.

### Sellers

Newly published active auctions can become visible to feed visitors without waiting for their next navigation. Seller workflows and auction management behavior do not change.

### Operational/support impact

The feed becomes easier to explain as current, but it remains eventually consistent during Realtime disconnects. Support guidance should not claim that this slice finalizes expired auctions; it only reacts when authoritative auction rows change.

## Business rules and invariants

All critical Remata rules remain authoritative and unchanged:

1. The final auction price remains binding and cannot be renegotiated.
2. Payment remains after delivery coordination, never before.
3. Yango remains blocked until both parties confirm the schedule.
4. A bid in the final minute continues to extend the timer by two minutes through the existing atomic bidding flow.
5. The seven-day no-activity archival rule is not modified.
6. Payment QR codes remain unique per order.
7. Sellers remain prohibited from bidding on their own auctions.
8. A delivery photo remains mandatory before funds are released.

The feed subscription observes auction-row changes; it does not enforce, replace, or weaken these rules.

## Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Event bursts produce excessive React Server Component requests | Increased backend/browser load during active bidding | Debounce refreshes so nearby events coalesce into one request; test debounce behavior. |
| Filtering only active rows misses transitions out of the feed | Inactive auctions remain visible | Subscribe to all `subastas` row events and let the server query reapply `estado = activa`. |
| Realtime payloads lack joined card data | Incomplete or inconsistent cards if patched locally | Use events only for invalidation and refresh authoritative server-rendered data. |
| Realtime disconnects or reconnect gaps miss events | The open page may remain stale temporarily | Keep ordinary route refresh/navigation as the eventual-consistency fallback; do not represent this slice as guaranteed delivery of every event. |
| Missing public Supabase environment variables break local/mock use | Feed regression in environments without configuration | Make subscription setup a safe no-op and retain existing rendering. |
| Expired rows remain marked active | Expired auctions can remain in the feed | Record as an existing lifecycle gap; expiry/finalization scheduling is explicitly outside this change. |
| Broad Realtime traffic grows with platform volume | Additional invalidation and refresh load | Keep the first slice narrow, measure behavior, and defer cache/pagination architecture until evidence warrants it. |

## Rollout and rollback

### Rollout

Ship the client subscription behind the existing `/subastas` rendering path without a schema change. Validate event registration and cleanup in automated tests, then manually verify an inserted auction, an accepted bid/update, and a transition out of `activa` against an environment with Realtime configured.

### Rollback

Remove the client subscription mount/component. The page will return to its current server-snapshot behavior with no data migration or rollback required. No auction, bid, order, payment, or delivery records are changed by the subscription itself.

## Success criteria

- A newly inserted active auction appears in `/subastas` without manual reload when it matches the current filters.
- An update to an auction row refreshes card price, bid count, and `finaliza_en` from authoritative server data.
- An auction updated from `activa` to another state, or deleted, disappears from the feed after refresh.
- Header count, URL filters, server ordering, card joins, and empty state remain correct after refresh.
- Multiple events within the debounce window result in one route refresh.
- Unmount removes the Realtime channel and pending debounce work.
- Missing public Supabase configuration causes no client error and leaves existing static behavior intact.
- No changes are made to auction finalization, order creation, notifications, `procesar_puja`, or any critical business rule.

## Acceptance direction

Implementation should be accepted through focused component tests that mock the browser Supabase client and Next.js router and demonstrate:

- registration for `INSERT`, `UPDATE`, and `DELETE` on schema `public`, table `subastas`;
- each event type invalidates the route through the same debounced refresh path;
- event bursts coalesce into one `router.refresh()`;
- the channel and timers are cleaned up on unmount;
- missing Supabase browser configuration is a safe no-op.

The implementation phase should run the available repository checks: `pnpm test:web`, `cd apps/web && npm run lint`, and `cd apps/web && npm run typecheck`. End-to-end automation is not currently configured, so the insert/update/inactivation behavior also needs targeted manual verification in a Realtime-enabled environment.

## Open questions and assumptions

### Current assumptions

- A short debounce is acceptable because feed freshness is important but does not require the sub-500ms bid-detail latency target; the exact interval can be selected during design and covered with fake-timer tests.
- `public.subastas` remains in the Supabase Realtime publication, and current RLS permits the public feed events needed by anonymous visitors.
- Every accepted bid that changes feed-visible auction state continues to update the parent `subastas` row through `procesar_puja`.
- Route refresh preserves the visitor's current URL and therefore reapplies existing search and filter parameters.
- Realtime degradation may fall back to eventual consistency through later navigation or refresh; this slice does not introduce polling or a visible connection-status UI.

## Proposal question round

These questions are intended to improve the proposal/PRD by uncovering product expectations, impact, edge cases, and tradeoffs. They may be answered, skipped, reframed, or followed by a second question round before implementation:

1. What maximum perceived delay is acceptable for feed cards after a bid or publication event: approximately one second, several seconds, or simply “without manual refresh”?
2. During a Realtime outage, should the first slice silently retain the last server snapshot as assumed, or does the product require a visible “feed may be outdated” state?
3. Should rapid refreshes preserve the user's current scroll position with no visual loading treatment, or is a subtle refresh indicator desirable in a later slice?
4. Is anonymous public Realtime traffic expected at MVP launch volumes sufficient to accept broad `subastas` invalidation, with more selective invalidation deferred until measured load justifies it?

Unless corrected, the first slice will use the assumptions above: silent fallback, no new connection/loading UI, preserved URL/filter state, debounced broad-table invalidation, and no lifecycle automation.
