# Architecture Design

# Automated Sheet Nesting SaaS

**Version:** 1.0
**Status:** MVP — Design
**Last Updated:** 2026-06-29

> ⚠️ **Superseded — historical design draft (2026-06-29). Not a source of truth.**
> Sections 1 (folder structure), 2 (database schema) and 4 (API routes) describe a layout
> that was never built: `modules/*/api|hooks|types` folders, per-step project sub-routes,
> and a `Part`/`Report` schema. The accurate picture is `docs/architecture.md`,
> `docs/modules/` and `prisma/schema/`. Kept for provenance and for sections 6–7 (risks
> and resolved product questions).
>
> Detailed implementation design derived from `docs/PRD.md` and `docs/architecture.md`.
> Stack decisions are recorded in `docs/adr/`: Next.js App Router (ADR-001),
> Prisma + PostgreSQL (ADR-002), Stripe (ADR-003), `dxf-parser` (ADR-004).
> Authentication: Better Auth; object storage: S3/R2/Supabase (abstracted).

---

## 1. Folder Structure

Modular monolith. `app/` contains routing only. Each business domain owns a
self-contained vertical slice under `modules/`.

```text
src/
├── app/                          # routing ONLY, no logic
│   ├── (marketing)/              # public: landing, pricing
│   │   ├── page.tsx
│   │   └── pricing/page.tsx
│   ├── (auth)/                   # login, register, reset, verify
│   │   ├── login/page.tsx
│   │   ├── register/page.tsx
│   │   └── reset-password/page.tsx
│   ├── (dashboard)/              # auth-gated shell + nav
│   │   ├── layout.tsx            # session guard, sidebar
│   │   ├── projects/
│   │   │   ├── page.tsx          # list
│   │   │   └── [projectId]/
│   │   │       ├── page.tsx      # overview
│   │   │       ├── upload/page.tsx
│   │   │       ├── parts/page.tsx
│   │   │       ├── nesting/page.tsx
│   │   │       └── report/page.tsx
│   │   ├── settings/page.tsx
│   │   └── billing/page.tsx
│   ├── api/
│   │   ├── auth/[...all]/route.ts        # Better Auth handler
│   │   ├── projects/route.ts
│   │   ├── projects/[id]/route.ts
│   │   ├── uploads/route.ts              # presign / receive
│   │   ├── parts/[id]/route.ts
│   │   ├── nesting/route.ts
│   │   ├── nesting/[id]/route.ts         # poll status
│   │   ├── reports/route.ts
│   │   ├── reports/[id]/route.ts
│   │   ├── billing/checkout/route.ts
│   │   ├── billing/portal/route.ts
│   │   └── webhooks/stripe/route.ts
│   ├── layout.tsx                # root: theme, i18n, query provider
│   └── globals.css
│
├── modules/                      # business domains, self-contained
│   ├── auth/
│   │   ├── api/                  # controllers: request -> service -> response
│   │   ├── services/             # AuthService, SessionService
│   │   ├── repositories/         # UserRepository
│   │   ├── validators/           # zod: credentials, profile
│   │   ├── types/
│   │   ├── components/           # LoginForm, RegisterForm (client)
│   │   ├── hooks/
│   │   └── utils/                # module-local helpers (optional)
│   ├── projects/                 # same internal shape
│   ├── uploads/                  # validation, storage, presign
│   ├── parts/                    # DXF parse -> Part polygons
│   ├── nesting/                  # packing engine, utilization
│   ├── reports/                  # SVG layout -> PDF
│   ├── billing/                  # Stripe, subscription, limits
│   └── users/                    # profile, preferences
│
├── server/                       # SERVER-ONLY infrastructure (ADR-012)
│   ├── db/                       # data-access infra — the ONLY place Prisma lives
│   │   ├── prisma.ts             # singleton (server-only)
│   │   ├── types.ts              # Db = PrismaClient | Prisma.TransactionClient
│   │   ├── result.ts             # Result<T,E> + ok/err/match/map (FP, no throw)
│   │   ├── errors.ts             # DbError union + fromPrismaError() normalization
│   │   ├── transaction.ts        # withTransaction — same repos run atomically
│   │   ├── health.ts             # checkConnection(db) — infra liveness, not domain
│   │   └── index.ts
│   ├── data-service/             # OPTIONAL facade: cross-module use-cases ONLY
│   │   ├── index.ts              # createDataService(db) → { checkout, ... }
│   │   └── checkout/             # e.g. process(): cart + payment + order in one tx
│   ├── storage/                  # object-storage seam (FT-030 · R2) — server-only
│   │   ├── types.ts              # StorageService interface + StorageError
│   │   ├── key.ts                # buildStorageKey (opaque, immutable)
│   │   ├── drivers/              # r2 (prod, @aws-sdk/client-s3) | fs (dev/test)
│   │   └── factory.ts            # createStorageService(env) → driver by STORAGE_DRIVER
│   └── di.ts                     # wires prisma + storage → feature services (no manual deps)
│
├── shared/                       # NO business logic; client-safe
│   ├── components/               # ui/ (shadcn), layout/, feedback/
│   ├── hooks/
│   ├── utils/                    # geometry/, format/
│   ├── constants/
│   ├── types/                    # pagination, etc. (Result now lives in server/db)
│   └── validators/               # primitives: uuid, fileMeta
│
├── lib/                          # framework wiring; client-safe singletons/seams
│   ├── auth.ts                   # Better Auth config
│   ├── stripe.ts
│   ├── rate-limit.ts
│   └── logger.ts                 # logging seam (client-safe; used by error.tsx)
│   # NOTE: object storage is NOT here — it holds bucket credentials (server-only),
│   # so it lives in server/storage/ (FT-030 · R2), not lib/ (which is client-safe).
│
├── config/                       # env (zod-validated), plans, limits
├── types/                        # global ambient types
prisma/
│   ├── schema.prisma
│   └── migrations/
messages/                         # next-intl: en/ fr/ (es/ pt/ ar/ later)
tests/                            # e2e (Playwright); unit colocated in modules
```

**Geometry note:** the `Part` polygon math (segment stitching, arc/spline
tessellation, area, bounding box) is pure and reused by parts + nesting +
reports. It lives in `shared/utils/geometry/`, not in any single module.

### 1.1 Layering & data access (ADR-012)

Strict one-directional layering. The mental model:

```text
modules/<feature>/     → domain logic, feature-owned (bounded context)
server/db/             → infrastructure: Prisma, Result, errors, transactions, health
server/data-service/   → OPTIONAL facade: cross-module use-cases only
app/ (routes, actions) → call feature services only
```

**Call flow — always:**

```text
API Route / Server Action
  → Feature Service         (business brain: rules, validation, orchestration)
    → Repository / dbService (dumb data access: pure Prisma queries)
      → Prisma
```

Rules (**enforced in ESLint** — `no-restricted-imports` for Prisma confinement +
`eslint-plugin-boundaries` `boundaries/dependencies` for the layer graph; see
`eslint.config.mjs`):

- **Repositories are "dumb."** Pure data access, no business rules. Written in a
  functional style: **curried on `Db`** — `(db) => (args) => Promise<Result<…>>` —
  and **return `Result`, never throw** across their boundary (Prisma errors are
  mapped via `fromPrismaError`). Currying lets the _same_ function run inside or
  outside a transaction.
- **Services are the "brain."** Business rules, validation, calculations,
  transaction orchestration. Assembled with a DI **factory** (`createXService(deps)`)
  so tests inject a mock `db`. `server/di.ts` wires the real client once.
- **Routes and Server Actions hold no logic** — a Server Action is just an RPC
  endpoint; it calls `xService.create()`, never a repository/`dbService` directly.
- **`server/data-service` is not a per-entity dumping ground.** It contains _only_
  cross-module use-cases that span features in one transaction (e.g.
  `dataService.checkout.process()` calling cart + payment + order). Per-entity access
  (`product.findById`) belongs in that feature's repository/service.
- **Prisma lives only in `server/db`.** UI, routes, and Server Actions never import
  the client. `server-only` makes an accidental client-bundle import a build error.
- **Health is infra, not domain** — `server/db/health.ts`, never a domain service.

**FT-000 status:** only `server/db/` infra exists so far (no feature schemas yet).
Feature `repositories`/`services`, `server/data-service`, and `server/di.ts` are
built as their owning features land.

---

## 2. Database Schema

PostgreSQL via Prisma. **`cuid` primary keys** (settled at FT-020 · R1 — the tables
below that still read `uuid` predate that and are corrected as each feature lands),
`createdAt`/`updatedAt` on every table, soft delete (`deletedAt`) on user-owned
aggregates. Expressed as tables below; the authoritative definition lives in
`prisma/schema/` (multi-file).

### User

| field                 | type          | notes       |
| --------------------- | ------------- | ----------- |
| id                    | uuid PK       |             |
| email                 | citext unique |             |
| name                  | text?         |             |
| emailVerified         | bool          |             |
| createdAt / updatedAt | timestamptz   |             |
| deletedAt             | timestamptz?  | soft delete |

_(Better Auth owns the adjacent account/session/verification tables — not hand-modeled.)_

### Subscription — mirror of Stripe; Stripe is source of truth

| field                | type                                                   | notes                            |
| -------------------- | ------------------------------------------------------ | -------------------------------- |
| id                   | uuid PK                                                |                                  |
| userId               | uuid FK -> User, unique                                | one active subscription per user |
| stripeCustomerId     | text unique                                            |                                  |
| stripeSubscriptionId | text?                                                  |                                  |
| plan                 | enum(FREE, PRO)                                        | BUSINESS deferred post-MVP (P1)  |
| status               | enum(active, trialing, past_due, canceled, incomplete) |                                  |
| currentPeriodEnd     | timestamptz?                                           |                                  |

### Project

| field      | type                                                           | notes                              |
| ---------- | -------------------------------------------------------------- | ---------------------------------- |
| id         | uuid PK                                                        |                                    |
| userId     | uuid FK -> User                                                | indexed; ownership boundary        |
| name       | text                                                           | not unique                         |
| status     | enum(DRAFT, FILES_UPLOADED, PARTS_READY, NESTED, REPORT_READY) | workflow state; default DRAFT      |
| archivedAt | timestamptz?                                                   | reversible archive (null = active) |
| deletedAt  | timestamptz?                                                   | terminal soft delete               |
| createdAt  | timestamptz                                                    |                                    |
| updatedAt  | timestamptz                                                    |                                    |

Composite index `(userId, deletedAt, archivedAt, createdAt DESC)` for the owner-scoped,
keyset-paginated list query (FT-020 · R1). `status` is written only via
`ProjectService.advanceStatus` (guarded); `archivedAt`/`deletedAt` are orthogonal to
`status` and to each other.

### UploadedFile

Owned transitively through `Project` (no `userId` column); ownership enforced in
`UploadService`/`ProjectService` (FT-030). Cascade-deleted with its project.

| field        | type                                    | notes                                                                        |
| ------------ | --------------------------------------- | ---------------------------------------------------------------------------- |
| id           | cuid PK                                 | matches `Project.id` (FT-020)                                                |
| projectId    | cuid FK -> Project                      | cascade delete; indexed                                                      |
| storageKey   | text                                    | opaque object-storage key, **unique**, not a URL; immutable                  |
| originalName | text                                    | sanitized (display only)                                                     |
| mimeType     | text                                    | client-supplied hint, recorded for diagnostics — **not** the validation gate |
| sizeBytes    | int                                     | validated byte length                                                        |
| status       | enum(UPLOADED, PARSING, PARSED, FAILED) | default `UPLOADED`; FT-030 writes only `UPLOADED`, FT-040 owns the rest      |
| parseError   | text?                                   | FT-040 failure reason; null in FT-030                                        |
| createdAt    | timestamptz                             |                                                                              |
| updatedAt    | timestamptz                             |                                                                              |

Index `(projectId, createdAt DESC)` for the per-project file list (FT-030 · R1).

### Parts — two tables (FT-040 · R1)

The single `Part`/`status` sketch is superseded by **two tables** (FT-040 locked decision):
`DetectedPart` (parser-owned, read-only machine output, regenerated on every re-parse) and
`ConfirmedPart` (user-owned geometry **snapshot** + manufacturing fields). Splitting them enforces
"parsing never modifies confirmed parts" and "confirmed parts survive re-parse / file delete" at the
**schema** level — no shared row, no live FK from confirmed to a regenerated table. Nesting (FT-050)
consumes `ConfirmedPart` exclusively. Ids are `cuid` (project-wide convention, supersedes the `uuid`
preamble). See `docs/features/04-dxf-parsing/04-dxf-parsing.md` § Entities + Geometry contract.

**`DetectedPart`** — cascade-child of `UploadedFile`; no user-editable fields.

| field              | type                               | notes                                                           |
| ------------------ | ---------------------------------- | --------------------------------------------------------------- |
| id                 | cuid PK                            |                                                                 |
| uploadedFileId     | cuid FK -> UploadedFile            | cascade delete; part of the ordering index                      |
| polygon            | jsonb                              | normalized CCW point ring `[{x,y}, …]`, mm (first not repeated) |
| boundingBox        | jsonb                              | `{minX,minY,maxX,maxY}`, mm — derived once at parse             |
| sourceEntityType   | enum(LWPOLYLINE, POLYLINE, CIRCLE) | the closed DXF entity that produced this part                   |
| sourceEntityHandle | text                               | DXF handle; provenance / UI diff / deterministic order only     |
| createdAt          | timestamptz                        |                                                                 |

Index `(uploadedFileId, sourceEntityHandle)` — the stable `listDetected` order (ASC). No uniqueness
on the handle (a malformed file repeating one is a parse concern, not a DB failure).

**`ConfirmedPart`** — cascade-child of `Project`; a geometry snapshot copied at confirm time.

| field                | type               | notes                                                                                |
| -------------------- | ------------------ | ------------------------------------------------------------------------------------ |
| id                   | cuid PK            |                                                                                      |
| projectId            | cuid FK -> Project | cascade delete; part of the ordering index                                           |
| originDetectedHandle | text?              | source handle — provenance ONLY, **not** an FK (detected rows are wiped on re-parse) |
| polygon              | jsonb              | geometry SNAPSHOT, mm                                                                |
| boundingBox          | jsonb              | snapshot, mm                                                                         |
| quantity             | int                | >= 1 (default 1); validated in the service                                           |
| thickness            | float              | mm, > 0; engineering measurement (float precision accepted)                          |
| material             | text               | length-validated; becomes an FK when FT-080 adds a catalog                           |
| rotation             | float              | clockwise degrees vs original, [0,360) (default 0)                                   |
| createdAt            | timestamptz        |                                                                                      |
| updatedAt            | timestamptz        |                                                                                      |

Index `(projectId, createdAt DESC)` — the `listConfirmed` order (newest-first). Numeric fields are
single-typed end-to-end (Prisma `Int`/`Float` → JS `number`, no `Decimal`); range invariants are
enforced by Zod in the service (R5), not DB `CHECK`s.

### NestingParameters — one per project (FT-050 · R1)

The **source of truth** for a project's sheet definition + cutting constraints — a single **mutable**
row per project (`@@unique(projectId)`, saved via upsert). It is the second nesting input alongside
`ConfirmedPart` (the domain chain `ConfirmedPart → NestingParameters → NestingJob`); FT-060
**snapshots** these values into an immutable `NestingJob.snapshot` (the structured `RunSnapshot`) at
nest time, so editing parameters later never mutates a past result. Cascade-child of `Project`. Ids are
`cuid` (project convention).
See `docs/features/05-sheet-constraints/05-sheet-constraints.md` § Domain Model.

| field           | type                           | notes                                                                |
| --------------- | ------------------------------ | -------------------------------------------------------------------- |
| id              | cuid PK                        |                                                                      |
| projectId       | cuid FK -> Project, **unique** | one row per project; cascade delete; doubles as lookup index         |
| sheetWidth      | float                          | mm, > 0                                                              |
| sheetHeight     | float                          | mm, > 0                                                              |
| sheetThickness  | float                          | mm, > 0                                                              |
| material        | text?                          | optional; length-validated; becomes an FK when FT-080 adds a catalog |
| pricePerSheet   | float?                         | optional, >= 0 (P3: cost = sheets × pricePerSheet, FT-070)           |
| materialDensity | float                          | kg/m³, > 0 (P3b: weight = area × thickness × density, FT-070)        |
| kerf            | float                          | mm, >= 0                                                             |
| minSpacing      | float                          | mm, >= 0                                                             |
| edgeMargin      | float                          | mm, >= 0                                                             |
| rotationMode    | enum(NONE, STEP_90, FREE)      | nesting rotation policy consumed by FT-060                           |
| createdAt       | timestamptz                    |                                                                      |
| updatedAt       | timestamptz                    |                                                                      |

Numeric fields are single-typed end-to-end (Prisma `Float` → JS `number`, no `Decimal`); range
invariants are enforced by Zod in the service (FT-050 · R2), not DB `CHECK`s. **No DB `@default` on
config columns** — the app constant `DEFAULT_NESTING_PARAMETERS` is the single source of the
empty-form defaults (an upsert always writes a full validated set). Distinct from `Settings` below:
`NestingParameters` is **per-project** nesting config (FT-050); `Settings` is **per-user** defaults
(FT-090) that will _seed_ a fresh form — different scope, no coupling.

### NestingJob (FT-060 · R1)

The **immutable** result of one nesting run — cascade-child of `Project`; one row per run (re-nesting
inserts a **new** job, never an in-place edit). See
`docs/features/06-nesting-engine/06-nesting-engine.md` § Domain Model.

| field           | type                                 | notes                                                                                                                                                                                                                      |
| --------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id              | cuid PK                              |                                                                                                                                                                                                                            |
| projectId       | cuid FK -> Project                   | cascade delete                                                                                                                                                                                                             |
| createdByUserId | cuid FK -> User, **nullable**        | actor who triggered the run (audit); `onDelete: SetNull` so the immutable job **survives** the user's removal (nullable follows)                                                                                           |
| mode            | enum(FAST)                           | MVP; `ACCURATE`/`AI` additive (no default — caller sets it)                                                                                                                                                                |
| status          | enum(PENDING, RUNNING, DONE, FAILED) | full async lifecycle modelled; **sync MVP writes only `DONE`/`FAILED`** (`PENDING`/`RUNNING` reserved for the Inngest path)                                                                                                |
| snapshot        | jsonb                                | structured, versioned `RunSnapshot`: `version` + `algorithmVersion` + `strategy` + `parameters` (the `NestingParameters` values) + `ordering` + **the part geometry once** (`parts[]`). Re-typed at the repo boundary (R3) |
| utilization     | float?                               | 0–1 · `DONE`: populated · `FAILED`: null                                                                                                                                                                                   |
| wastePercent    | float?                               | `DONE`: populated · `FAILED`: null                                                                                                                                                                                         |
| sheetsRequired  | int?                                 | `DONE`: populated · `FAILED`: null                                                                                                                                                                                         |
| estimatedWeight | float?                               | `DONE`: populated · `FAILED`: null                                                                                                                                                                                         |
| estimatedCost   | float?                               | null when `pricePerSheet` unset, **even on `DONE`**                                                                                                                                                                        |
| error           | text?                                | user-safe `NestingError` code token — `FAILED` only                                                                                                                                                                        |
| createdAt       | timestamptz                          | `@@index([projectId, createdAt DESC])` — newest-first job history                                                                                                                                                          |

**Metrics invariant** (upheld in `NestingService`, not the DB — one `status` enum spans both outcomes,
so Prisma can't express "nullable together with status"): `DONE` ⇒ metrics populated + `error` null;
`FAILED` ⇒ metrics null + `error` set. No DB `@default` on any metric column.

### Sheet — one row per produced sheet in a job (FT-060 · R1)

| field        | type                  | notes                                                                                                                                    |
| ------------ | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| id           | cuid PK               |                                                                                                                                          |
| nestingJobId | cuid FK -> NestingJob | cascade delete; `@@index([nestingJobId, index])`                                                                                         |
| index        | int                   | 0-based sheet number, stable order                                                                                                       |
| placements   | jsonb                 | `Placement[]` = `{ partId, x, y, rotation }` **refs** — geometry lives once on `NestingJob.snapshot.parts`, not duplicated per placement |
| utilization  | float                 |                                                                                                                                          |

### Report

| field        | type                       | notes                                    |
| ------------ | -------------------------- | ---------------------------------------- |
| id           | uuid PK                    |                                          |
| projectId    | uuid FK -> Project, unique | one report per project (architecture §5) |
| nestingJobId | uuid FK -> NestingJob      | which result it rendered                 |
| storageKey   | text                       | generated PDF                            |
| generatedAt  | timestamptz                |                                          |

### Settings — per-user defaults

Keyed by `userId`. Holds default sheet size, kerf, units, locale, theme as
jsonb defaults.

**Relations:** `User 1—N Project 1—N UploadedFile`, `UploadedFile 1—N DetectedPart`,
`Project 1—N ConfirmedPart`, `Project 1—1 NestingParameters`, `Project 1—N NestingJob 1—N Sheet`,
`User 1—N NestingJob` (via `createdByUserId`, `SetNull`), `Project 1—1 Report`. All foreign keys
enforced; cascade on project delete (and `UploadedFile` delete cascades its `DetectedPart`s, while
`ConfirmedPart`s — being project-owned snapshots — survive a file delete). The `NestingJob → User`
actor FK is the sole `SetNull` (not cascade): an immutable result must not vanish when its author is
removed.

**Decision — placements as `jsonb` vs a `Placement` table:** chose jsonb.
Placements are read/written as a whole result and never queried individually; a
row-per-placement table adds N+1 risk and join cost for no query benefit.
Placements are stored as lightweight `{partId, x, y, rotation}` **refs** into
`NestingJob.snapshot.parts` (geometry snapshotted **once** per job), so high-quantity jobs stay
`O(distinct parts)` in storage, not `O(placements)`. Revisit a table only if per-part analytics arrive
(roadmap V4).

---

## 3. Services

Each service returns a typed `Result<T, DomainError>` (no thrown generics —
architecture §16). Services depend on repositories and other services, never on
Prisma or React.

| Service                    | Module   | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AuthService`              | auth     | register, login, password reset (delegates to Better Auth)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `SessionService`           | auth     | resolve current user, guard helpers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `ProjectService`           | projects | create / rename / list (paginated) / soft-delete; ownership checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `UploadService`            | uploads  | validate (MIME+ext+size), presign or receive, persist `UploadedFile`, enqueue parse                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `ParseService`             | parts    | owns the parse **workflow** (storage read, status transition, transaction, persist); **delegates** algorithms to pure components. `StorageService.get` -> `DxfParser.parse` (pure) -> `detectParts` (pure) -> `ParsedDrawing` value object -> persist `DetectedPart[]` (the only part-writer). Invocation-agnostic (sync now, worker later). Also owns confirm/edit/delete.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `DxfParser` (port)         | parts    | pure adapter over `dxf-parser@1.1.2` (R10 isolation): bytes -> normalized `RawGeometry` (closed entities + `$INSUNITS`->mm); no DB, no library AST leak                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `detectParts` (pure fn)    | parts    | pure: `RawGeometry` -> `ParsedDrawing` (one `DetectedPartCandidate` per closed entity + `ParseWarning[]`); CCW normalize, bbox, circle->polygon. No I/O, no Prisma                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `NestingParametersService` | nesting  | get-or-defaults + validated **upsert** of the per-project sheet/constraints config (the mutable source of truth FT-060 snapshots); ownership via `ProjectService`; missing row → `DEFAULT_NESTING_PARAMETERS`, not `NOT_FOUND`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `NestingService`           | nesting  | `run` / `getJob` / `listJobs` — owns the nesting **workflow** and is the **only writer** of `NestingJob`/`Sheet`. `run`: owner-check → nesting-ready gate (≥1 confirmed part, else `NOT_READY`) → work cap (Σ quantity > `MAX_NESTING_PARTS` → `TOO_COMPLEX`, before packing) → read parameters + parts → build the immutable `RunSnapshot` (geometry once) → rotation-aware `PART_TOO_LARGE` pre-check (a failing part persists a `FAILED` job for audit + returns the error — the only error that records a job) → pure `pack` + `computeMetrics` → persist `DONE` job + its sheets in one tx → advance `Project.status` (PARTS_READY→NESTED, once, post-commit, non-fatal). Cross-module reach only via structural ports (confirmed parts, parameters, project ownership); DI composes. Invocation-agnostic (sync MVP; Inngest worker later). Upholds the metrics/lifecycle invariant. Delegates all geometry to pure functions |
| `RectanglePackingStrategy` | nesting  | FAST mode — pure bounding-box packing (skyline bottom-left, behind the `NestingStrategy` seam — a MaxRects/shelf packer could swap in); honors kerf/spacing (`gap` gutter) + edgeMargin (caller insets the usable sheet, placements offset back) + rotationMode (0/90 swap); deterministic ordering (no clock/RNG); total + pure (precondition: every part fits the usable sheet — the service guards it). `pack(NestingInput) → NestingPlan`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `computeMetrics` (pure fn) | nesting  | utilization + waste + weight + cost from **true polygon area** (shoelace) + thickness + density + `pricePerSheet`; pure, no I/O                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `PolygonNestingStrategy`   | nesting  | ACCURATE / experimental (NFP-based) — **deferred** behind the `NestingStrategy` interface (additive)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ReportService`            | reports  | render SVG layouts -> server-side PDF -> store; one per project                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `CheckoutService`          | billing  | create Stripe Checkout session                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `BillingPortalService`     | billing  | customer-portal session                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `SubscriptionService`      | billing  | apply verified webhook events -> mirror `Subscription`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `UsageLimitService`        | billing  | enforce plan limits (projects, parts, mode access)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

**Nesting uses the Strategy pattern.** `NestingService` selects a `FAST | ACCURATE`
strategy behind one interface. This lets ACCURATE evolve (or move to an async
worker, architecture §18) without touching callers, and keeps the future
AI-optimization path open (architecture §21).

---

## 4. API Routes

Routes are thin: authenticate -> authorize -> Zod-validate -> call service ->
map `Result` to HTTP. No business logic.

**`app/api/` vs module `api/`:** Next.js requires route files at
`app/api/.../route.ts` for routing — these stay minimal and immediately delegate
to the owning module's `api/` controller (e.g. `modules/projects/api`). The
controller does the authenticate/authorize/validate/call-service/map-result work;
the `app/` route is just the framework entry point. Server Actions for a module
live in that same module `api/` folder.

| Method               | Route                   | Service              | Notes                                          |
| -------------------- | ----------------------- | -------------------- | ---------------------------------------------- |
| `*`                  | `/api/auth/[...all]`    | Better Auth          | framework-owned                                |
| GET / POST           | `/api/projects`         | ProjectService       | list (paginated) / create                      |
| GET / PATCH / DELETE | `/api/projects/[id]`    | ProjectService       | ownership-scoped; DELETE = soft                |
| POST                 | `/api/uploads`          | UploadService        | presign or multipart receive; rate-limited     |
| GET / PATCH / DELETE | `/api/parts/[id]`       | PartService          | edit metadata                                  |
| POST                 | `/api/nesting`          | NestingService       | body: projectId, mode, params; runs sync (MVP) |
| GET                  | `/api/nesting/[id]`     | NestingService       | poll job status / result                       |
| POST                 | `/api/reports`          | ReportService        | generate for project                           |
| GET                  | `/api/reports/[id]`     | ReportService        | stream PDF (signed)                            |
| POST                 | `/api/billing/checkout` | CheckoutService      | returns Stripe redirect URL                    |
| POST                 | `/api/billing/portal`   | BillingPortalService |                                                |
| POST                 | `/api/webhooks/stripe`  | SubscriptionService  | signature-verified, idempotent, rate-limited   |

**Cross-cutting:** auth guard on `(dashboard)` and all non-webhook API; rate
limits on auth / upload / webhook endpoints (architecture §15); every external
input Zod-validated before the service line.

**Mutations from Server Components prefer Server Actions** (project rename, part
edits, settings) — colocated, typed, no manual fetch. Route handlers are reserved
for webhooks, file streaming, polling, and non-browser clients.

**Sync vs async nesting (MVP):** `/api/nesting` runs synchronously (PRD §8: <30s
target; architecture §18). `NestingJob.status` plus the polling endpoint exist now
so moving to a worker (Inngest / Trigger.dev) later is a backend swap with no API
or UI change.

---

## 5. UI Structure

Server Components by default; Client Components only for interactivity (forms,
canvas, drag). TanStack Query for client-side job polling; React Hook Form + Zod
for forms; shadcn/ui; next-intl for all strings; dark mode + responsive
(desktop-primary).

```text
Root layout      -> ThemeProvider, IntlProvider, QueryProvider, Toaster
Marketing        -> Hero, FeatureGrid, PricingTable           (server, static)
Auth             -> AuthCard + {Login,Register,Reset}Form      (client forms)
Dashboard shell  -> Sidebar, Breadcrumbs, UserMenu, ThemeToggle

Project workflow (stepper mirrors PRD §6):
  ProjectsList    -> DataTable + EmptyState + NewProjectDialog
  ProjectOverview -> status stepper, summary cards
  Upload          -> Dropzone(client) -> UploadProgress -> FileList
  Parts           -> PartsTable(client, editable qty/material) + PartPreview(SVG)
  Nesting         -> ConstraintsForm(client) -> RunButton -> NestingCanvas(SVG, polls job)
  Report          -> ReportSummary + PdfPreview + DownloadButton
Settings / Billing -> ProfileForm, PlanCard, ManageSubscription
```

Every async surface ships **loading**, **empty**, and **error** states (CLAUDE.md
checklist). Nesting and part previews render the same `Part` polygons via a shared
geometry -> SVG helper that the PDF generator also consumes (architecture §14: the
PDF generator never reads DXF directly).

---

## 6. Risks

| #   | Risk                                                                                                                                            | Impact            | Mitigation                                                                                                                                                                                                           |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | **DXF geometry correctness** — arc/spline tessellation, loop-closing tolerance, units (mm vs in). Wrong polygons -> wrong nesting -> wrong cut. | High (core value) | Isolate in tested `geometry/`; explicit closing tolerance + unit normalization; reject ambiguous geometry with typed errors; golden-file unit tests.                                                                 |
| R2  | **Synchronous nesting blocks request** — ACCURATE polygon nesting can exceed the 30s / function timeout on large jobs.                          | High              | `NestingJob` + polling already in place; cap part count per plan (UsageLimitService); move ACCURATE to a worker before GA. Serverless function timeout is a hard ceiling — verify against the chosen runtime limits. |
| R3  | **Polygon (NFP) nesting complexity** — true nesting is hard, slow, easy to get subtly wrong. PRD marks it experimental.                         | Med               | Ship FAST (rectangle) as the reliable default; gate ACCURATE behind a flag + "experimental" label; Strategy pattern isolates it.                                                                                     |
| R4  | **File-upload attack surface** — malicious / oversized / spoofed DXF.                                                                           | High (security)   | Validate MIME + ext + size pre-store; sanitize filenames; never execute; store by opaque key; rate-limit; size cap per plan.                                                                                         |
| R5  | **Stripe webhook integrity** — replays, out-of-order, or missed events drift subscription state.                                                | High (billing)    | Signature verify; idempotency on event id; treat Stripe as source of truth; reconcile on receipt; never trust client-reported plan.                                                                                  |
| R6  | **Authorization leakage** — cross-tenant project access.                                                                                        | High (security)   | Ownership check in every service (not just the route); scope all queries by `userId`; integration tests asserting 403 on foreign resources.                                                                          |
| R7  | **PDF generation cost / timeout** — server-side render of many sheets.                                                                          | Med               | Render from precomputed SVG (no re-nesting); paginate sheets; stream; candidate for worker offload (architecture §18).                                                                                               |
| R8  | **`jsonb` polygon / placement model has no DB-level validation** — bad shapes can persist.                                                      | Med               | Zod-validate polygon structure at the service boundary on every write; version the jsonb shape for future migration.                                                                                                 |
| R9  | **i18n debt** — hardcoded strings creep in; RTL (Arabic, roadmap) breaks layout.                                                                | Low–Med           | Lint against literals in JSX; design layouts with logical properties now even though `ar` ships later.                                                                                                               |
| R10 | **Object-storage coupling** — direct SDK calls leak into modules.                                                                               | Low               | `server/storage/` `StorageService` abstraction (FT-030 · R2); the `@aws-sdk/client-s3` dep is isolated to `drivers/r2.ts`; modules depend only on the interface (swap R2/S3/Supabase or presigned without ripple).   |

---

## 7. Resolved Product Questions

These were PRD gaps; resolved 2026-06-30 (see `DECISIONS-PENDING.md` P1–P3).

1. **Plan tiers & limits (P1)** — Free + single Pro plan. Free: 3 projects, 10
   nesting runs/month, DXF only. Pro: unlimited projects/nesting, PDF reports,
   priority. `Subscription.plan` = `FREE | PRO` (BUSINESS deferred). Tier numbers
   config-driven; `UsageLimitService` enforces.
2. **Upload path (P2)** — server-mediated for MVP (`Browser → Next.js → R2`); validate
   before store. Migrate to presigned later behind the `UploadService` abstraction.
3. **Material cost (P3)** — user enters cost per sheet; cost = `sheets × costPerSheet`.
   No external price/catalog table in MVP.
4. **Material density / weight (P3b)** — weight stays in the MVP, computed as
   `part area × thickness × density`. Density is **user-editable with sensible
   per-material defaults** (seeded from a small in-app defaults map, not an external
   catalog). A future material library can supply default densities.
5. **Free trial (P4)** — none in the MVP. Free plan is the default; upgrade unlocks
   Pro immediately. Trial can be added later without billing-architecture changes.

---

## 8. Related Documents

- `docs/PRD.md` — product requirements
- `docs/architecture.md` — high-level architecture and rules
- `docs/adr/` — Architecture Decision Records (stack choices)
</content>
