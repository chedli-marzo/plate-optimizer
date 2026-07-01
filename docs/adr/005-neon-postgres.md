# ADR-005: Neon as the managed PostgreSQL host

- **Status:** Accepted
- **Date:** 2026-06-30
- **Deciders:** Engineering

## Context

The project requires a managed PostgreSQL host (ADR-002 chose Postgres + Prisma).
The MVP deploys on Vercel and must support preview deployments, fast feature
iteration, and a path to future AI services reading the same database. Tracked as
decision D1 in `DECISIONS-PENDING.md`. The main alternative — Supabase — could also
have satisfied auth (D2) and storage (D3) as a bundle.

## Decision

Use **Neon** as the managed PostgreSQL host. Authentication and storage are kept as
separate concerns (Better Auth — ADR-006; Cloudflare R2 — ADR-007) rather than
adopting an all-in-one platform.

## Options Considered

### Option A — Neon (chosen)

- Pros: Native PostgreSQL with excellent Prisma support; database branching
  simplifies feature dev, testing, and preview deployments; optimized for
  serverless on Vercel; minimal vendor lock-in.
- Cons: Database only — auth and storage must be provisioned separately.

### Option B — Supabase (Postgres + auth + storage bundle)

- Pros: One vendor, one bill; integrated auth and storage could close D2/D3 at once.
- Cons: Heavier lock-in; couples the core data layer to a BaaS platform; less
  best-of-breed flexibility; conflicts with the modular, swappable architecture.

## Connection URLs — pooled vs direct (FT-010+)

Neon exposes two endpoints for the same database; the project uses **both**:

| Var            | Endpoint               | Used by                                                          | Why                                                                    |
| -------------- | ---------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `DATABASE_URL` | **pooled** (`-pooler`) | **app runtime** (pg adapter, `src/server/db/prisma.ts`)          | Serverless needs pooled connections; safe for short queries.           |
| `DIRECT_URL`   | **direct** (unpooled)  | **Prisma CLI** (migrate/generate/studio, via `prisma.config.ts`) | Pooled PgBouncer (transaction mode) can't reliably run DDL/migrations. |

- Both **must point at the same Neon database.** Neon's pooled host is the direct host
  with **`-pooler`** inserted before the first dot (e.g. `ep-x-y.…` ↔ `ep-x-y-pooler.…`).
  A mismatch means migrations and runtime hit different databases (see
  `docs/gotchas.md` G-002).
- `DIRECT_URL` is **not** read at runtime and is **not** in the runtime `env.ts` schema;
  it's a migration-time var. `prisma.config.ts` uses `DIRECT_URL ?? DATABASE_URL`.
- **Deployment:** CI/Vercel need `DIRECT_URL` too (migrations run there); keep both
  secrets in sync with the same DB.

## Consequences

- Authentication remains handled by Better Auth (ADR-006).
- File storage is handled by Cloudflare R2 (ADR-007).
- Future AI services can access the same PostgreSQL database through Prisma or
  direct SQL with no architectural change.
- Concerns stay separated, keeping each piece independently swappable and scalable;
  the geometry/optimization engine stays independent of any single platform.

## References

- `DECISIONS-PENDING.md` D1
- ADR-002 (Prisma + PostgreSQL), ADR-006, ADR-007
- `docs/tech-stack.md`
</content>
