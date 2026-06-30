# ADR-002: Prisma + PostgreSQL for persistence

- **Status:** Accepted
- **Date:** 2026-06-29
- **Deciders:** Engineering

## Context

The PRD mandates **PostgreSQL** for persistence (PRD §11). The domain model
(architecture §5, §8) is relational: `User → Project → UploadedFile → Part →
Sheet → NestingJob → Report`, plus `Subscription` and `Settings`. Architecture
rules require a **repository layer** isolating DB access (architecture §10) and
**transactions** for related-record updates (CLAUDE.md database rules).

We need: strict TypeScript types derived from the schema, migrations, transaction
support, and selective field queries to avoid over-fetching.

## Decision

Use **Prisma ORM** over **PostgreSQL**. Repositories (`modules/*/repositories`)
own all Prisma access; services never touch Prisma directly. Use
`prisma.$transaction` for multi-record writes.

Schema conventions (architecture §8): UUID primary keys, `createdAt`/`updatedAt`,
soft delete where appropriate, foreign keys on all relations.

## Options Considered

### Option A — Prisma (chosen)

- Pros: Generated, fully-typed client (no `any`); declarative migrations;
  relational mental model matches the domain; `$transaction`; `select` for
  field-level fetching; strong Next.js integration.
- Cons: Generated client adds a build step; complex queries can be awkward;
  runtime query engine overhead.

### Option B — Drizzle ORM

- Pros: Lightweight, SQL-first, no codegen step; great types.
- Cons: Younger ecosystem; migrations less mature at decision time; more manual
  relation handling.

### Option C — Raw SQL / pg + query builder

- Pros: Maximum control and performance.
- Cons: Hand-written types risk drift; more boilerplate; higher injection risk
  surface; slower to build the MVP.

## Consequences

- A single source of truth: `schema.prisma` drives types and migrations.
- The repository boundary keeps the ORM swappable — services depend on repository
  interfaces, not Prisma, preserving the future service-extraction path
  (architecture §21).
- Use `select` to fetch only required fields and avoid N+1 (CLAUDE.md performance
  rules); wrap related writes in transactions.
- We accept Prisma's codegen step and query-engine footprint.

## References

- `docs/PRD.md` §11 Constraints
- `docs/architecture.md` §8, §10
</content>
