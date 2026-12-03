# Implementation Tasks: Real-time public auctions feed

## Review Workload Forecast

| Field | Value |
| ------- | ------- |
| Estimated changed lines | 190–230 additions/deletions across 3 files |
| 400-line budget risk | Low |
| Chained PRs recommended | No |
| Suggested split | Single PR: focused tests → refresher component → route mount |
| Delivery strategy | single-pr |
| Chain strategy | stacked-to-main |

Decision needed before apply: No
Chained PRs recommended: No
Chain strategy: stacked-to-main
400-line budget risk: Low

## 1. RED — Specify the subscription contract

- [x] 1.1 Add `apps/web/components/subastas/feed-realtime-refresher.test.tsx` with Vitest/Testing Library module mocks for `next/navigation` and `@/lib/supabase/client`, a chainable Realtime channel stub, captured event handlers, and fake-timer setup/teardown.
- [x] 1.2 In `apps/web/components/subastas/feed-realtime-refresher.test.tsx`, add failing tests proving the component registers and subscribes to `postgres_changes` for `INSERT`, `UPDATE`, and `DELETE` on every row of `public.subastas` (one `event: '*'` registration or three equivalent registrations), while ignoring event payload data.
- [x] 1.3 In `apps/web/components/subastas/feed-realtime-refresher.test.tsx`, add failing tests proving each event uses the same trailing-edge refresh path, a burst and a timer reset produce exactly one `router.refresh()` after the injected debounce window, and a later isolated event produces a second refresh.
- [x] 1.4 In `apps/web/components/subastas/feed-realtime-refresher.test.tsx`, add failing lifecycle tests proving unmount calls `removeChannel` with the subscribed channel, cancels pending refresh work, prevents post-unmount refresh, and a `null` browser client creates no channel and throws no error.
- [x] 1.5 Run `pnpm run vitest` and record the expected RED failure caused by the missing `FeedRealtimeRefresher` implementation; confirm failures are limited to the new contract tests before proceeding.

## 2. GREEN — Implement the narrow invalidation leaf

- [x] 2.1 Create `apps/web/components/subastas/feed-realtime-refresher.tsx` as a null-rendering Client Component with optional `debounceMs` defaulting to `1000`; obtain the router and call existing `createBrowserSupabaseClient()`, returning a safe no-op effect when it yields `null`.
- [x] 2.2 In `apps/web/components/subastas/feed-realtime-refresher.tsx`, subscribe once to all-row `public.subastas` PostgreSQL changes covering `INSERT`, `UPDATE`, and `DELETE`; route every event through one payload-agnostic trailing-edge `setTimeout`/`clearTimeout` scheduler that calls `router.refresh()` without adding dependencies, casts, client card patching, or a `pujas` subscription.
- [x] 2.3 In `apps/web/components/subastas/feed-realtime-refresher.tsx`, implement effect cleanup that first cancels pending timer work and then calls `supabase.removeChannel(channel)`, ensuring the effect dependencies correctly cover the router and debounce interval.
- [x] 2.4 Update `apps/web/app/subastas/page.tsx` to import and mount exactly one `<FeedRealtimeRefresher />` leaf inside the existing `/subastas` page without converting the page to a Client Component or changing its server query, URL filters, ordering, count, grid, empty state, or Suspense boundaries.

## 3. GREEN — Verify the integrated slice

- [x] 3.1 Run `pnpm run vitest` and confirm the new subscription, debounce, cleanup, and missing-configuration tests pass with the existing suite.
- [x] 3.2 Run `pnpm test:web` and confirm the complete web Vitest suite passes.
- [x] 3.3 Run `cd apps/web && npm run lint` and resolve only issues introduced in `feed-realtime-refresher.tsx`, its test, or the `/subastas` mount.
- [x] 3.4 Run `cd apps/web && npm run typecheck` and confirm strict TypeScript passes without `any`, `as unknown`, or untyped Realtime workarounds.
- [ ] 3.5 In a Realtime-enabled test environment, manually keep `/subastas` open and verify: an inserted matching active auction appears; an accepted bid via existing `procesar_puja` refreshes price, bid count, and end time; a row changed out of `activa` disappears and decrements the count; current URL filters survive each refresh; and `NEXT_PUBLIC_MOCK_MODE=true` leaves the feed usable without console errors. Record results without modifying auction lifecycle or bidding code.

## 4. REFACTOR — Simplify without widening scope

- [x] 4.1 Review only `apps/web/components/subastas/feed-realtime-refresher.tsx`, `apps/web/components/subastas/feed-realtime-refresher.test.tsx`, and `apps/web/app/subastas/page.tsx` for duplicated test setup or unnecessarily complex subscription/debounce logic; refactor only when it improves clarity while preserving all GREEN assertions and the single-leaf architecture.
- [x] 4.2 After any refactor, rerun `pnpm run vitest`, `pnpm test:web`, `cd apps/web && npm run lint`, and `cd apps/web && npm run typecheck`; if no refactor is needed, mark this task complete with that rationale and retain the GREEN verification evidence from Section 3.

## Scope and rollback boundaries

- [x] 5.1 Before review, confirm the diff is limited to the three forecast files and contains no migration, dependency, `procesar_puja`, lifecycle/finalization, order, notification, payment, delivery, Yango, product, store, private-feed, landing-page, or business-rule changes.
- [x] 5.2 Document rollback as removing the `<FeedRealtimeRefresher />` mount and the new behavior-only component/tests; verify rollback requires no schema or data cleanup because the subscription performs no writes.
