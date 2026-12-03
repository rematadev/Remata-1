# Auction Feed Specification

## Purpose

Keep the public `/subastas` active-auction feed aligned with authoritative server-rendered auction data while the route remains open.

## Requirements

### Requirement: Subscribe to auction-feed changes

The `/subastas` route MUST establish a client-side subscription to PostgreSQL changes on the `public.subastas` table for `INSERT`, `UPDATE`, and `DELETE` events while its feed subscription is mounted. The subscription SHALL observe all auction rows, including rows that are no longer active, so state transitions can invalidate the active feed.

#### Scenario: An active auction is published

- GIVEN a visitor has `/subastas` open
- WHEN an `INSERT` event for `public.subastas` is received
- THEN the route SHALL schedule an authoritative feed refresh
- AND an inserted auction that matches the current server-derived view MUST appear after that refresh

#### Scenario: An auction changes or is removed

- GIVEN a visitor has `/subastas` open
- WHEN an `UPDATE` or `DELETE` event for `public.subastas` is received
- THEN the route SHALL schedule an authoritative feed refresh
- AND an auction that no longer satisfies the active-feed query MUST not remain in the refreshed feed

### Requirement: Use Realtime only as invalidation

Realtime event payloads MUST be treated only as signals that the `/subastas` route may be stale. The system MUST obtain the refreshed feed from the existing server-rendered route data path and MUST NOT reconstruct or patch auction cards from Realtime payloads in the browser.

#### Scenario: A successful bid changes feed-visible auction data

- GIVEN an accepted bid changes a `subastas` row
- WHEN the resulting `UPDATE` event is received
- THEN the route MUST refresh from server-rendered data
- AND the refreshed card SHALL show the authoritative price, bid count, and end time

### Requirement: Coalesce refresh requests

The system MUST debounce or otherwise coalesce nearby Realtime invalidation events so that a burst of events results in no more than one route refresh within the selected coalescing window.

#### Scenario: Multiple auction events arrive together

- GIVEN the `/subastas` subscription is active
- WHEN multiple subscribed events arrive before pending refresh work executes
- THEN the system MUST perform one route refresh for that burst

### Requirement: Release realtime resources

The subscription lifecycle MUST release its Realtime channel and cancel any pending refresh timer or deferred refresh work when the subscribing UI unmounts. After cleanup, received or previously scheduled work MUST NOT refresh an unmounted route.

#### Scenario: The visitor leaves the feed

- GIVEN a refresh has been scheduled or a channel is active for `/subastas`
- WHEN the feed subscription unmounts
- THEN the system MUST remove the channel
- AND MUST cancel pending refresh work
- AND MUST NOT issue a later refresh from that subscription

### Requirement: Degrade safely without browser configuration

If required public browser Supabase configuration is unavailable, the `/subastas` feed subscription MUST be a safe no-op. The route MUST retain its existing server-rendered/static behavior and MUST NOT surface a client error solely because that configuration is absent.

#### Scenario: Local or mock environment lacks public Supabase settings

- GIVEN `/subastas` is opened without required public browser Supabase configuration
- WHEN the feed subscription would initialize
- THEN no Realtime channel SHALL be created
- AND the existing feed rendering MUST remain usable without a subscription error

### Requirement: Preserve server-derived feed semantics

After an invalidation refresh, the active-auction count, current URL search and filter parameters, ordering, card data, joined display data, and empty state MUST remain derived from the server-rendered `/subastas` route. An auction MUST appear only if it satisfies the current server-side active-feed query and URL-derived view.

#### Scenario: A refresh occurs with active URL filters

- GIVEN a visitor has `/subastas` open with URL-derived filters or ordering
- WHEN a Realtime invalidation refresh completes
- THEN the current URL parameters MUST remain effective
- AND the header count, ordering, cards, and empty state SHALL reflect the authoritative server result for that view

### Requirement: Preserve auction and transaction invariants

This change MUST NOT alter auction lifecycle or finalization behavior, `procesar_puja`, order creation, payments, delivery coordination, Yango dispatch, or any critical Remata business rule. In particular, the binding auction price, post-coordination payment timing, dual-confirmation requirement before Yango dispatch, two-minute final-minute bid extension, seven-day archival rule, unique order QR, seller bid prohibition, and delivery-photo requirement for fund release MUST remain unchanged.

#### Scenario: A feed event follows an auction update

- GIVEN a `public.subastas` event is received by `/subastas`
- WHEN the route refreshes its feed
- THEN the refresh MUST only update the displayed authoritative feed data
- AND MUST NOT create or modify auction lifecycle, bidding, order, payment, delivery, Yango, or business-rule behavior
