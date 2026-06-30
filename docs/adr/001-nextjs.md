# ADR-001: Next.js App Router as the application framework

- **Status:** Accepted
- **Date:** 2026-06-29
- **Deciders:** Engineering

## Context

The PRD constrains the MVP to a **single, cloud-deployable application**
(PRD §11) built as a **modular monolith** (architecture §1). We need one
framework that serves the marketing site, authenticated dashboard, REST-style
API, and server-side rendering — without standing up a separate backend service.

Requirements pulling on this decision:

- Server-side rendering + Server Components to keep business logic off the client
  (CLAUDE.md React rules).
- Co-located API route handlers so routes stay thin and call services.
- First-class TypeScript (strict), Tailwind, and shadcn/ui support.
- Streaming for long nesting/PDF jobs (PRD §8 performance).
- A path to extract modules into independent services later (architecture §21).

## Decision

Use **Next.js (App Router)** with React Server Components as the single
full-stack framework. Routing lives in `app/`; business logic lives in
`modules/*/services`; route handlers only authenticate, authorize, validate,
and delegate.

## Options Considered

### Option A — Next.js App Router (chosen)

- Pros: One deploy unit; RSC keeps logic server-side; native route handlers and
  Server Actions; mature TS/Tailwind/shadcn ecosystem; streaming; trivial Vercel
  deploy; large hiring pool.
- Cons: App Router caching model has sharp edges; RSC mental model has a learning
  curve; framework lock-in.

### Option B — Vite SPA + separate Node/Express API

- Pros: Clear client/server split; flexible API layer.
- Cons: Two deploy units contradicts the single-app constraint; no SSR by
  default; more glue code; duplicated auth/validation wiring.

### Option C — Remix

- Pros: Strong web-standards/data-loading model; good SSR.
- Cons: Smaller ecosystem for our stack; less alignment with the team's Next.js
  experience; fewer turnkey shadcn/next-intl integrations.

## Consequences

- Default to Server Components; Client Components only where interactivity needs
  them. Enforced by architecture rules.
- API route handlers must remain thin — no business logic (CLAUDE.md API rules).
- Long-running work (DXF parse, polygon nesting, PDF) runs synchronously in the
  MVP and can move to background workers later (architecture §18) behind the same
  service interfaces.
- We accept App Router caching complexity; cache behavior must be reviewed per
  data-fetching path.

## References

- `docs/PRD.md` §11 Constraints
- `docs/architecture.md` §1–3, §22
</content>
