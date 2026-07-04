# FT-020 · R2 — Project Repository + `ProjectService`

**Parent:** [02-projects.md](02-projects.md) → Requirement R2
**Depends on:** R1 (the `Project` model + migration), FT-000 data-access layer
(`Result`, `Db`, `DbError`/`fromPrismaError`, `withTransaction`), FT-010 (the session
`userId` the service is scoped by).
**Goal:** the business + data layers for projects — a **dumb** repository over
`src/server/db` and a `ProjectService` that owns ownership and the status machine. No
API/UI yet (R4–R6); this is the first **real repository** in the codebase (the auth
"repository" is a Better Auth gateway, ADR-012 exception — projects are a normal
Prisma-owned entity).

> **Branch:** `feat/ft-020-r2-project-service` (off `develop`).
> Each section is **one commit** — self-contained, leaves the repo working.

> **Plan refinement vs the parent doc.** The parent build order lists the state machine
> under R3. It moves **into R2** here because `ProjectService.advanceStatus` cannot guard
> transitions without it — the service is meaningless otherwise. **R3 keeps the Zod
> payload/query validators** (consumed by R4). Parent doc R3 + Build Order to be synced
> (flagged, not silently changed).

---

## Design

- **Layering (ADR-012):** `Action/API (R4) → ProjectService → ProjectRepository →
prisma`. The repository is the **only** code that touches `prisma` for projects.
- **The repository is business-rule agnostic.** It runs queries — **including
  owner-scoped ones** (`where: { id, userId }`) — but holds no business or authorization
  _policy_: ownership filtering is part of the query, not a rule. Curried on `Db`
  (matches `withTransaction`: `create(tx)(input)`), so the same functions run inside or
  outside a transaction. Every function catches Prisma and returns `Result<_, DbError>`
  via `fromPrismaError` — it **never throws across its boundary** (the FT-000
  data-access rule).
- **`ProjectService` owns authorization + domain rules.** It is a factory
  (`createProjectService({ repo })`) injecting a `ProjectRepository` **port** — exactly
  the profile-service shape — so it's framework-independent (no `next/headers`) and
  unit-tested with a mock repo. `src/server/di.ts` wires the real adapter (repo bound to
  the `prisma` singleton).
- **Ownership via owner-scoped repository methods — not a separate `assertOwnership`.**
  Every single-entity method takes `userId` from the caller's session and the repository
  scopes the query by it (`where: { id, userId, deletedAt: null }`). Absence — **missing
  or foreign** — surfaces uniformly as `NOT_FOUND`: a read returns `null → NOT_FOUND`; an
  owner-scoped write reports `affected === 0 → NOT_FOUND`. Same security, no branching
  assert function, no read-then-write TOCTOU, non-enumerating by construction. The
  repository does the _filtering_; the **service owns the _policy_** (absence means 404;
  foreign == missing) by interpreting the `null`/count.
- **Multi-repository operations are orchestrated in the service with `withTransaction`.**
  FT-020 mutations are single-row (no transaction needed), but because the repo is
  curried on `Db`, later flows (create-project-plus-audit; FT-060/080 multi-write
  sequences) wrap several repo calls in one `withTransaction((tx) => …)` **in the
  service** — never a duplicated "transactional" repo variant.
- **`advanceStatus` is the only status writer (architectural invariant).** All workflow
  features — **FT-030, FT-040, FT-060, FT-080 — must call
  `ProjectService.advanceStatus()`; no feature writes `Project.status` directly** (no raw
  `prisma.project.update({ status })`). `advanceStatus` guards with `canTransition`
  (domain) before writing.
- **`list` = keyset pagination.** `list(userId, query)` returns `{ items, nextCursor }`.
  Fetches `limit + 1` ordered by `(createdAt DESC, id DESC)` (the R1 index); the extra
  row decides `nextCursor`. The `(createdAt, id)` encoding is **internal to the
  repository** — the service and every caller see only an **opaque `cursor: string`**, so
  the encoding can change without touching the service API. `filter` scopes
  `active | archived | all` (all three exclude `deletedAt`). This is a **query scope**,
  not authorization.
- **Errors — map immediately, never nest.** The repository's `Result<_, DbError>` is
  unwrapped and re-mapped to `Result<_, ProjectError>` at the service edge — **no
  `Result<Result<…>>`**. `ProjectError.code` is a small union
  (`NOT_FOUND | INVALID_TRANSITION | INVALID_LIFECYCLE | CONFLICT | INTERNAL`), mapped to
  i18n by the action/route in R4. Repo `DbError` normalizes: `CONNECTION`/`UNKNOWN` →
  `INTERNAL`; absence collapses to the ownership `NOT_FOUND`. Truly unexpected throws
  propagate (the action logs, never leaks detail).

---

## Commit 1 — Domain state machine (`domain/project-status.ts`)

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/modules/projects/domain/project-status.ts` — pure, no I/O, framework-free:
   - `canTransition(from: ProjectStatus, to: ProjectStatus): boolean` — legal
     **forward-only** moves along `DRAFT → FILES_UPLOADED → PARTS_READY → NESTED →
REPORT_READY` (define the allowed set explicitly; reject same-state and backward).
   - Lifecycle guards: `canArchive(p)`, `canRestore(p)`, `canDelete(p)` over
     `{ archivedAt, deletedAt }` (archive: active only; restore: archived & not deleted;
     delete: not already deleted). Return booleans (or a typed reason) — the service
     turns a `false` into `INVALID_TRANSITION` / `INVALID_LIFECYCLE`.
2. Unit test `project-status.test.ts` — the full legal/illegal transition matrix +
   lifecycle preconditions.

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm test` (new unit tests green).

**Commit**

```
feat(projects): add project status/lifecycle state machine
```

---

## Commit 2 — `ProjectRepository` (dumb, curried on `Db`)

**Time:** one day · **Complexity:** 3/5

**Steps**

1. `src/modules/projects/repositories/project.repository.ts` (imports from the
   `@/server/db` barrel — never the banned `/prisma` path). Curried on `Db`, each
   returning `Result<_, DbError>` (catch → `fromPrismaError`). **Consistent verbs in the
   `project` namespace** — no `Project` noun in the name, single-entity methods are
   owner-scoped by their `userId` param. `select` only the fields the service needs:
   - `create(db)({ userId, name })` → `Result<Project, DbError>` (status defaults
     `DRAFT` in the schema).
   - `findById(db)({ id, userId })` → `Result<Project | null, DbError>` (owner-scoped;
     `null` = missing **or** foreign — the service maps it to `NOT_FOUND`).
   - `findMany(db)({ userId, filter, sort, cursor, limit })` →
     `Result<{ items: Project[]; nextCursor: string | null }, DbError>` (keyset;
     `limit + 1` probe; cursor encoding internal to this file).
   - `rename(db)({ id, userId, name })`, `archive(db)({ id, userId, archivedAt })`,
     `restore(db)({ id, userId })`, `delete(db)({ id, userId })` (soft),
     `updateStatus(db)({ id, userId, status })` — all **owner-scoped writes** returning
     **rows-affected** so the service can map `0 → NOT_FOUND`.
2. Define/export the `ProjectRepository` **port** interface (methods already `Db`-bound,
   i.e. `(input) => Promise<Result<…>>`) — the service depends on this, not on the
   curried functions directly.

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm build`. Integration tests land in
Commit 3 / R7 (need a migrated DB).

**Commit**

```
feat(projects): add project repository over the db layer
```

---

## Commit 3 — `ProjectService` + DI wiring

**Time:** one day · **Complexity:** 3/5

**Steps**

1. `src/modules/projects/services/project.service.ts` — `createProjectService({ repo })`
   returning the port below. Every method takes `userId` from the caller (never a client
   value) and returns `Result<_, ProjectError>`:

   ```ts
   create(userId, { name }) // → Project (status DRAFT)
   rename(userId, id, name)
   archive(userId, id) // canArchive → repo.archive(archivedAt = now())
   restore(userId, id) // canRestore → repo.restore
   delete (userId, id) // canDelete → repo.delete (soft)
   get(userId, id) // repo.findById (owner-scoped); null → NOT_FOUND
   list(userId, query) // repo.findMany (keyset); returns { items, nextCursor }
   advanceStatus(userId, id, to) // get → canTransition → repo.updateStatus (ONLY status writer)
   ```

   - The **authorization policy lives here** (no separate `assertOwnership`): a repo
     `null` / `affected === 0` maps to `NOT_FOUND` (absence = 404; foreign == missing).
   - The repo `Result<_, DbError>` is **unwrapped and re-mapped immediately** to
     `Result<_, ProjectError>` — never nested. Guard failures →
     `INVALID_TRANSITION` / `INVALID_LIFECYCLE`; `DbError(CONNECTION|UNKNOWN)` →
     `INTERNAL`.
   - **Time is injected, not read.** Pass a `now: () => Date` into the factory so
     `archive`/`delete` are deterministic in tests — no `new Date()` inside the service
     (mirrors the determinism rule; keeps unit tests pure). A `Clock`/`TimeProvider`
     abstraction can formalize this once more time-dependent workflows arrive.

2. `src/server/di.ts` — add `projectService`: bind the curried repo to the `prisma`
   singleton into a `ProjectRepository`, inject a real `now: () => new Date()`.
3. Unit tests `project.service.test.ts` — mocked `ProjectRepository`:
   - `create` defaults `DRAFT`; `userId` forwarded, never a client value.
   - `get`/`rename`/`archive`/`restore`/`delete`/`advanceStatus` on a **foreign/missing**
     project → `NOT_FOUND` (the key security assertion), service does **not** leak
     existence.
   - `advanceStatus` rejects an illegal transition (`INVALID_TRANSITION`) and never calls
     the repo write.
   - `archive`/`restore`/`delete` respect the lifecycle guards.
   - `list` forwards `filter`/`sort`/`cursor`/`limit` and passes `nextCursor` through.

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`,
`pnpm test` (new service unit tests green).

**Commit**

```
feat(projects): add ProjectService with ownership and status guards
```

---

## Edge Cases

- **Foreign / missing project** (any single-entity method) → `NOT_FOUND`, identical for
  both; no existence leak, no 403.
- **Client-supplied `userId`** in a later body/param → irrelevant here; the service
  signature only accepts the session `userId` (enforced at the R4 boundary too).
- **Illegal status transition** (`DRAFT → NESTED`, backward, same-state) → rejected by
  `canTransition`; repo write never runs.
- **Archive an archived / restore an active / delete a deleted** project → lifecycle
  guard rejects (`INVALID_LIFECYCLE`); idempotency decisions documented in the guard.
- **Delete an archived project** → allowed (delete independent of archive).
- **Concurrent rename/delete** → the owner-scoped write is atomic; a delete after the row
  left scope reports `affected === 0` → `NOT_FOUND` (no crash).
- **`deletedAt` + `archivedAt` both set** → `deletedAt IS NULL` is applied first in every
  scope, so a deleted project is invisible regardless of `archivedAt`.
- **DB unreachable** → repo returns `DbError(CONNECTION)`; service normalizes to
  `UNKNOWN`; the action (R4) maps to a generic localized error, logs the cause.

---

## Test Requirements

### Unit (Vitest)

- `project-status` — full transition matrix + lifecycle guard preconditions (Commit 1).
- `ProjectService` (mocked repo) — ownership `NOT_FOUND` on foreign/missing across all
  methods; `create` defaults; `advanceStatus` guard; lifecycle guards; `list`
  pass-through; injected `now` (Commit 3).

### Integration (Vitest — real migrated DB only)

- `ProjectRepository` integration tests run against a **migrated database** and validate
  query behavior, ownership scoping, and cursor pagination: `create → findById`
  round-trip; owner-scoped writes affect only the owner's row; keyset `findMany` is
  stable across an inserted row and returns a correct `nextCursor`; `filter`
  (`active`/`archived`/`all`) scoping. Finalized in R7.
- FK cascade (user delete → projects gone) — schema guarantee from R1, exercised here.

### E2E

- _None at R2_ (no user-facing surface) — arrives R5–R7.

---

## Definition of Done for R2

- [x] `domain/project-status.ts` — `canTransition` (forward-only) + lifecycle guards;
      unit-tested (full matrix). _(Commit 1)_
- [x] `project.repository.ts` — dumb, curried on `Db`, `Result<_, DbError>`; owner-scoped
      writes report rows-affected; keyset `findMany`. `ProjectRepository` port
      exported. _(Commit 2)_
- [x] `project.service.ts` — factory injecting the repo + `now`; owns the ownership
      policy (repo `null` / `affected === 0 → NOT_FOUND`) and `advanceStatus` (the only
      status writer); returns `Result<_, ProjectError>` (mapped immediately, never
      nested). _(Commit 3)_
- [x] `src/server/di.ts` wires `projectService` (repo bound to `prisma`, real `now`).
      _(Commit 3)_
- [x] Unit tests: state machine + service (ownership, guards, defaults, list). _(C1, C3)_
- [x] Repository never throws across its boundary; no `prisma` import outside the
      repository; no `next/headers` in the service. _(architecture gates)_
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Status: R2 COMPLETE (2026-07-04) — C1 + C2 + C3 shipped; 168 tests green (+22 over
R1's 146). Pending user commits.**

### Deviations from the plan (accepted)

- **`sort` param dropped from `findMany`.** The parent doc defers alternate sort keys
  (updatedAt/name) until measured — each needs its own index (R1 § Design). A single-value
  union is dead code; `sort` arrives with the feature that needs it. Ordering is fixed to
  the R1 index `(createdAt DESC, id DESC)`.
- **`delete` curried impl is named `remove`** (JS reserved word) but exposed as `.delete`
  on the `ProjectRepository` port for a natural call site.
- **`archive`/`delete` take the timestamp as input** (`archivedAt`/`deletedAt`) — the
  service owns `now()`; the repo stays dumb and writes exactly what it is given.
- **Mutations return `Result<void, …>`** (not the updated entity) — the R4/R5 layer
  refetches for display; avoids a second query per write. `create` returns the `Project`.
- **Malformed cursor** → `decodeCursor` throws → caught → generic `DbError` → service
  `INTERNAL`. R3's Zod query schema makes a malformed opaque cursor rare.
- **`ProjectStatus`/`Project` types** re-exported from the `@/server/db` barrel (the
  sanctioned seam), imported `type`-only, so no code touches the restricted
  `@/generated/prisma` path and unit tests never instantiate Prisma.

> **Next:** R3 — Zod validators (create/rename payloads + the cursor list-query schema),
> the single source of truth shared by the R4 API routes and R5/R6 forms.
