# Exploration: Feed realtime

## Problem

The public `/subastas` feed is rendered from a server-side snapshot. Its cards update only their local countdowns; price, bid count, ordering, active-auction count, and newly published auctions do not change until navigation or a manual refresh.

## Current state

- `apps/web/app/subastas/page.tsx` fetches `getSubastasActivas()` and categories once, applies URL-derived filters on the server, and renders `FeedHeader` plus `SubastasGrid`.
- `getSubastasActivas()` filters `subastas.estado = activa`, orders by `finaliza_en`, and hydrates each auction with product, seller, and store data through separate queries.
- `SubastaCard` displays server-provided price and bid count, while `CountdownTimer` is already a client component that ticks locally.
- `SubastaDetailView` already subscribes through the browser Supabase client to `subastas` UPDATE and `pujas` INSERT events.
- Migration `20260410170000_create_subastas_schema.sql` already adds `public.subastas` and `public.pujas` to `supabase_realtime`.
- A successful `procesar_puja` atomically writes both the bid and the updated auction price, bid count, winner, and possibly `finaliza_en`.

## Recommended scope

Add a narrow client-only feed subscription mounted by `/subastas` that:

1. Creates the browser Supabase client when environment configuration is available.
2. Subscribes to `public.subastas` INSERT, UPDATE, and DELETE events.
3. Debounces `router.refresh()` after a received event.
4. Cleans up the channel on unmount.

Refreshing the route is preferred to reconstructing feed records from Realtime payloads because payloads contain only `subastas` columns, while cards require joined product, seller, store, and optional reputation data. It also retains the existing server-side URL filters, urgency ordering, grid empty state, and header count as the source of truth.

No `pujas` feed subscription is necessary: each accepted bid updates its parent `subastas` row, which is the event that changes feed-visible price, bid count, and end time.

## Expected behavior

- A newly published active auction appears without page navigation.
- A successful bid updates the relevant card's price, bid count, and extended timer when applicable.
- Auctions whose status changes from `activa` to another state disappear from the feed.
- The active count, filtering, and finalization-date ordering remain correct after refresh.
- Without public Supabase environment variables, the page retains its existing static/mock behavior without errors.

## Explicitly out of scope

- Auction expiry/finalization scheduling, order generation, and notifications.
- Changing `procesar_puja`, bid validation, seller-bid prevention, or the two-minute timer-extension rule.
- Optimistic feed updates, client cache architecture, pagination/infinite scrolling, or changes to landing/store/private-auction feeds.
- Realtime changes to product, seller, category, or reputation records.

## Edge cases and constraints

- Subscribe to all auction events rather than filtering to active rows: a status update that makes an auction inactive must still trigger a refresh.
- Debounce bursts of updates to prevent repeated RSC requests during high bidding activity.
- The feed query currently filters only `estado = activa`; an expired row remains visible until a separate process changes its state. This is an existing lifecycle gap, not part of the realtime-feed change.
- Realtime is subject to the existing public read RLS policy. No migration is expected because the publication is already configured.
- Realtime reconnects may miss events while disconnected; route refresh on ordinary navigation remains the eventual-consistency fallback.

## Validation plan

- Add component tests that mock the browser Supabase client and router:
  - subscription uses the `subastas` table and handles INSERT/UPDATE/DELETE;
  - events coalesce into one debounced refresh;
  - channel cleanup runs on unmount;
  - unavailable Supabase configuration is a safe no-op.
- Run `pnpm test:web`, `cd apps/web && npm run lint`, and `cd apps/web && npm run typecheck`.
