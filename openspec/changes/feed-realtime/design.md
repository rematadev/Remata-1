# Design: Real-time public auctions feed (`feed-realtime`)

## Summary

Add a small client-only component, mounted by the public `/subastas` route, that subscribes to Supabase Realtime `postgres_changes` on `public.subastas` (`INSERT`, `UPDATE`, `DELETE`) and treats every event purely as an invalidation signal: it schedules a debounced `router.refresh()`. The server-rendered route remains the single source of truth for filtering, joining, ordering, counting, and empty-state rendering. No card data is reconstructed or patched from Realtime payloads.

## Preserved architecture decision

**Client-only subscription to `public.subastas` INSERT/UPDATE/DELETE; events are invalidation-only; the server route stays authoritative; no client-side reconstruction of cards.**

Rationale (unchanged from proposal/exploration):

- Realtime payloads carry only `subastas` columns; feed cards need joined product, seller, store, and optional reputation data hydrated by `getSubastasActivas()`.
- `router.refresh()` re-executes the existing Server Component pipeline, reusing `aplicarFiltros`, urgency ordering, header count, and empty state without duplicating any rule in the browser.
- A `pujas` subscription is unnecessary: every accepted bid updates its parent `subastas` row atomically via `procesar_puja`, so `UPDATE` on `subastas` is the complete feed-relevant signal.

## Architecture

### Component placement

```
apps/web/
├── app/subastas/page.tsx                       (edit: mount the subscriber)
├── components/subastas/
│   └── feed-realtime-refresher.tsx             (new: Client Component)
└── components/subastas/__tests__/ or colocated
    └── feed-realtime-refresher.test.tsx        (new: vitest component tests)
```

Naming follows project conventions: Spanish domain nouns are kept in the route/domain (`subastas`), English for infrastructure concerns (`refresher`, `realtime`). Alternative acceptable name: `subastas-feed-realtime.tsx`; the implementer may pick either but must keep it under `components/subastas/`.

### Component shape

```tsx
'use client';

// components/subastas/feed-realtime-refresher.tsx
export function FeedRealtimeRefresher({ debounceMs = 1000 }: { debounceMs?: number }) {
  // renders null — behavior-only component
}
```

- **Props:** a single optional `debounceMs` (default `1000`). Exposing it as a prop keeps production usage zero-config while letting tests inject short windows alongside fake timers. No other props: the component is route-agnostic invalidation, not data-aware.
- **Render output:** `null`. It contributes no DOM and therefore cannot affect SEO-oriented server rendering of the feed.
- **Mounting:** `app/subastas/page.tsx` renders `<FeedRealtimeRefresher />` once inside `<main>` (position irrelevant since it renders null). The page stays a Server Component; only the new leaf is a Client Component, per project convention.

### Internal logic (single `useEffect`)

```tsx
useEffect(() => {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return;                     // safe no-op path

  let timer: ReturnType<typeof setTimeout> | null = null;

  const scheduleRefresh = () => {
    if (timer !== null) clearTimeout(timer); // trailing-edge debounce
    timer = setTimeout(() => {
      timer = null;
      router.refresh();
    }, debounceMs);
  };

  const channel = supabase
    .channel('subastas-feed')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'subastas' }, scheduleRefresh)
    .subscribe();

  return () => {
    if (timer !== null) clearTimeout(timer);
    supabase.removeChannel(channel);
  };
}, [router, debounceMs]);
```

Key decisions inside this block:

1. **`event: '*'` vs three explicit `.on` registrations.** Either satisfies the spec ("registration for INSERT, UPDATE, and DELETE"). Prefer a single wildcard registration: fewer lines, identical semantics, and one shared handler guarantees all event types flow through the same debounce path (a spec requirement). If typing of `'*'` proves awkward under the generated `Database` types, fall back to three explicit `.on(...)` calls sharing the same `scheduleRefresh` handler — behavior is identical and the test asserts all three event types are covered either way.
2. **No row filter.** Subscribe to all `subastas` rows. An `UPDATE` that moves a row out of `estado = 'activa'` must still invalidate the feed; a filtered subscription (`estado=eq.activa`) would miss the transition's new state on some events and adds no correctness benefit. The server query reapplies `estado = activa` on refresh.
3. **Payload ignored.** The handler takes no data from the payload. This makes "invalidation-only" structurally true, not just a convention.
4. **Channel name** `'subastas-feed'` — distinct from the detail page's `subasta-${id}` channels so both can coexist when a visitor has multiple tabs or navigates between routes.

### Debounce strategy

- **Style:** trailing-edge debounce. Each event resets the pending timer; the refresh fires `debounceMs` after the *last* event in a burst. A burst of N events → exactly one `router.refresh()`.
- **Window:** 1000 ms default. Justification: the feed does not carry the sub-500ms bid-detail latency target (the detail view already handles live prices); one second comfortably coalesces bid bursts during hot auctions while keeping perceived staleness well under "several seconds". The value is a named constant/prop, trivially tunable later.
- **Starvation consideration:** a pure trailing debounce can theoretically postpone refresh indefinitely under a continuous event stream. At MVP volumes this is acceptable and matches the proposal's assumptions; if measurement later shows sustained streams, upgrade to a max-wait (throttle+debounce hybrid) in a follow-up. Not built now — YAGNI, and it would complicate the fake-timer tests.
- **Implementation:** inline `setTimeout`/`clearTimeout` inside the effect closure (as sketched above). No lodash/use-debounce dependency; the logic is ~6 lines and fully testable with `vi.useFakeTimers()`.

### Cleanup behavior

On unmount (or effect re-run if `debounceMs`/`router` changed):

1. `clearTimeout(timer)` — cancels any pending refresh so no refresh fires against an unmounted route.
2. `supabase.removeChannel(channel)` — same pattern already used by `subasta-detail-view.tsx:55`, releasing the Realtime socket subscription.

Order matters conceptually (cancel local work, then release the channel), though either order is functionally safe because the handler only schedules a timer. Because the timer is cleared before the channel is removed and the handler can no longer run afterwards, no post-unmount `router.refresh()` is possible from this subscription.

### Safe no-op without browser configuration

Reuse `createBrowserSupabaseClient()` (`apps/web/lib/supabase/client.ts`), which already returns `null` when `hasSupabaseEnv()` is false — covering both missing `NEXT_PUBLIC_SUPABASE_URL`/anon key and explicit `NEXT_PUBLIC_MOCK_MODE=true`. The effect early-returns on `null`:

- no channel is created,
- no timer is ever scheduled,
- no error is thrown or logged to the visitor,
- the server-rendered/mock feed remains exactly as today.

No new environment handling is introduced; this mirrors the established detail-view pattern (`subasta-detail-view.tsx:27-28`).

## Data / control flow

```
procesar_puja / publish / state change
        │  (writes public.subastas — already in supabase_realtime publication)
        ▼
Supabase Realtime ──postgres_changes (INSERT|UPDATE|DELETE, public.subastas)──▶
        ▼
FeedRealtimeRefresher (client, /subastas)
        │  scheduleRefresh(): reset trailing debounce timer (1000 ms)
        ▼  (timer fires once per burst)
router.refresh()
        │  RSC request preserves current URL → searchParams intact
        ▼
app/subastas/page.tsx (server) → getSubastasActivas() → aplicarFiltros(filtros)
        ▼
FeedHeader count + SubastasGrid cards + empty state re-rendered authoritatively
```

Properties guaranteed by this flow:

- URL search/filter params are preserved because `router.refresh()` re-fetches the current route without navigation; `aplicarFiltros` reapplies them server-side.
- `router.refresh()` is a soft refresh: client state (scroll position, `SearchBar` input, sidebar interaction state) is preserved; only Server Component output is replaced.
- Auctions leaving `estado = 'activa'` (or deleted) disappear because the server query filters them out; inserted matching auctions appear; header count and ordering are recomputed server-side.

## Affected files

| File | Change | Est. lines |
| --- | --- | --- |
| `apps/web/components/subastas/feed-realtime-refresher.tsx` | New Client Component | ~45 |
| `apps/web/app/subastas/page.tsx` | Import + mount `<FeedRealtimeRefresher />` | ~2 |
| `apps/web/components/subastas/feed-realtime-refresher.test.tsx` (colocated, matching `profile.test.ts` colocation style) | New vitest tests | ~150 |

Total well under the 400-changed-line review budget; single PR, no chaining needed.

**No changes** to: `lib/subastas/queries.ts`, `lib/subastas/filtros.ts`, `SubastasGrid`, `SubastaCard`, `CountdownTimer`, `subasta-detail-view.tsx`, Supabase migrations (publication already includes `public.subastas` via `20260410170000_create_subastas_schema.sql`), RLS, or any Zustand store. No new dependencies.

## Contracts

### Component contract

- `FeedRealtimeRefresher({ debounceMs?: number }): null`
- Mount → at most one Realtime channel; zero channels when Supabase browser config is unavailable.
- Any subscribed event → exactly one `router.refresh()` per quiet-window burst.
- Unmount → channel removed, pending timer cancelled, no further refreshes.

### External contracts relied upon (unchanged)

- `createBrowserSupabaseClient(): SupabasePublicClient | null` — existing null-on-missing-env behavior.
- `supabase.channel(name).on('postgres_changes', filter, cb).subscribe()` / `supabase.removeChannel(channel)` — same API surface as the detail view.
- `useRouter().refresh()` from `next/navigation` (App Router).
- `public.subastas` membership in the `supabase_realtime` publication and existing public-read RLS.

## TypeScript notes

- Strict mode: no `any`, no `as unknown`. The event handler accepts the payload parameter typed by `@supabase/supabase-js` generics (or omits the parameter entirely, since the payload is unused — preferred: `() => scheduleRefresh()` with no parameter).
- Timer type: `ReturnType<typeof setTimeout>` (portable across DOM/node typings under vitest).
- If the `'*'` event literal fights the generated `Database` generics, use three typed `.on` registrations rather than casting.

## Test strategy

Vitest + Testing Library (already configured; `pnpm test:web`). All tests mock at module boundaries:

- `vi.mock('next/navigation')` → `useRouter` returns `{ refresh: vi.fn() }`.
- `vi.mock('@/lib/supabase/client')` → `createBrowserSupabaseClient` returns either `null` or a stub `{ channel: vi.fn().mockReturnValue(chainable), removeChannel: vi.fn() }` where the chainable exposes `.on()` (self-returning, capturing handlers) and `.subscribe()`.
- `vi.useFakeTimers()` for debounce assertions.

Test cases (mapping 1:1 to spec requirements):

1. **Registration:** mounting registers `postgres_changes` on `schema: 'public'`, `table: 'subastas'` covering INSERT, UPDATE, and DELETE (assert the wildcard filter object, or the three registrations), and calls `.subscribe()` once.
2. **Each event type invalidates:** invoking the captured handler with INSERT-, UPDATE-, and DELETE-shaped triggers each leads (after advancing timers) to `router.refresh()` via the same debounced path.
3. **Burst coalescing:** fire the handler 5× within the window, advance past `debounceMs` → `refresh` called exactly once; a later isolated event → called a second time.
4. **Trailing reset:** events at t=0 and t=debounceMs−1 → zero refreshes until debounceMs after the second event, then one.
5. **Cleanup:** unmount → `removeChannel` called with the created channel; an event scheduled before unmount plus timer advance after unmount → `refresh` never called.
6. **Safe no-op:** `createBrowserSupabaseClient` mocked to `null` → no `channel` call, no throw, component renders nothing.

Commands (strict TDD per `openspec/config.yaml`: write failing tests first):

- `pnpm test:web`
- `cd apps/web && npm run lint`
- `cd apps/web && npm run typecheck`

Manual verification (no E2E runner configured) against a Realtime-enabled environment:

- Insert an active auction in Supabase → appears on an open `/subastas` within ~1–2 s.
- Place a bid (`procesar_puja`) → card price/bid count/end time update after refresh.
- Set an auction's `estado` to non-`activa` → card disappears; header count decrements.
- With URL filters applied → filters survive the refresh.
- With `NEXT_PUBLIC_MOCK_MODE=true` → no console errors, feed unchanged.

## Rollout and rollback

- **Rollout:** single PR, no migration, no env change, no feature flag. Ship the component + mount + tests together. Behavior degrades gracefully in every environment without Realtime config.
- **Rollback:** remove the `<FeedRealtimeRefresher />` mount (one line) or revert the PR. The route returns to its current snapshot behavior. The subscription writes nothing, so no data cleanup exists.
- **Observation after ship:** watch Supabase Realtime connection counts and RSC request volume for `/subastas` under bidding bursts; if invalidation traffic grows problematic at scale, that evidence drives a future selective-invalidation or cache slice — explicitly out of scope now.

## Alternatives considered

| Alternative | Why rejected |
| --- | --- |
| Patch cards client-side from Realtime payloads | Payloads lack joined product/seller/store/reputation data; duplicates filter/order/count logic in the browser; violates the preserved decision. |
| Subscribe to `pujas` INSERT (like the detail view) | Redundant: `procesar_puja` atomically updates the parent `subastas` row; a `pujas` channel would double traffic and miss publish/state-change events. |
| Filter subscription to `estado=eq.activa` | Misses transitions out of `activa` (the row's new state fails the filter on some event shapes); server-side re-filtering already handles correctness. |
| TanStack Query + `invalidateQueries` client cache | The feed is server-rendered with no client query cache; introducing one is a new cache architecture, explicitly a non-goal. |
| Polling interval instead of Realtime | Constant background load regardless of activity, worse freshness, and ignores an already-configured Realtime publication used by the detail view. |
| Throttle (leading edge) instead of trailing debounce | Leading-edge refresh mid-burst renders soon-to-be-stale data and can trigger two refreshes per burst; trailing debounce yields one authoritative refresh. Max-wait hybrid deferred until measured need. |
| Shared `useDebouncedRouterRefresh` hook in `lib/` | Premature abstraction for a single consumer; extract later if a second feed adopts the pattern. |

## Tradeoffs accepted

- **Broad invalidation:** any `subastas` change refreshes every open feed, even if the change is invisible under the visitor's filters. Acceptable at MVP volume; refresh cost is one RSC request.
- **Eventual consistency during disconnects:** missed events while offline are recovered only by later events, navigation, or manual refresh. No connection-status UI in this slice (per proposal assumptions).
- **Expired-but-active rows** remain visible — a pre-existing lifecycle gap, untouched here.
- **~1 s perceived latency** on the feed (vs. instant detail-view updates) in exchange for burst safety.

## Out of scope (reaffirmed)

Auction lifecycle/finalization scheduling, `procesar_puja` changes, order generation, notifications, payments, delivery coordination/Yango, optimistic updates, client cache architecture, pagination/infinite scrolling, landing/store/private-feed realtime, subscriptions to `productos`/`pujas`/`categorias`/reputation tables, and all eight critical business rules — all unchanged.
