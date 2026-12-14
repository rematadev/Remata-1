# Moderación básica de Remata
Base: `3c2876b` · Branch: `feat/moderacion-admin`
Delivery: local implementation and reviewable commits; no push, hosted migration, admin provisioning, or deployment authorized.

## Specs
- S1: “Necesito que hayan cuentas de admin que tanga la capacidad de editar posteos, banear cuentas, etc. Todo lo que haga un admin de este tipo de paginas”
- S2: “Moderación básica (recomendado)” — “Buscar usuarios y publicaciones, editar contenido, retirar o restaurar avisos, suspender y reactivar cuentas, y ver el historial de acciones.”
- S3: “Bloquear todo acceso mientras se esta en revision que no se borren ni el usuario ni sus publicaciones. y si tenia una subasta queda suspendida mientras esta en revision y nadie puede verla”
- S4: “Que el usuario decida si la subasta se inicia nuevamente o la elimina”
- S5: “Empezar una subasta nueva” — “La anterior queda archivada con su historial y las pujas anteriores no cuentan en la nueva. No se toca ninguna orden ya creada.”
- S6: “hacelo” (approval of the proposed suspended-buyer settlement rule quoted in L11).

## Tasks
- T1 · S1–S3 · Database authority, reversible moderation state, and audit foundation · parent/security · done, foundation work-unit commit
- T2 · S2–S3, S6 · Enforce suspension, auction visibility, and the settlement hold · parent/security and concurrency · commit pending · in_progress
- T3 · S4–S5 · Seller recovery actions: archive or create a new auction · route after evidence · commit pending · pending
- T4 · S1–S3 · Private admin interface for moderation and audit · route after evidence · commit pending · pending

## Log
- L1 (user): “Necesito que hayan cuentas de admin que tanga la capacidad de editar posteos, banear cuentas, etc. Todo lo que haga un admin de este tipo de paginas”
- L2 (user selection): “Moderación básica (recomendado)”
- L3 (user): “Bloquear todo acceso mientras se esta en revision que no se borren ni el usuario ni sus publicaciones. y si tenia una subasta queda suspendida mientras esta en revision y nadie puede verla”
- L4 (user): “Que el usuario decida si la subasta se inicia nuevamente o la elimina”
- L5 (user selection): “Empezar una subasta nueva”
- L6 (exploration): Existing authorization lives in Supabase RLS and RPCs as well as the web middleware. Suspensions must deny access for already-issued sessions; authorization and audit must be applied atomically. The auction closer and bidding path both lock auction rows and must not act on auctions paused for review. Do not hide or amend existing orders as a side effect of seller suspension. Keep manual listing moderation independent of the account status.
- L7 (verification prerequisite): Docker, Podman, `psql`, and `postgres` were not available in this session. Do not treat web checks as proof of database enforcement or use production as a test database.
- L8 (open business decision): The choice was cancelled; no policy was selected for closing a different seller’s auction when its standing highest bidder is suspended. Existing bids must not be removed implicitly.
- L9 (T1 verification plan): On a fresh, isolated Supabase stack, demonstrate through authenticated database/API calls that anonymous users and regular users cannot list private audit records or act as admins; an authorized admin can make the scoped change and records one append-only audit entry; failed changes leave both domain state and the audit unchanged. Prove session enforcement using a token already issued before suspension, not only by trying to sign in afterward.
- L10 (user): “podes probar en produccion, nadie esta usando la app. Si el usuario va ganando la subasta que me aconsejas hacer que hacen las empresas grandes que tienen el mismo servicio”
- L11 (assistant rule proposed; user approved in L12): “Al vencer la subasta, se conservan las pujas y el precio ganador, y se avisa al vendedor que el resultado está en revisión. No se abre una orden ni se solicita un pago.” “Si se levanta la suspensión, se confirma al ganador al precio original, sin renegociar.” “Si se confirma el baneo, se archiva la subasta con su historial y el vendedor puede publicar una nueva. No se adjudica automáticamente al segundo.” Production is reserved for a final controlled smoke check, after isolated database authorization and settlement verification.
- L12 (user): “hacelo”.
- L13 (T1 evidence): Isolated embedded PostgreSQL 17.12 booted on a UNIX socket with no TCP address; stock pgTAP 1.3.3 with a local `auth.uid()` claim adapter. Baseline failed with SQLSTATE 42883 and exit 1 (admin RPC absent). Candidate passed all 10 named assertions, exit 0, covering protected membership/audit/account tables and immediate loss of admin authority with unchanged claims. This did not exercise the hosted Supabase Auth/gateway or test any actual moderation operation.
- L14 (T1 review): Candidate shown in `remata-moderacion-permisos`, two added files. Independent task `mxnoxf32-c-3v8m` was denied reads by the temporary-path guard and executed zero SQL tests.
- L15 (user): “segui”. Applied the two approved candidate files byte-for-byte to the local branch. Independent task `mxnp2hqi-d-q4a0` found no blockers for T1 in repository paths, but did not execute SQL.
- L16 (T1 verification): Ran all file-based migrations plus pgTAP on PostgreSQL 17 with Auth fixture setup and without pg_cron installation. Candidate job-27: 429 assertions passed (10 T1). Baseline job-28: 419 passed; identical TAP for legacy suites and two identical environment errors (00 and 11, missing `cron.job`, both runs exit 1). The pg_cron checks were not verified; no remote state was touched.
