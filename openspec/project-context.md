# Remata v2 project context

Refreshed: 2026-07-18

## Product

Remata is an online-auction platform with guaranteed delivery for Bolivia,
initially focused on Santa Cruz de la Sierra. `CLAUDE.md` and `PRD.md` are the
product and domain sources of truth.

## Stack and conventions

- pnpm workspace with a Next.js 15 App Router web app and shared TypeScript
  package.
- React 19, strict TypeScript, Supabase, Tailwind CSS v4, Zustand, TanStack
  React Query, React Hook Form, and Zod.
- Server Components by default; Client Components only for interactivity.
- Spanish domain names and English infrastructure names.
- Atomic bidding must use `procesar_puja`; atomic profile/store creation must
  use `crear_perfil_usuario`.

## Non-negotiable business rules

1. The auction price is binding and cannot be renegotiated after close.
2. Payment occurs only after delivery coordination, never before.
3. Yango starts only after both parties confirm the schedule.
4. A bid in the final minute extends the timer by two minutes.
5. Products without activity for seven days are archived automatically.
6. Every order has its own unique payment QR.
7. Sellers cannot bid on their own auctions.
8. A delivery photo is mandatory before funds are released.

## SDD and verification

- Strict TDD: enabled.
- Execution mode: auto.
- Artifact store: OpenSpec and Engram (`both`).
- Chained PR strategy: auto-forecast.
- Review budget: 400 changed lines.
- Primary configured test command: `pnpm run vitest`.
- Available root test command: `pnpm test:web`.
- Web test command: `cd apps\web && npm test`.
- Lint: `cd apps\web && npm run lint`.
- Typecheck: `cd apps\web && npm run typecheck`.
- E2E: no runner detected.

## Current capability caveat

The approved primary command `pnpm run vitest` is not defined in the root
`package.json`. The root exposes `pnpm test:web`, which delegates to the web
package's Vitest suite. The SDD config preserves the approved command and
records the available fallback explicitly.
