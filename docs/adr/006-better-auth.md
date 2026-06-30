# ADR-006: Better Auth as the authentication provider

- **Status:** Accepted
- **Date:** 2026-06-30
- **Deciders:** Engineering

## Context

The app needs authentication (PRD §7; architecture §15). `architecture.md` named
Better Auth as preferred with Clerk as the alternative. Tracked as decision D2 in
`DECISIONS-PENDING.md`. The choice interacts with D1 (host) — Supabase Auth was an
implicit third option had Supabase been chosen for Postgres.

## Decision

Use **Better Auth**. Authentication data lives in the project's own PostgreSQL
database (Neon, ADR-005) via Prisma. Sessions use HTTP-only cookies (architecture
§15).

## Options Considered

### Option A — Better Auth (chosen)

- Pros: Integrates natively with Next.js, Prisma, and PostgreSQL; auth data stays
  in our own database; no vendor lock-in or per-user pricing; simplifies
  subscription limits, authorization, and future business rules; fits the
  self-hosted, modular architecture.
- Cons: We own more of the auth surface; email delivery must be provisioned
  separately.

### Option B — Clerk

- Pros: Hosted, fast to integrate, managed UI and flows.
- Cons: Per-user pricing; auth data lives off-platform; tighter vendor coupling;
  harder to weave into DB-level authorization and usage limits.

## Consequences

- Authentication is managed within the application.
- Email delivery (verification, password reset) requires an email provider (e.g.
  **Resend**) — a new small dependency to provision in Feature 01.
- Future OAuth providers (Google, GitHub, Microsoft) can be added without changing
  the authentication architecture.

## References

- `DECISIONS-PENDING.md` D2
- ADR-005 (Neon), `docs/architecture.md` §15
- `docs/features/main.md` FT-010
</content>
