# FT-020 · R1 — Project Schema + Migration

**Parent:** [02-projects.md](02-projects.md) → Requirement R1
**Depends on:** FT-010 (the `user` table + the `DIRECT_URL` migration wiring from FT-010 · R1)
**Goal:** the first user-owned entity — a `Project` model (5-state workflow enum,
distinct `archivedAt`/`deletedAt` lifecycle, owner FK), the generated client updated,
and the migration applied to Neon. Pure data-layer; no services/API/UI yet (those are
R2–R6).

> **Branch:** `feat/ft-020-r1-project-schema` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> This is the project's **third** migration (`init_auth`, `add_rate_limit`, now
> `add_projects`) and **FT-020's first**. It reuses the FT-010 · R1 migration wiring
> unchanged — pooled `DATABASE_URL` at runtime, unpooled `DIRECT_URL` for the CLI
> (`prisma.config.ts`). No new env, no new dependency.

---

## Design

- **cuid ids, matching the auth models.** `User.id` is `String @default(cuid())`, so
  `Project.userId` is `String` and the FK type lines up — no uuid/cuid mismatch.
- **Owner FK with cascade.** `userId → User(id)`, `onDelete: Cascade`. Deleting a user
  removes their projects (consistent with FT-010's "account deletion invalidates all
  sessions"; architecture §2 already specifies cascade for project children). This is
  the **only** row that references `User` from FT-020.
- **The schema is authorization-ignorant by design.** **Ownership is enforced in
  `ProjectService` (R2), never in the schema or repository.** The FK records _who owns_
  a row; it does not decide _who may act_ on it. (Restated in the model comment.)
- **Status is an explicit enum column**, default `DRAFT`. Five states matching the
  `main.md` workflow: `DRAFT, FILES_UPLOADED, PARTS_READY, NESTED, REPORT_READY`
  (`REPORT_READY` names a _state_, not an event — see the parent doc's Domain Model).
- **Lifecycle = two nullable timestamps, not one.** `archivedAt` (reversible) and
  `deletedAt` (terminal soft delete) are orthogonal to `status` and to each other.
  Both null = Active. This is the schema half of the parent doc's lifecycle decision;
  the guards/queries that read them are R2/R3.
- **Names are intentionally not unique.** Two projects may share a name (users reuse
  names across contexts); no unique constraint on `name`. Restated from the parent doc
  so the question doesn't resurface at the schema level.
- **`createdAt`/`updatedAt`** for ordering + audit (keyset pagination sorts on
  `(createdAt, id)` — R3).
- **One pragmatic composite index** now, sized for the default list query + keyset
  order: `@@index([userId, deletedAt, archivedAt, createdAt(sort: Desc)])`. Prisma
  supports ordered indexes on Postgres, and `Desc` matches the `ORDER BY createdAt DESC`
  every list page settles on. R1 optimizes the **default list query only** — additional
  indexes (sort-by-`updatedAt`/`name`, search) are introduced **only when measured query
  patterns justify them**, alongside the feature that needs them, never pre-emptively
  (there's no real query plan to tune until production data exists).
- **`Project` is the aggregate root** for the FT-030+ domain — `UploadedFile`, `Part`,
  `NestingJob`, and `Report` will all FK to it (architecture §2). R1 introduces **only**
  the root + owner FK; each child relation (`files`, `parts`, `nestingJobs`, `reports`)
  is added by its own feature, not reserved as a field here. Naming the root explicitly
  keeps the roadmap legible.
- **New file, not `auth.prisma`.** Project models live in `prisma/schema/project.prisma`
  (multi-file schema); the only edit to `auth.prisma` is the back-relation on `User`.
- **Migration path — deterministic.** `prisma migrate dev` needs a **shadow database**
  (extra Neon perms/branch); `add_rate_limit` was applied with `migrate deploy` to avoid
  that. R1 follows the same reliable path: generate the migration SQL, then apply with
  `pnpm db:deploy` against Neon via `DIRECT_URL`. Use `migrate dev` only if a shadow DB
  is already configured; otherwise hand-generate/`deploy` (see Commit 2).

---

## Commit 1 — `Project` model + `ProjectStatus` enum + generated client

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Create `prisma/schema/project.prisma`:

   ```prisma
   // ─── Projects (FT-020 · R1) ─────────────────────────────────────────────────
   // First user-owned entity and the aggregate root for FT-030+ (files, parts,
   // nesting, reports FK here later). Ownership is enforced in ProjectService (R2),
   // NEVER here — this schema is authorization-ignorant by design. status/archivedAt/
   // deletedAt semantics: see docs/features/02-projects/02-projects.md § Domain Model.

   enum ProjectStatus {
     DRAFT
     FILES_UPLOADED
     PARTS_READY
     NESTED
     REPORT_READY
   }

   model Project {
     id         String        @id @default(cuid())
     userId     String
     user       User          @relation(fields: [userId], references: [id], onDelete: Cascade)
     name       String
     status     ProjectStatus @default(DRAFT)
     archivedAt DateTime?
     deletedAt  DateTime?
     createdAt  DateTime      @default(now())
     updatedAt  DateTime      @updatedAt

     @@index([userId, deletedAt, archivedAt, createdAt(sort: Desc)])
   }
   ```

2. `prisma/schema/auth.prisma` — add the back-relation to `User` (the only auth edit):
   `projects Project[]`.
3. `pnpm db:generate` (Prisma client) so `@/generated/prisma` exposes `Project` +
   `ProjectStatus`.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass; the generated client exports
  `Project` and the `ProjectStatus` enum. No runtime code references the model yet, so
  the missing table doesn't break anything.

**Commit**

```
feat(projects): add Project model and ProjectStatus enum
```

---

## Commit 2 — `add_projects` migration against Neon + architecture-design §2 sync

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Generate the migration for the new model. Preferred (no shadow DB needed):
   `prisma migrate diff` from the last migration to the schema → write
   `prisma/migrations/<timestamp>_add_projects/migration.sql` (creates the
   `ProjectStatus` type, the `Project` table, the FK to `User` with `ON DELETE
CASCADE`, and the composite index). If a shadow DB is configured, `NODE_ENV=development
pnpm db:migrate --name add_projects` produces the same. Commit the generated
   `prisma/migrations/**`.
2. Apply to Neon: `pnpm db:deploy` (`migrate deploy` via `DIRECT_URL`). Confirm
   `prisma migrate status` → up to date and the `Project` table **exists and is
   queryable** — `prisma.project.findMany({ take: 1 })` succeeds. (Assert queryability,
   not row count: a migration proves the schema/table exist, not that the table is
   empty — seed data may already be present.)
3. **Update `docs/architecture-design.md` §2** `Project` table to match: 5-state enum
   (`DRAFT, FILES_UPLOADED, PARTS_READY, NESTED, REPORT_READY`), add `archivedAt`,
   `createdAt`, `updatedAt` rows; confirm the `Relations` line's `User 1—N Project`
   cascade wording. (Keep docs in sync — CLAUDE.md.)

> **⚠️ Same-DB reminder (from FT-010 · R1):** the runtime pooled `DATABASE_URL` and the
> migration `DIRECT_URL` must be the **same** Neon database, or the migration applies to
> one DB while the app reads another. Verify before/after applying.

**Verify**

- Migration applies cleanly on Neon; `migrate status` up to date; `Project` table
  reachable (live `findMany({ take: 1 })`). `/api/health` still `200`.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat(projects): apply add_projects migration and sync schema docs
```

> **Apply-to-Neon is a live-DB action — do not run `db:deploy` without the user's
> go-ahead** (per the standing rule; the migration file itself is committed first for
> review).

---

## Edge Cases (schema-level)

- **User deleted while projects exist** → `onDelete: Cascade` removes the projects (no
  orphan rows, no FK violation).
- **Enum drift** → adding a state later is an additive migration; R1 fixes the initial
  five. Renames are breaking — hence naming states (`REPORT_READY`) not events now.
- **Both `archivedAt` and `deletedAt` set** → schema permits it (delete is independent
  of archive); the "Deleted" state wins in queries (R2 scopes `deletedAt IS NULL` first).
- **Index vs sort** → the R1 composite serves the default `createdAt` keyset; other sort
  keys (`updatedAt`, `name`) may need their own index — deferred to R2 (measure first,
  don't over-index).

---

## Test Requirements

Per the R-doc convention (Unit/Integration/E2E; heavy suites finalize in R7).

### Unit

- _None specific to R1_ — the schema has no runtime logic. Validators + the state
  machine (which _do_ get unit tests) arrive in R3.

### Integration

- Generated client exposes `Project` + `ProjectStatus` (compiles). A minimal
  `create`→`findUnique` round-trip runs against a **real migrated database**.
  Integration tests that require a migrated DB run **only** in environments where one is
  available; **unit tests / Prisma mocks do not substitute for schema verification** — a
  mock can't prove a migration ran.
- FK cascade: deleting a `user` row removes its `Project` rows — a schema guarantee,
  verified against a real DB (exercised properly in R7 with the service).

### E2E

- _None at R1_ (no user-facing surface yet) — arrives R5–R7.

---

## Definition of Done for R1

- [x] `prisma/schema/project.prisma` adds `Project` + `ProjectStatus` (5 states,
      default `DRAFT`); `userId` FK to `User` with `onDelete: Cascade`; `archivedAt`,
      `deletedAt`, `createdAt`, `updatedAt`; composite index. _(Commit 1)_
- [x] `User.projects` back-relation added in `auth.prisma`. _(Commit 1)_
- [x] `pnpm db:generate` run; generated client exports the new model + enum. _(Commit 1)_
- [x] `add_projects` migration generated + committed; applied to Neon via `DIRECT_URL`
      (`db:deploy`); `migrate status` up to date; live `Project` query returns. _(Commit 2)_
- [x] architecture-design §2 `Project` table + relations synced to the 5-state enum +
      lifecycle/timestamp columns. _(Commit 2)_
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` pass. _(format:check: only
      the plan `.md` docs warn — deferred to the user's doc-format pass.)_

**Status: R1 COMPLETE (2026-07-03) — C1 + C2 shipped, `add_projects` applied to Neon,
146 tests green. Pending user commits.**

> **Next:** R2 — `domain/project-status.ts` state machine + `project.repository` (dumb
> data access) + `ProjectService` (ownership policy, `advanceStatus`, keyset `list`) + DI.
