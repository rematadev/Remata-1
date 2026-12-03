# Apply Progress: `feed-realtime`

## Status consumed

- Native SDD status: `ready` (authoritative, artifact store `both`).
- Action context: `repo-local`, workspace `D:\Remata v2`, allowed edit root `D:\Remata v2`, no warnings.
- Workload: single PR, 190–230 forecast lines, low 400-line risk, no chaining decision required.
- Strict TDD: active; global Gentle AI strict-TDD guidance loaded.
- Tooling warning: the requested child `glob` tool was unavailable; file reads and shell `find` were used instead. No tool-dependent result is claimed from `glob`.

## Completed tasks

- RED: 1.1–1.5.
- GREEN implementation: 2.1–2.4.
- Automated verification: 3.1–3.4.
- Focused refactor review: 4.1–4.2. No refactor was needed; the single wildcard subscription, one scheduler, and colocated stub helper are already direct and clear.
- Scope and rollback: 5.1–5.2.

Matching checkboxes were updated in `openspec/changes/feed-realtime/tasks.md` and the Engram tasks observation. Task 3.5 remains unchecked because this executor has no browser-capable Realtime test environment.

## Files changed

Implementation scope:

- `apps/web/components/subastas/feed-realtime-refresher.test.tsx`
- `apps/web/components/subastas/feed-realtime-refresher.tsx`
- `apps/web/app/subastas/page.tsx`

SDD artifacts:

- `openspec/changes/feed-realtime/tasks.md`
- `openspec/changes/feed-realtime/apply-progress.md`

No migration, dependency, `procesar_puja`, lifecycle/finalization, order, notification, payment, delivery, Yango, product, store, private-feed, landing-page, or business-rule file was changed. The workspace has no `.git` metadata, so Git diff/staging commands cannot provide independent source-control evidence.

## TDD Cycle Evidence

| Task | Test file | Layer | Safety net | RED | GREEN | TRIANGULATE | REFACTOR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.1–1.4 / 2.1–2.3 | `apps/web/components/subastas/feed-realtime-refresher.test.tsx` | Integration (Testing Library + module mocks) | Existing suite: 2/2 passed | `pnpm run vitest`: new suite failed only because `FeedRealtimeRefresher` did not exist; existing 2 tests passed | Focused command completed with 8/8 tests passing | Six contract cases cover wildcard registration, three payload shapes, burst + isolated event, trailing reset, cleanup + post-unmount callback, and null client | Reviewed; no simplification improved clarity |
| 2.4 | same component contract tests | Structural integration | Existing `/subastas` server page inspected | Mount deferred until contract tests were RED | Full suite, lint, and typecheck passed with one leaf mount | Server page remains a Server Component and preserves its existing query/filter/Suspense structure | No refactor needed |

### Test summary

- Tests added: 6.
- Total tests passing: 8.
- Layers: Integration (6 new), Unit (2 existing), E2E (0; no runner/browser available).
- Approval tests: none; no existing behavior was refactored.
- Pure functions created: none; behavior is an effect lifecycle.

## Commands run

| Phase | Command | Result |
| --- | --- | --- |
| Safety net | `pnpm run vitest` | PASS — 1 file, 2 tests |
| RED | `pnpm run vitest` | EXPECTED FAIL — missing `./feed-realtime-refresher`; existing 2 tests passed |
| GREEN focused | `pnpm run vitest -- components/subastas/feed-realtime-refresher.test.tsx` | PASS — 2 files, 8 tests (root script forwarded the argument after `--` but Vitest still ran both files) |
| Final | `pnpm run vitest` | PASS — 2 files, 8 tests |
| Final | `pnpm test:web` | PASS — 2 files, 8 tests |
| Final | `cd apps/web && npm run lint` | PASS — no diagnostics |
| Final | `cd apps/web && npm run typecheck` | PASS — strict TypeScript, no diagnostics |
| Source control | `git status --short` | NOT AVAILABLE — workspace is not a Git repository |

## Design deviations

- Added an `active` lifecycle guard in addition to clearing the timer before channel removal. This makes callbacks captured before cleanup harmless if invoked after unmount and strengthens the specification's post-cleanup guarantee without widening scope.
- No architectural deviation: wildcard all-row `public.subastas` invalidation, ignored payloads, 1000 ms trailing debounce, and authoritative `router.refresh()` remain as designed.

## Remaining task

- [ ] 3.5 In a Realtime-enabled test environment, manually keep `/subastas` open and verify: an inserted matching active auction appears; an accepted bid via existing `procesar_puja` refreshes price, bid count, and end time; a row changed out of `activa` disappears and decrements the count; current URL filters survive each refresh; and `NEXT_PUBLIC_MOCK_MODE=true` leaves the feed usable without console errors. Record results without modifying auction lifecycle or bidding code.

## Rollback

Remove the `<FeedRealtimeRefresher />` mount from `apps/web/app/subastas/page.tsx` and remove the new behavior-only component/tests. The subscription performs no writes, so rollback requires no schema migration, data cleanup, or business-flow repair.

## PR boundary and risks

- Boundary: one focused source change across the three forecast files; no chained PR required.
- Residual risk: manual Realtime behavior and URL/scroll/browser behavior are not validated in this tool environment.
- Operational tradeoff retained: broad invalidation can increase RSC requests at scale; the 1000 ms trailing debounce limits bursts.
