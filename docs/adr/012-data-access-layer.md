# ADR-012: Layered, functional data-access layer (`src/server`)

- **Status:** Accepted
- **Date:** 2026-07-01
- **Deciders:** Engineering (project owner + AI engineer)

## Context

The MVP grows several feature domains (auth, projects, uploads, parts, nesting,
billing) plus platform concerns (health checks). We need a single, consistent way
for application code to reach the database that:

- keeps Prisma out of UI, route handlers, and Server Actions (architecture §10);
- prevents "fat controllers" and duplicated business rules;
- makes transaction orchestration natural (no duplicated "transactional"
  repositories);
- is trivially testable (inject a mock client);
- preserves per-feature ownership boundaries as the codebase scales;
- fits the project's functional-programming preference (principles).

The original scaffold placed the Prisma singleton in `src/lib/prisma.ts` and left the
access pattern implicit. This ADR makes the layering explicit.

## Decision

Introduce a **server-only** infrastructure layer at `src/server/` and a strict,
one-directional call flow:

```text
API Route / Server Action → Feature Service → Repository / dbService → Prisma
```

- `src/server/db/` — the **only** place Prisma is constructed. Holds the singleton,
  the `Result<T,E>` type, `DbError` normalization (`fromPrismaError`), the `Db` type
  (`PrismaClient | Prisma.TransactionClient`), `withTransaction`, and the infra
  `health` check. `import "server-only"` guarantees none of it enters a client bundle.
- **Repositories** (in `modules/<feature>/repositories/`) are _dumb_ data access:
  functional, **curried on `Db`** (`(db) => (args) => Promise<Result<…>>`), and they
  **return `Result` instead of throwing**. Currying means one function works both
  standalone and inside a transaction.
- **Feature services** (in `modules/<feature>/services/`) hold business logic and are
  built with a DI **factory** (`createXService(deps)`); `src/server/di.ts` wires the
  real client. Routes/Server Actions call services only.
- `src/server/data-service/` is an **optional facade for cross-module use-cases
  only** (e.g. `dataService.checkout.process()` spanning cart + payment + order in one
  transaction) — never per-entity access.
- **Health is infrastructure** → `src/server/db/health.ts`, not a domain service.

### Exception — auth-owned entities

**Auth-owned tables (`user`, `session`, `account`, `verification`) use the
authentication provider's server API (Better Auth `auth.api.*`) as their persistence
layer, not a Prisma repository.** Writing these rows directly via Prisma would bypass
provider-owned behavior — password hashing, session revocation, email re-verification,
and lifecycle hooks — a security regression. The flow is otherwise unchanged
(Server Action → Service → provider API): the service still owns business logic and is
DI-tested behind a gateway port; only the persistence implementation differs.
Application-owned entities keep the repository → Prisma pattern. Introduced by
FT-010 · R9 (profile management).

## Options Considered

### Option A — Centralize all data access in `src/server/data-service/*`

- Pros: one place to look; simple import.
- Cons: dissolves feature ownership/bounded contexts; billing, users, nesting become
  coupled in one folder; harder domain isolation and refactors. **Rejected.**

### Option B — Repositories per feature module + thin `server/` infra (chosen)

- Pros: preserves bounded contexts; infra (Prisma/Result/tx) shared in one kernel;
  transaction-friendly via curried `Db`; testable via DI; scales cleanly.
- Cons: more layers to learn; requires discipline (mitigated by lint boundaries).

### Option C — API talks to the DB directly; no service layer

- Pros: least indirection short-term.
- Cons: fat controllers, duplicated rules, no transaction orchestration, hard-to-test
  flows. **Rejected.**

### Cross-cutting — errors: `Result` vs throwing

- Chose **`Result<T,E>`**: failures are visible in signatures and must be handled;
  aligns with FP preference. Prisma's internal throws are caught and mapped at the
  repository edge.

## Consequences

- **Easier:** testing (mock `db`), transactions (`createXService(tx)` /
  `withTransaction`), reasoning about failures (typed `Result`), keeping bundles
  server-safe (`server-only`).
- **Harder / accepted:** more indirection and boilerplate; every DB call flows through
  a repository + service even when trivial. Accepted for consistency and scale.
- **Boundaries enforced in ESLint (R6):** `no-restricted-imports` confines the Prisma
  client/singleton to `server/db`; `eslint-plugin-boundaries` (`boundaries/dependencies`)
  enforces the layer graph — `app ↛ repository`, repositories stay dumb, `shared`
  depends on no domain/server layer, and **no cross-module imports** (`modules/billing`
  ↛ `modules/users`). Both were verified to fire. Rules for module sub-layers activate
  as feature modules land.
- **Migration done in FT-000 · R6:** Prisma singleton moved `src/lib/prisma.ts` →
  `src/server/db/prisma.ts`; the `/api/health` route now calls
  `checkDatabaseConnection()` and imports no Prisma. Feature repositories/services,
  `server/data-service`, and `server/di.ts` are added as their features land.

## References

- `docs/architecture-design.md` §1 / §1.1 (layering & data access)
- `docs/principles.md` (functional style, DI, no business logic in UI)
- ADR-002 (Prisma + PostgreSQL), ADR-005 (Neon)
- `docs/features/00-fondation/R6-platform-routes-states.md` (health endpoint)
