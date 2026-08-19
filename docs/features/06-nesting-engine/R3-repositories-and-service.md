# FT-060 · R3 — Repositories + `NestingService` + DI (the pure core meets persistence)

**Parent:** [06-nesting-engine.md](06-nesting-engine.md) → Requirement R3
**Depends on:** R1 (the `NestingJob`/`Sheet` tables + `NestingMode`/`NestingJobStatus` enums), R2 (the
pure `rectanglePackingStrategy` + `computeMetrics` + the `NestingInput`/`NestingPlan`/`RunSnapshot`/
`Placement` value objects — assembled + persisted here), FT-040 · R4 (`ConfirmedPart` — the parts to
nest, read through a structural port), FT-050 · R2 (`NestingParametersService.getForProject` — always
resolves, defaults when unsaved), FT-020 (`ProjectService.get` / `advanceStatus` — ownership + the
only status writer).
**Goal:** the **impure service layer** — `NestingJobRepository` + `SheetRepository` (project/job-scoped
data access, `Result`, no policy, no own transaction, `Json ↔ value` at the boundary), and
`NestingService` (`run` / `getJob` / `listJobs`) — the **only nesting-writer and workflow owner**: it
resolves ownership, gates on nesting-readiness, caps the work, reads parts + parameters, assembles the
`RunSnapshot`, calls the pure `pack` + `computeMetrics`, persists an **immutable** `NestingJob` + its
`Sheet`s in **one transaction**, and advances the project status. Plus `NestingError` + a non-enumerating
presentation map, the run/poll validators, and the DI wiring (env part-count cap). No transport yet —
R4 adds the route + action.

> **Branch:** `feat/ft-060-r3-repositories-and-service` — off the **feature branch**
> `feat/ft-060-nesting-engine` (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged
> **locally** into the feature branch when done (no per-R PR). Each section is **one commit**.
>
> **Commit messages:**
> C1 `feat(nesting): add NestingJob + Sheet repositories` ·
> C2 `feat(nesting): add NestingService + NestingError + run validators` ·
> C3 `feat(nesting): wire NestingService into DI + part-count cap + arch sync`

---

## Design

### The FT-040 shape, applied to compute

R3 is `ParseService` for nesting: a **factory injecting structural ports** (never `@/server/di`), every
`DbError` mapped to a domain `NestingError` at the seam, ownership **transitive through the project**,
and the persist done in a single `withTransaction`. The pure core (R2) stays untouched — the service
_assembles_ its input and _persists_ its output; it contains **no geometry and no area math**.

Module boundaries (ADR-012, eslint `boundaries/dependencies`): `modules/nesting` may not import
`modules/parts` / `modules/projects`. It reaches their tables only through **local structural ports**
that the composition root (`server/di.ts` — allowed to import every module) satisfies with the real
bound repositories / services. `NestingParameters` is a **sibling within `modules/nesting`**, so its
service is reused directly (intra-module, no port gymnastics).

### The repositories (C1) — thin, scoped, `Result`, `Json ↔ value`

Same discipline as `ConfirmedPartRepository`: one query per function, `fromPrismaError`, never throws,
never starts its own transaction, curried on `Db` (so the service can bind them to a `tx`). `NestingJob`
and `Sheet` are cascade-children (of `Project` / `NestingJob`); ownership is resolved by the **service**
through `ProjectService`, so the repos are plain project/job-scoped queries.

```ts
// repositories/nesting-job.repository.ts
export interface NestingJobView {
  readonly id: string
  readonly projectId: string
  readonly createdByUserId: string | null
  readonly mode: NestingMode // "FAST"
  readonly status: NestingJobStatus // MVP writes DONE | FAILED directly
  readonly snapshot: RunSnapshot // Json → value at this boundary
  readonly utilization: number | null // DONE ⇒ populated; FAILED ⇒ null (the documented invariant)
  readonly wastePercent: number | null
  readonly sheetsRequired: number | null
  readonly estimatedWeight: number | null
  readonly estimatedCost: number | null // null iff pricePerSheet unset
  readonly error: string | null // user-safe NestingError code token (FAILED only)
  readonly createdAt: Date
}

export interface NestingJobRepository {
  // Unscoped read — the service owner-checks job.projectId through ProjectService (the parse.service pattern).
  findById(input: { id: string }): Promise<Result<NestingJobView | null, DbError>>
  // Newest-first — uses the (projectId, createdAt DESC) index (R1). Summaries: no sheets.
  listByProject(input: { projectId: string }): Promise<Result<NestingJobView[], DbError>>
  // Insert one job row (bound to the tx by the service for the DONE path; bound to base Db for FAILED).
  create(input: NestingJobCreate): Promise<Result<NestingJobView, DbError>>
}

interface NestingJobCreate {
  readonly projectId: string
  readonly createdByUserId: string | null
  readonly mode: NestingMode
  readonly status: NestingJobStatus
  readonly snapshot: RunSnapshot // → Prisma.InputJsonValue
  readonly utilization: number | null
  readonly wastePercent: number | null
  readonly sheetsRequired: number | null
  readonly estimatedWeight: number | null
  readonly estimatedCost: number | null
  readonly error: string | null
}
```

```ts
// repositories/sheet.repository.ts
export interface SheetView {
  readonly id: string
  readonly nestingJobId: string
  readonly index: number
  readonly placements: readonly Placement[] // Json → value; refs only ({ partId, x, y, rotation })
  readonly utilization: number
}

export interface SheetRepository {
  // Bulk insert for the run (bound to the tx). Returns rows affected.
  createMany(input: {
    nestingJobId: string
    sheets: readonly { index: number; placements: readonly Placement[]; utilization: number }[]
  }): Promise<Result<number, DbError>>
  // index ASC — uses the (nestingJobId, index) index (R1).
  listByJob(input: { nestingJobId: string }): Promise<Result<SheetView[], DbError>>
}
```

`snapshot` (`RunSnapshot`) and `placements` (`Placement[]`) are re-typed `Json ↔ value` **only** at the
repo boundary (`as unknown as …`, the FT-040 `ConfirmedPartRepository` pattern) — nothing above the repo
touches `Prisma.InputJsonValue`. `bindNestingJobRepository(db)` / `bindSheetRepository(db)` follow
`bindConfirmedPartRepository`; both are exported for the DI root **and** as binders the service curries
on a `tx`.

### `NestingService` (C2) — the workflow owner + only writer

`services/nesting.service.ts` — a factory over injected ports. The public surface:

```ts
export interface NestingService {
  run(userId: string, projectId: string): Promise<Result<NestingResult, NestingError>>
  getJob(userId: string, jobId: string): Promise<Result<NestingResult, NestingError>>
  listJobs(userId: string, projectId: string): Promise<Result<NestingJobView[], NestingError>>
}

// The aggregate view (parent's "NestingResult is the aggregate, not a table"): a job + its sheets.
export interface NestingResult {
  readonly job: NestingJobView
  readonly sheets: readonly SheetView[]
}
```

**Injected ports** (all structural — DI satisfies them; the service imports no other module):

```ts
createNestingService({
  jobs, // NestingJobRepository — reads (findById, listByProject)
  bindJobs, // (db: Db) => NestingJobRepository — tx-bound create (the parse.service bindDetected pattern)
  sheets, // SheetRepository — reads (listByJob)
  bindSheets, // (db: Db) => SheetRepository — tx-bound createMany
  parts, // ConfirmedPartsPort — cross-module read via DI (local structural port; ConfirmedPartRepository satisfies it)
  parameters, // NestingParametersReadPort — getForProject (the sibling NestingParametersService satisfies it; intra-module)
  projects, // ProjectAccessPort — get + advanceStatus (ProjectService; the parse.service port shape)
  strategy, // NestingStrategy — rectanglePackingStrategy (so ACCURATE swaps in later with no service change)
  now, // () => Date — injected clock; stamps RunSnapshot.generatedAt (never read inside the service)
  maxParts, // number — the env part-count cap (TOO_COMPLEX guard)
  withTransaction,
})
```

```ts
// Local structural ports (no cross-module import; the real bound repos/services satisfy them):
interface ConfirmedPartRow {
  readonly id: string
  readonly polygon: Polygon
  readonly boundingBox: BoundingBox
  readonly quantity: number
  readonly rotation: number
}
interface ConfirmedPartsPort {
  listByProject(input: { projectId: string }): Promise<Result<readonly ConfirmedPartRow[], DbError>>
}
interface NestingParametersReadPort {
  getForProject(
    userId: string,
    projectId: string,
  ): Promise<Result<NestingParametersValues, { code: string }>>
}
interface ProjectAccessPort {
  get(userId: string, id: string): Promise<Result<{ status: ProjectStatus }, { code: string }>>
  advanceStatus(
    userId: string,
    id: string,
    to: ProjectStatus,
  ): Promise<Result<void, { code: string }>>
}
```

`ConfirmedPartView` (FT-040) is structurally a `ConfirmedPartRow` (its `id` is the `partId`; `polygon`/
`boundingBox` are the same `@/shared/utils/geometry` types after R2 C1). The sibling
`NestingParametersService.getForProject` satisfies `NestingParametersReadPort` verbatim (it always
resolves — defaults when unsaved — so there is **no** "parameters missing" error, the parent invariant).

#### `run(userId, projectId)` — the full workflow

1. **Own the project.** `projects.get(userId, projectId)` → `{ status }`; foreign/missing → `NOT_FOUND`
   (non-enumerating). Keep `status` for the advance decision.
2. **Nesting-ready gate.** `parts.listByProject({ projectId })`; **empty ⇒ `NOT_READY`** (the parent's
   "zero confirmed parts" rule — and the robust signal, since `PARTS_READY` is set exactly when the
   first part is confirmed, and an already-`NESTED` re-nest still has parts).
3. **Bound the work.** Expanded placement count `Σ quantity` over `maxParts` ⇒ **`TOO_COMPLEX`**, before
   any packing (risk R2 timeout guard). No job row is written — this is a request-level rejection.
4. **Parameters.** `parameters.getForProject(userId, projectId)` → `NestingParametersValues` (always
   resolves). Derive the **usable sheet** once: `{ width: sheetWidth − 2·edgeMargin, height: sheetHeight
− 2·edgeMargin }` (the R2 packer's `input.sheet` is the usable rect; it offsets placements back into
   full sheet space by `edgeMargin`).
5. **`PART_TOO_LARGE` pre-check.** For each part, does its bbox fit an **empty usable sheet** — as-is, or
   (when `rotationMode ≠ NONE`) rotated 90°? If any part fits neither ⇒ **`PART_TOO_LARGE`**: write a
   **`FAILED`** job (`error = "PART_TOO_LARGE"`, `snapshot` recorded for audit, **no sheets**, all
   metrics `null`) via `jobs.create` (one row — no tx), then return `err(PART_TOO_LARGE)`. _(Only
   `PART_TOO_LARGE` persists a `FAILED` job — it is a real run attempt on a ready project worth recording
   in history, so the user can resize the sheet and see the failed attempt. `NOT_READY`/`TOO_COMPLEX`/
   `NOT_FOUND` are pre-run guard rejections — no job.)_ This mirrors the R2 packer's documented
   precondition ("every item fits an empty usable sheet") — the service enforces it so `pack` stays
   total + pure.
6. **Assemble the `RunSnapshot`.** `version 1`, `algorithmVersion = ALGORITHM_VERSION` (`"fast-v1"`),
   `strategy "FAST"`, `generatedAt = now().toISOString()`, `parameters`, `ordering = SNAPSHOT_ORDERING`
   (`"bboxAreaDesc"`), and `parts: SnapshotPart[]` — **geometry once per confirmed part** (`partId`,
   `polygon`, `boundingBox`, `quantity`, the part's own confirmed `rotation`).
7. **Pack + measure (pure).** Build `NestingInput` (`{ parts, parameters, sheet: usable,
algorithmVersion }`), `strategy.pack(input)` → `NestingPlan`, `computeMetrics({ plan, parts,
parameters })` → `NestingMetrics`.
8. **Persist atomically (one tx).** `bindJobs(tx).create({ status: "DONE", mode: "FAST",
createdByUserId: userId, snapshot, utilization, wastePercent, sheetsRequired, estimatedWeight,
estimatedCost })` → then `bindSheets(tx).createMany({ nestingJobId: job.id, sheets })` where each
   sheet's `utilization = metrics.perSheetUtilization[index]` and `placements` are the plan's refs. Any
   failure throws → the whole tx rolls back → `INTERNAL` (logged, `cause` never returned).
9. **Advance the status (advance-once, post-commit, non-fatal).** If `status === "PARTS_READY"` →
   `projects.advanceStatus(userId, projectId, "NESTED")`; a failure is logged, not fatal (the job — the
   product — is already committed; the FT-040 confirm precedent). A re-nest on an already-`NESTED`
   project does **not** re-advance and does **not** error.
10. **Return** the aggregate: `{ job, sheets }` (re-read the sheets in `index` order, or compose from the
    just-written rows).

#### `getJob(userId, jobId)` / `listJobs(userId, projectId)`

- **`getJob`** — `jobs.findById({ id })` (unscoped) → `null` ⇒ `NOT_FOUND`; owner-check
  `projects.get(userId, job.projectId)` (foreign ⇒ `NOT_FOUND`, non-enumerating); load
  `sheets.listByJob({ nestingJobId: jobId })`; return `{ job, sheets }`. This is the poll endpoint's
  service call (R4) — in the sync MVP the job is already `DONE`/`FAILED`.
- **`listJobs`** — owner-check the project → `jobs.listByProject({ projectId })` (newest-first). Returns
  `NestingJobView[]` **summaries** (metrics + status, no sheets/placements) — the project-detail history
  (R5). `getJob` is the one that loads sheets.

### `NestingError` + presentation (C2)

`services/nesting.service.ts` owns the type; `map-nesting-error.ts` the presentation (mirrors
`map-part-error.ts`):

```ts
export type NestingErrorCode =
  "NOT_FOUND" | "NOT_READY" | "PART_TOO_LARGE" | "TOO_COMPLEX" | "INTERNAL"

export const nestingErrorPresentation = {
  NOT_FOUND: { status: 404, key: "errors.notFound" },
  NOT_READY: { status: 409, key: "errors.notReady" },
  PART_TOO_LARGE: { status: 422, key: "errors.partTooLarge" },
  TOO_COMPLEX: { status: 413, key: "errors.tooComplex" },
  INTERNAL: { status: 500, key: "errors.generic" },
} satisfies Record<NestingErrorCode, { status: number; key: string }>
```

`satisfies Record<NestingErrorCode, …>` forces a presentation for every code. Keys live under the
`nesting` i18n namespace (R5 wires the messages). The `FAILED` job's `error` token is the same code
string, so R5 renders it through the same namespace. `cause` is logged, never returned — no internal
leak.

### Validators (C2)

`validators/nesting-run-validators.ts` — the transport-input schemas (R4 consumes them):

- `runNestingSchema = z.object({ projectId: <cuid2 id> })` — the `POST /api/nesting` body.
- `jobIdSchema` — the `GET /api/nesting/[id]` path param.

Reuse the shared **cuid2 id** validator (the FT-040 R6 fix that accepts cuid2 ids in the parts
validators) — `projectId`/`jobId` are cuid2. Re-exported from `validators/index.ts`
(`export * from "./nesting-run-validators"`). Parameters are **not** validated here — the client never
supplies them; they are read server-side (FT-050 already validated them on save).

### DI wiring + env cap (C3)

- **`src/config/env.ts`** — add `MAX_NESTING_PARTS: z.coerce.number().int().positive().default(5_000)`
  (the expanded-placement cap; the timeout/DoS guard, injected at the DI call site — never read inside
  the module, the parse-cap pattern). Documented alongside the DXF caps.
- **`src/server/di.ts`** — `export const nestingService = createNestingService({ … })`: repos bound to
  the `prisma` singleton (+ the binders for the tx), `parts: bindConfirmedPartRepository(prisma)` (the
  root already imports it for `parseService`), `parameters: nestingParametersService` (the existing
  singleton), `projects: projectService`, `strategy: rectanglePackingStrategy`, `now: () => new Date()`,
  `maxParts: env.MAX_NESTING_PARTS`, `withTransaction`.
- **`architecture-design.md` §3** — replace the sketched `NestingService`/repository rows with the
  shipped surface (`run`/`getJob`/`listJobs`; the structural ports; only-writer + workflow-owner;
  `PART_TOO_LARGE` writes a `FAILED` job; advance-once post-commit).

### Module layout (after R3)

```text
src/modules/nesting/repositories/nesting-job.repository.ts   # C1 — NestingJobRepository (+ .test.ts)
src/modules/nesting/repositories/sheet.repository.ts         # C1 — SheetRepository (+ .test.ts)
src/modules/nesting/services/nesting.service.ts              # C2 — NestingService + NestingError (+ .test.ts)
src/modules/nesting/map-nesting-error.ts                     # C2 — nestingErrorPresentation
src/modules/nesting/validators/nesting-run-validators.ts     # C2 — runNestingSchema, jobIdSchema (+ .test.ts)
src/modules/nesting/validators/index.ts                      # C2 — += export * from "./nesting-run-validators"
src/modules/nesting/index.ts                                 # C2 — barrel: service, error, presentation, validators, views
src/config/env.ts                                            # C3 — MAX_NESTING_PARTS
src/server/di.ts                                             # C3 — nestingService singleton
docs/architecture-design.md                                  # C3 — §3 sync
```

---

## Commit 1 — `NestingJob` + `Sheet` repositories

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `repositories/nesting-job.repository.ts` — `NestingJobView` + `toView` (`snapshot` Json→`RunSnapshot`);
   `findById` (unscoped), `listByProject` (`orderBy createdAt desc`), `create`; `bindNestingJobRepository`.
2. `repositories/sheet.repository.ts` — `SheetView` + `toView` (`placements` Json→`Placement[]`);
   `createMany` (returns affected count), `listByJob` (`orderBy index asc`); `bindSheetRepository`.
3. Every function: `try/catch` → `fromPrismaError`, `Result`, no throw, no own tx, curried on `Db`.

**Verify** (unit — `nesting-job.repository.test.ts`, `sheet.repository.test.ts`, stubbed `Db` — the
FT-050 `nesting-parameters.repository.test.ts` precedent; real-PG integration deferred to R6/later)

- `toView` round-trips `snapshot`/`placements` `Json ↔ value` (deep-equal).
- `listByProject` requests `createdAt desc`; `listByJob` requests `index asc` (assert the `orderBy`).
- `findById` unscoped returns `null` for a missing id.
- A thrown Prisma error maps to `err(DbError)` (never throws out).

**Commit** `feat(nesting): add NestingJob + Sheet repositories`

---

## Commit 2 — `NestingService` + `NestingError` + validators

**Time:** 1.5 days · **Complexity:** 4/5 (the workflow + atomic persist + advance-once)

**Steps**

1. `services/nesting.service.ts` — `NestingErrorCode`/`NestingError` + `nestingError` helper; the local
   structural ports; `createNestingService({ … })` with `run`/`getJob`/`listJobs` exactly as Design.
2. `map-nesting-error.ts` — `nestingErrorPresentation` (`satisfies Record<NestingErrorCode, …>`).
3. `validators/nesting-run-validators.ts` — `runNestingSchema`, `jobIdSchema` (cuid2 ids); export from
   `validators/index.ts`.
4. `index.ts` barrel — `createNestingService`, `NestingService`, `NestingError`, `NestingErrorCode`,
   `NestingResult`, `NestingJobView`, `SheetView`, `nestingErrorPresentation`, the run validators.

**Verify** (unit — `nesting.service.test.ts`, hand-built fakes, **no** `@/server/di`; injected `now` for
determinism)

- **Ownership:** foreign/missing project → `NOT_FOUND` (`run`/`getJob`/`listJobs`); foreign `jobId` (job
  found, project owner-check fails) → `NOT_FOUND`.
- **`NOT_READY`:** zero confirmed parts → `NOT_READY`, no job written.
- **`TOO_COMPLEX`:** `Σ quantity` over `maxParts` → `TOO_COMPLEX`, no job written.
- **`PART_TOO_LARGE`:** a part exceeding the usable sheet → a `FAILED` job persisted (`error` token,
  snapshot present, no sheets, metrics null) **and** `err(PART_TOO_LARGE)` returned; honors rotation
  (a tall part that fits rotated under `STEP_90` is **not** too large).
- **Happy path:** `DONE` job + `Sheet`s; metrics on the job; `snapshot` holds geometry **once**
  (`parts` length = distinct confirmed parts, not `Σ quantity`); `Placement`s are refs; each sheet's
  `utilization = perSheetUtilization[index]`.
- **Advance-once:** `PARTS_READY` → `advanceStatus(NESTED)` called once; already-`NESTED` re-nest → **not**
  called, no error; an `advanceStatus` failure is non-fatal (job still returned, error logged).
- **Atomic persist:** a `createMany` failure rolls back the job insert (nothing committed) → `INTERNAL`.
- **Determinism:** same parts + parameters → identical plan + metrics (independent of `now`).
- **`getJob`/`listJobs`:** `getJob` composes `{ job, sheets }`; `listJobs` is newest-first summaries
  (no sheets).
- **Presentation:** every `NestingErrorCode` has a `{ status, key }`; validators accept cuid2, reject
  empty/malformed.

**Commit** `feat(nesting): add NestingService + NestingError + run validators`

---

## Commit 3 — DI wiring + part-count cap + arch sync

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/config/env.ts` — `MAX_NESTING_PARTS` (default `5_000`), documented with the DXF caps.
2. `src/server/di.ts` — `export const nestingService = createNestingService({ … })` (Design wiring).
3. `docs/architecture-design.md` §3 — sync the `NestingService`/repository rows to the shipped surface.

**Verify**

- `pnpm typecheck` (the DI ports line up structurally — `ConfirmedPartRepository`/
  `NestingParametersService`/`ProjectService` satisfy the local ports), `lint` (boundaries: no
  cross-module import inside `modules/nesting`; only `di.ts` imports across modules), `format:check`,
  `test`, `build` all green.
- The dev server boots (`nestingService` constructs) — no runtime wiring error.

**Commit** `feat(nesting): wire NestingService into DI + part-count cap + arch sync`

---

## Edge Cases

- **Zero confirmed parts** → `NOT_READY` (no job). **Over the cap** → `TOO_COMPLEX` (no job). **Foreign
  project/job** → `NOT_FOUND` (no leak). — all guard rejections, before any write.
- **Part larger than the usable sheet** → `PART_TOO_LARGE`, a persisted `FAILED` job (audit), `err`
  returned; rotation is considered before rejecting (`STEP_90`/`FREE`).
- **Re-nest** → a **new** job every run (immutable history; no dedup/lock — the parent's explicit
  "concurrent runs = two jobs"); status advances only the first time (from `PARTS_READY`).
- **`pricePerSheet` unset** → `estimatedCost` null on the job (R2 `computeMetrics`); weight still set.
- **Degenerate (zero-area) part** → placed by bbox (R2), contributes 0 to metrics; not dropped, not
  `PART_TOO_LARGE` (unless its bbox itself exceeds the sheet).
- **`advanceStatus` fails post-commit** → non-fatal (logged); the job is the committed product.
- **Persist failure mid-tx** → full rollback, `INTERNAL`; no partial job/sheets.
- **Project deleted concurrently** → the `create` FK fails → `INTERNAL` (rolled back), no orphan.

---

## Test Requirements

### Unit

- `repositories/nesting-job.repository`, `repositories/sheet.repository`: `Json ↔ value` round-trip,
  `orderBy`, unscoped `null`, Prisma-error mapping. **(C1)**
- `services/nesting.service`: ownership→`NOT_FOUND`, `NOT_READY`, `TOO_COMPLEX`, `PART_TOO_LARGE`
  (→ `FAILED` job + `err`, rotation-aware), happy path (`DONE` + sheets + metrics + geometry-once +
  refs), advance-once (+ re-nest no-advance + non-fatal advance failure), atomic rollback, determinism,
  `getJob`/`listJobs`. **(C2)**
- `map-nesting-error`: total presentation (`satisfies`); `validators/nesting-run-validators`: cuid2
  accept, empty/malformed reject. **(C2)**

### Integration

- _Deferred to R6 / later._ Repositories are unit-tested against a stubbed `Db` (the FT-040/050
  precedent — no real-PG harness in the MVP); the service is tested with fakes.

### E2E

- _None at R3._ `nesting-auth.spec.ts` (unauth `POST`/`GET` → 401) lands in R6, after R4 adds the
  transport.

---

## Definition of Done for R3

- [x] `NestingJobRepository` (`findById`/`listByProject`/`create`) + `SheetRepository`
      (`createMany`/`listByJob`) — scoped, `Result`, no policy, no own tx, `Json ↔ value` at the
      boundary; binders exported. _(C1)_
- [x] `NestingService` (`run`/`getJob`/`listJobs`) — the only nesting-writer + workflow owner: ownership
      → `NOT_READY`/`TOO_COMPLEX`/`PART_TOO_LARGE` gating → `RunSnapshot` (geometry once) → pure
      `pack` + `computeMetrics` → **one-tx** persist (`DONE`) or a `FAILED` job (`PART_TOO_LARGE`) →
      advance-once post-commit. Upholds the metrics + lifecycle invariants (writes `DONE`/`FAILED`
      directly). _(C2)_
- [x] `NestingError` + non-enumerating `nestingErrorPresentation`; `runNestingSchema`/`jobIdSchema`
      (cuid). _(C2)_
- [x] `MAX_NESTING_PARTS` env cap; `nestingService` wired in `server/di.ts`; arch §3 synced. _(C3)_
- [x] No cross-module import inside `modules/nesting` (structural ports only; `di.ts` composes);
      DB access only via repositories; strategy/metrics stay pure. _(architecture gates)_
- [x] `pnpm typecheck`, `lint`, `format:check`, `test`, `build` pass.

**Status: R3 COMPLETE (2026-07-11).** C1: `NestingJobRepository` (`findById` unscoped / `listByProject`
createdAt-desc / `create`; `snapshot` Json↔`RunSnapshot`; write-once, no update/delete) + `SheetRepository`
(`createMany` / `listByJob` index-asc; `placements` Json↔`Placement[]`) — binders exported. C2:
`NestingService` (`run`/`getJob`/`listJobs`); `run` = owner-check → nesting-ready gate → `TOO_COMPLEX`
cap → params + parts → `RunSnapshot` (geometry once) → rotation-aware `PART_TOO_LARGE` pre-check (writes
a `FAILED` job) → pure `pack` + `computeMetrics` → one-tx `DONE` job + sheets → advance-once post-commit
(non-fatal). `NestingError` + `nestingErrorPresentation` + `runNestingSchema`/`jobIdSchema`. C3:
`MAX_NESTING_PARTS` (default 5000), `nestingService` DI singleton, arch §3 synced. Full gate green:
typecheck / lint / format:check (ours) / test (**646**, +34) / build. Commit msgs: C1 `feat(nesting): add
NestingJob + Sheet repositories` · C2 `feat(nesting): add NestingService + NestingError + run validators`
· C3 `feat(nesting): wire NestingService into DI + part-count cap + arch sync`.

> **Implementation notes:** (1) `fitsUsableSheet` replicates the R2 packer's footprint convention exactly
> (`w + gap ≤ usableW`, 90° swap when `rotationMode ≠ NONE`) so the pre-check and the packer's precondition
> never disagree. (2) `PART_TOO_LARGE` writes its `FAILED` job via the **base** `jobs.create` (one row, no
> tx); only the `DONE` path needs the tx. (3) `parameters` reuses the sibling `NestingParametersService`
> (intra-module) — its own owner-check is a harmless second resolve. (4) `run` returns `loadResult` (a
> `sheets.listByJob` re-read) so the aggregate carries the DB-generated sheet ids. (5) ids are cuid **v1**
> (`z.cuid()`, `@default(cuid())`), not cuid2.

> **Next:** R4 — `POST /api/nesting` (`{ projectId }` → `run` → job) + `GET /api/nesting/[id]` (`getJob`
> poll) + `runNestingAction` (thin action; validation-family split Option B) — auth → validate →
> `nestingService` → map the `Result` through `nestingErrorPresentation`; `runtime = "nodejs"`.
