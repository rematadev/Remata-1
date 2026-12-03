# Manual Verification Attempt: `feed-realtime`

## Status

**PARTIAL / BLOCKED**

The browser-capable Realtime verification required by task 3.5 could not be completed in this harness environment. No manual evidence is invented, and task 3.5 remains unchecked.

## Environment findings

- `apps/web/.env.local` exists.
- `NEXT_PUBLIC_MOCK_MODE=true` is set, so `createBrowserSupabaseClient()` intentionally returns `null` and the feed subscription safely no-ops.
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are present; `NEXT_PUBLIC_SUPABASE_ANON_KEY` is not present.
- No Playwright configuration or browser E2E harness was found in the repository.

## Realtime smoke attempt

A Node-level Supabase Realtime smoke test was attempted by overriding `NEXT_PUBLIC_MOCK_MODE=false` for the script only and subscribing to:

- schema: `public`
- table: `subastas`
- event: `*`

Result:

```text
STATUS:CHANNEL_ERROR
STATUS:CLOSED
```

This does **not** validate browser feed behavior. It indicates the current local public configuration is not sufficient for this harness to establish the required Realtime subscription.

## Automated checks rerun

| Command | Result |
| --- | --- |
| `pnpm run vitest` | PASS — 2 files, 8 tests |
| `pnpm test:web` | PASS — 2 files, 8 tests |
| `cd apps/web && npm run lint` | PASS |
| `cd apps/web && npm run typecheck` | PASS |

## Still unverified from task 3.5

- Inserted matching active auction appears on an open `/subastas` page.
- Accepted bid via `procesar_puja` refreshes price, bid count, and end time.
- Row changed out of `activa` disappears and decrements count.
- Current URL filters survive each refresh.
- `NEXT_PUBLIC_MOCK_MODE=true` leaves the feed usable without console errors in an actual browser.

## Required to unblock

Provide or run against a browser-capable, Realtime-enabled environment where:

1. `NEXT_PUBLIC_MOCK_MODE` is not `true`.
2. The public Supabase key can subscribe to `public.subastas` Realtime changes.
3. Test data can be inserted/updated safely, or a staging database is available.
4. Browser console behavior can be observed.
