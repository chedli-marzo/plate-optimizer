# FT-060 — Nesting Engine

**Status:** ✅ COMPLETE (2026-07-12) — R1–R6 shipped; all acceptance criteria + DoD met; full gate green
(727 unit/handler/component/page tests + 17 e2e). See per-R plan docs for detail.
**Depends on:** FT-040 (`ConfirmedPart` — the parts to nest, with geometry + quantity + rotation),
FT-050 (`NestingParameters` — sheet size + kerf/spacing/margin + rotation policy, snapshotted at run
time), FT-020 (`Project` ownership + status machine; advances `PARTS_READY → NESTED`).
**Core modules:** `modules/nesting` (extends FT-050 with the engine), `server/db`,
`app/(dashboard)/dashboard/projects/[projectId]`
**Feature branch:** `feat/ft-060-nesting-engine` (off `develop`). Each requirement branches off **this**
branch (e.g. `feat/ft-060-r1-nesting-schema`) and merges back **locally** (no per-R PR); one PR —
feature → `develop` — closes the feature (two-level flow, `CONTRIBUTING.md`).
**Last Updated:** 2026-07-12

> Turns a project's **confirmed parts** + **nesting parameters** into an **optimized sheet layout**.
> Groups the parts, snapshots the parameters, runs a **FAST rectangle (bounding-box) packing**
> strategy, generates placements across one or more sheets, computes metrics (utilization, waste,
> sheets required, weight, cost), and persists the result as an **immutable `NestingJob` + its
> `Sheet`s**. The job is the single record downstream features read: **FT-070** visualizes it,
> **FT-080** reports on it. Re-nesting never mutates a past job — it creates a new one.
> See `docs/features/main.md` FT-060, `docs/architecture-design.md` §2 (`NestingJob`/`Sheet`), §3
> (`NestingService` + strategies), §6 (risk R2 sync-nesting), §18 (worker offload).

---

## Pipeline & Invariants

```text
ConfirmedPart[] ─┐
                 ├─▶ snapshot ─▶ group ─▶ strategy (FAST) ─▶ placements ─▶ sheets ─▶ metrics ─▶ NestingJob (immutable)
NestingParameters┘  (params+parts)        (bbox pack)                                            ├── Sheet[]
                                                                                                 └── metrics
```

The stub's invariants, made load-bearing:

- **`NestingJob` is an immutable result.** A run writes a job + its sheets once, in one transaction.
  Any change to parts or parameters produces a **new** job — never an in-place edit (main.md: "any
  change … creates a new result"). Downstream (FT-070/080) consumes only this object.
- **The job snapshots its inputs.** `NestingJob.snapshot` (a structured, versioned `RunSnapshot`) is a
  **copy** of the project's `NestingParameters` at run time (FT-050's snapshot boundary) **plus** the
  part geometry **as it was** (stored once, on the job) **plus** the `algorithmVersion` + ordering that
  produced the layout. So a job stays reproducible, renderable, and explainable even after the user
  edits parameters/parts or the engine changes.
- **Nesting consumes `ConfirmedPart` exclusively** (never `DetectedPart`) — the FT-040 invariant. Each
  confirmed part's `quantity` expands to that many placements.
- **A run requires the project to be nesting-ready:** status `PARTS_READY` (⇒ ≥ 1 `ConfirmedPart`).
  Zero confirmed parts → `NOT_READY`. Parameters are always resolvable (FT-050 `getForProject` returns
  defaults when unsaved), so there is **no** "parameters missing" error — a run just uses the saved
  values or the defaults.
- **First successful job advances the project `PARTS_READY → NESTED`** via
  `ProjectService.advanceStatus` (the only status writer, FT-020) — advance-once-if-in-expected-state
  (the FT-040 confirm precedent). A later job does not error and does not re-advance.
- **Deterministic:** the same confirmed parts + the same parameters produce the **same** job (stable
  part ordering + a deterministic packer) — required for reproducibility and snapshot tests.
- **FAST is bounding-box packing.** The MVP strategy packs each part's stored `boundingBox`, not its
  polygon — it ignores concavity by design (that is ACCURATE's job, deferred). The polygon is still
  carried into the placement for rendering (FT-070) and used for **true-area** metrics.

---

## Execution Model — synchronous, persisted as a job (locked)

**A run computes synchronously in the request and is persisted as a `NestingJob`** (mirrors FT-040's
sync-on-demand `ParseService`; the arch's `NestingJob` + poll endpoint shape):

- `POST /api/nesting` (`{ projectId }`) → owner-check → snapshot params + parts → run the FAST
  strategy → compute metrics → **one transaction**: insert `NestingJob` (`DONE`) + its `Sheet`s + set
  metrics, then advance the project status. Returns the job.
- `GET /api/nesting/[id]` → poll the job (in the MVP it is already `DONE`; the endpoint exists so the
  future worker path is a drop-in).
- **`NestingService` is invocation-agnostic** (the FT-040 rule): whether it runs in-request (MVP) or
  from an **Inngest** worker (ADR-008; arch §18 — the ACCURATE/large-job path) is the caller's
  concern. `NestingJob.status` (`PENDING/RUNNING/DONE/FAILED`) already models the async lifecycle, so
  moving heavy runs to a worker later is additive — no change to the algorithm or the persistence.
- **Bounded work** (risk R2 — sync nesting can exceed the serverless timeout): a typed **part-count
  cap** (env) rejects an oversized job with `TOO_COMPLEX` **before** packing, keeping FAST inside the
  time budget. File/part sizes are already bounded upstream (FT-030/040).

---

## Security Model & Policies

Same posture as FT-040/050, applied to compute.

- **Ownership is transitive through the project.** Every run / poll first resolves the project through
  `ProjectService` (owner-scoped → `NOT_FOUND` on foreign/missing). `NestingJob`/`Sheet` have no owner
  column; repos are project/job-scoped.
- **Never trust client geometry or identity.** `userId` from the session; only `projectId` (run) /
  `jobId` (poll) come from the client, validated + ownership-checked. The parts + parameters are read
  **server-side** from the DB — the client never supplies geometry, sheet size, or placements.
- **Bound the work** — the part-count cap (above) is both a DoS guard and a timeout guard; a run that
  would exceed it fails fast with `TOO_COMPLEX`, never hangs the request.
- **No internal detail leaks.** `NestingError` maps to a status + i18n key via a single
  non-enumerating presentation map (the FT-020/040/050 pattern); `cause` is logged, never returned.
- **Rate limiting deferred but flagged** — nesting is the compute-heaviest endpoint; a strong
  candidate for the first shared limiter alongside `/api/parts`.

---

## Domain Model

### `NestingJob` — the immutable result (one row per run)

`modules/nesting`. Cascade-child of `Project`. Ids `cuid` (project convention; supersedes the arch's
`uuid` sketch, matching FT-040/050).

| field             | type (Prisma)                                              | notes                                                                                                                                                                                                       |
| ----------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | `String @default(cuid())`                                  |                                                                                                                                                                                                             |
| `projectId`       | FK → `Project`, `onDelete: Cascade`                        | indexed `(projectId, createdAt DESC)` — newest-first list                                                                                                                                                   |
| `createdByUserId` | FK → `user`                                                | **the actor who triggered the run** (audit / history) — the session user; may differ from the project owner once teams land (FT-100+). `onDelete: SetNull` (keep the job if the user is removed) → nullable |
| `mode`            | enum `NestingMode` (`FAST`)                                | only `FAST` in the MVP; `ACCURATE`/`AI` added when the strategy lands                                                                                                                                       |
| `status`          | enum `NestingJobStatus` (`PENDING\|RUNNING\|DONE\|FAILED`) | see the lifecycle invariant below                                                                                                                                                                           |
| `snapshot`        | `Json`                                                     | structured, versioned **`RunSnapshot`** (see below) — parameters + strategy + algorithmVersion + generatedAt + ordering + the part **geometry (once)**                                                      |
| `utilization`     | `Float?`                                                   | 0–1, used part area / total sheet area                                                                                                                                                                      |
| `wastePercent`    | `Float?`                                                   | `(1 − utilization) × 100`                                                                                                                                                                                   |
| `sheetsRequired`  | `Int?`                                                     | number of `Sheet`s produced                                                                                                                                                                                 |
| `estimatedWeight` | `Float?`                                                   | kg — Σ(part polygon area × sheetThickness × density)                                                                                                                                                        |
| `estimatedCost`   | `Float?`                                                   | `sheetsRequired × pricePerSheet` (null when no price)                                                                                                                                                       |
| `error`           | `String?`                                                  | user-safe `NestingError` code token (FAILED only)                                                                                                                                                           |
| `createdAt`       | `DateTime @default(now())`                                 |                                                                                                                                                                                                             |

- **Metrics invariant (documented, not just nullable):** **`DONE` ⇒ `utilization`/`wastePercent`/
  `sheetsRequired`/`estimatedWeight` are always populated** (`estimatedCost` is populated **iff**
  `pricePerSheet` was set, else null); **`FAILED` ⇒ all metrics null** + `error` set. The columns are
  Prisma-nullable only because one enum covers both outcomes — the invariant is the contract the
  service upholds and the repo view narrows on read.
- **Lifecycle invariant:** the **sync MVP writes `DONE` or `FAILED` directly** — `PENDING`/`RUNNING`
  are **reserved for the future async (Inngest) path** and never occur in the MVP. Making this explicit
  so no one treats a missing intermediate state as a bug.

### `RunSnapshot` — the structured, versioned snapshot (`snapshot` Json)

Not a bare params copy — a self-describing record of **everything that determined this layout**, so an
old job stays explainable/reproducible after the engine changes:

```ts
interface RunSnapshot {
  readonly version: 1 // the Json contract version (governs snapshot + placement shapes)
  readonly algorithmVersion: string // e.g. "fast-v1" — pins the exact packer; BUMP when packing output changes
  readonly strategy: "FAST" // which NestingStrategy ran (ACCURATE / AI later)
  readonly generatedAt: string // ISO — when the plan was computed (may differ from enqueue in async)
  readonly parameters: NestingParametersValues // the FT-050 parameters, copied at run time
  readonly ordering: "bboxAreaDesc" // the deterministic part-ordering rule applied (see Determinism)
  readonly parts: SnapshotPart[] // geometry stored ONCE per confirmed part — NOT per placement
}

interface SnapshotPart {
  readonly partId: string // ConfirmedPart id — placements reference this
  readonly polygon: Polygon // mm, part-local (FT-040 contract)
  readonly boundingBox: BoundingBox // mm
  readonly quantity: number // how many placements this part expands to
  readonly rotation: number // the part's own confirmed rotation (FT-040), degrees
}
```

- **Geometry lives once, on the job — not on every placement.** Placements are lightweight refs
  (`partId`), so a high-quantity run (a part with `quantity: 500` → 500 placements) doesn't duplicate
  the polygon 500×. Jobs stay small; immutability + renderability are preserved (FT-070 joins
  `placement.partId → snapshot.parts[]`). _(Trade-off vs the simpler per-placement geometry: one
  indirection at render time, in exchange for O(distinct parts) storage instead of O(placements).)_
- **`algorithmVersion` keeps history explainable.** `mode: "FAST"` alone doesn't identify the packer;
  when packing improves in six months, new jobs get `"fast-v2"` while old jobs keep `"fast-v1"` — same
  `mode`, different, **recorded** algorithm, so a past layout is never silently "wrong".
- **Versioned + extensible.** `version` gates the whole contract; future fields (a packing `seed`,
  `tolerances`, a heuristic name) slot into `RunSnapshot`/`SnapshotPart` behind a bumped `version`,
  no migration (the FT-040 `Json`-envelope discipline).

### `Sheet` — one row per produced sheet

Cascade-child of `NestingJob`.

| field          | type                       | notes                                 |
| -------------- | -------------------------- | ------------------------------------- |
| `id`           | `String @default(cuid())`  |                                       |
| `nestingJobId` | FK → `NestingJob`, Cascade | indexed `(nestingJobId, index)`       |
| `index`        | `Int`                      | sheet number (0-based, stable order)  |
| `placements`   | `Json`                     | `Placement[]` — **refs**, no geometry |
| `utilization`  | `Float`                    | this sheet's used-area ratio          |

```ts
interface Placement {
  readonly partId: string // → RunSnapshot.parts[].partId (geometry is looked up there, not stored here)
  readonly x: number // mm — sheet-space origin of the part-local frame
  readonly y: number // mm
  readonly rotation: number // degrees applied by the packer (see "Rotation" below)
}
```

- **`placements` is `Json`** (the arch decision — read/written as a whole result, never queried
  per-placement; a row-per-placement table adds N+1 for no benefit; revisit at V4 analytics). It holds
  **refs only** — `{ partId, x, y, rotation }`; geometry is on the job snapshot. Re-typed at the repo
  boundary (Json↔value), the FT-040 pattern. The shared `RunSnapshot.version` governs the placement
  shape too (one version per job).
- **Placement invariant:** every `placement.partId` exists in `snapshot.parts` (the renderer/reporter
  can always resolve its geometry).
- **Rotation:** stored in **degrees**. FAST produces **`0` or `90`** only (bbox swap); `FREE` /
  `ACCURATE` may produce **any float** later. The stored `polygon` (on the snapshot) is part-local and
  un-rotated; the renderer applies `x, y, rotation` — no baked-in transform (inspectable,
  re-transformable).
- **`NestingResult` is not a table** — it is the **aggregate** `NestingJob` + its `Sheet`s + metrics
  (main.md's "core domain object"). The service returns it as a composed view; immutability is the
  one-row-per-run rule, not a lock column.

### Geometry contract (reused from FT-040)

`Point{x,y}`, `Polygon` (CCW outer ring, first vertex not repeated), `BoundingBox` — **mm**,
identical to the FT-040 contract. Part geometry is snapshotted **once** on the job (`RunSnapshot.parts`,
part-local, un-rotated); a `Placement` just references it by `partId` and carries the sheet-space
`x,y` + `rotation`. The renderer (FT-070) resolves the geometry from the job snapshot and applies
`x,y,rotation` — no baked-in transform (inspectable + re-transformable).

### `NestingError`

`NOT_FOUND` (404 — foreign/missing project or job) · `NOT_READY` (409 — project not `PARTS_READY` /
no confirmed parts) · `MIXED_MATERIAL_THICKNESS` (422 — confirmed parts span > 1 `(material, thickness)`
group, physically uncuttable; FT-130, no job persisted, enumerated groups on the error) ·
`PART_TOO_LARGE` (422 — a part's bbox exceeds the usable sheet, run can't complete) · `TOO_COMPLEX`
(413 — part count over the cap) · `QUOTA_EXCEEDED` (403 — monthly run quota, FT-100) · `INTERNAL` (500).
Single non-enumerating presentation map (status + i18n key), the FT-020/040/050 pattern. (No "no
parameters" code — parameters always resolve to defaults.)

---

## Packing Strategy (locked)

**Strategy pattern** (arch §3): a `NestingStrategy` interface with the MVP `RectanglePackingStrategy`;
`PolygonNestingStrategy` (ACCURATE / NFP) — and a future AI strategy — are additive implementations
behind the same interface (`FAST`/`ACCURATE`/`AI` are all packing strategies; the interface is named
for the role, not the MVP mode). `PolygonNestingStrategy` ships as a **stub/deferred** impl.

```ts
// The immutable input to any strategy — everything the packer needs, nothing it doesn't.
interface NestingInput {
  readonly parts: readonly NestingInputPart[] // expanded per quantity? NO — carries qty; the packer expands
  readonly parameters: NestingParametersValues // sheet size, kerf, spacing, margin, rotationMode
  readonly sheet: { readonly width: number; readonly height: number } // usable size derived once (mm)
  readonly algorithmVersion: string // pins the packer; echoed into RunSnapshot
}
interface NestingInputPart {
  readonly partId: string
  readonly boundingBox: BoundingBox // what FAST packs
  readonly polygon: Polygon // carried through for metrics + the snapshot (not used by bbox packing)
  readonly quantity: number
}

interface NestingStrategy {
  // Pure: NestingInput → a placement plan. No I/O, no Prisma, no clock, no RNG.
  pack(input: NestingInput): NestingPlan
}
```

`NestingInput` is **immutable** (all `readonly`); the strategy never mutates it and returns a fresh
`NestingPlan`. Assembling `NestingInput` (reading parts/params, deriving the usable sheet) is
`NestingService`'s job — the strategy is pure geometry.

### Determinism — the exact ordering rule (not "stable" hand-wave)

Determinism comes from a **documented ordering**, applied before packing:

1. **Expand** each part to `quantity` placements.
2. **Sort** by **bounding-box area descending** (largest first — the standard first-fit-decreasing
   basis for good packing), **tie-break by `partId`** (UTF-16 code-unit order, the FT-040 handle
   comparator — never `localeCompare`, which drifts by ICU/locale), then by the **expansion index**
   (0..qty-1) so a part's own copies keep a fixed order.
3. **No RNG.** The packer is deterministic; if a future heuristic needs randomness, the **seed is
   fixed and recorded in `RunSnapshot`** (never `Math.random()` — which is also banned in this repo).

`RunSnapshot.ordering: "bboxAreaDesc"` records which rule ran, so a re-run — or a future rule change —
stays explainable. Same parts + same parameters + same `algorithmVersion` ⇒ byte-identical plan.

- **`RectanglePackingStrategy` — bounding-box MaxRects / skyline bottom-left.** Packs each part's
  stored `boundingBox` into a maintained free-rectangle set (MaxRects) or a skyline, best-fit,
  bottom-left — better utilization than a plain shelf, behind the same interface (a shelf packer could
  swap in later with no caller change). Honors **kerf + min spacing** (inflate each bbox by the
  spacing/kerf allowance) and **edge margin** (inset the usable sheet rect). **`rotationMode`:** `NONE`
  → fixed orientation; `STEP_90` → the packer may swap a bbox's width/height (90°); `FREE` → treated
  as `STEP_90` for bbox packing in the MVP (arbitrary-angle bbox rotation buys little for rectangles
  and lands with ACCURATE).
- **Multiple sheets:** parts that don't fit the current sheet open a **new sheet** (same size), up to
  the part-count-bounded run. Overflow is expected, not an error.
- **Pure + deterministic:** `pack` is I/O-free and returns a `NestingPlan` value object
  (`{ sheets: PlannedSheet[], metrics }`); stable input order → identical output. `NestingService`
  persists the plan (the only writer) — the FT-040 pure-core / impure-service split.

---

## Metrics (P3 / P3b resolved in the PRD)

Computed from the plan + the snapshotted parameters (a pure `computeMetrics`, or a `MetricsService`):

- **Utilization** = Σ(part **polygon** area) / (sheetsRequired × sheet area). Uses **true polygon
  area** (shoelace) — the honest material-usage number — even though packing used the bbox. Per-sheet
  `utilization` likewise.
- **Waste %** = `(1 − utilization) × 100`.
- **Sheets required** = number of sheets the packer produced.
- **Estimated weight (kg)** = Σ(part polygon area mm² × `sheetThickness` mm × `materialDensity`
  kg/m³) with the **mm³ → m³** conversion (÷ 1e9) — FT-050's density is kg/m³ (P3b); thickness +
  density come from the snapshotted parameters.
- **Estimated cost** = `sheetsRequired × pricePerSheet` (P3); **null** when `pricePerSheet` is unset
  (FT-070 shows "cost not computed").

---

## Requirements

### R1 — Schema + migration (`NestingJob` + `Sheet`)

- Add `NestingJob` (incl. `createdByUserId` FK → `user` `onDelete: SetNull`, `snapshot Json`) + `Sheet`
  - `NestingMode` (`FAST`) + `NestingJobStatus` enums to `prisma/schema/` (extend `nesting.prisma`):
    fields per Domain Model; cascade parents; indexes `(projectId, createdAt DESC)` +
    `(nestingJobId, index)`; back-relations on `Project`/`NestingJob`/`user`.
- Type-only barrel re-exports (`@/server/db`). Generate + apply the migration to Neon (a live query
  returns). Update `architecture-design.md` §2 (cuid ids, `snapshot` = structured `RunSnapshot`,
  geometry-once-on-job, `placements` = refs, metrics/lifecycle invariants).

### R2 — Pure strategy + metrics (returns `NestingPlan`)

- `NestingStrategy` interface + immutable `NestingInput` + `RectanglePackingStrategy` (bbox
  MaxRects/skyline-BL; kerf/spacing/margin; `rotationMode`; the **documented ordering rule**) —
  **pure**, no Prisma/clock/RNG. `PolygonNestingStrategy` stub (throws/deferred).
- `computeMetrics(plan, params)` — utilization/waste/weight/cost (true polygon area; mm³→m³). Pure.
- `NestingInput`/`NestingPlan`/`PlannedSheet`/`Placement` value objects (geometry from FT-040) +
  `RunSnapshot`/`SnapshotPart` types (incl. `version` + `algorithmVersion` = `"fast-v1"`). Pure,
  deterministic, unit-tested with fixtures (snapshot + determinism: same input+algorithmVersion →
  byte-identical plan). Grep-forbidden: Prisma, di, env, `Date.now`/`Math.random`.

### R3 — Repositories + `NestingService` + DI

- `NestingJobRepository` + `SheetRepository` (project/job-scoped, `Result`, no policy, no own tx;
  Json↔value). `listByProject` newest-first; `findByIdInProject` (ownership join).
- `NestingService` (the only nesting-writer + workflow owner): `run(userId, projectId)` — owner-check
  → require `PARTS_READY`/parts (`NOT_READY`) → part-count cap (`TOO_COMPLEX`) → read confirmed parts
  - `NestingParameters` → **assemble `RunSnapshot`** (parameters + `strategy`/`algorithmVersion`/
    `generatedAt`/`ordering` + geometry **once** per part) → strategy.pack → computeMetrics → **one tx**:
    insert job (`DONE`, `createdByUserId = session user`, `snapshot`) + sheets (placement **refs**) +
    metrics → advance status; on `PART_TOO_LARGE` → job `FAILED` + `error` (no sheets, metrics null).
    `getJob(userId, jobId)` / `listJobs(userId, projectId)`. Invocation-agnostic. Upholds the metrics +
    lifecycle invariants (writes `DONE`/`FAILED` directly).
- `NestingError` + presentation map + validators (`projectId`/`jobId` cuid). DI wiring (inject repos +
  `ProjectService` + strategy + `NestingParametersService` read + env caps).

### R4 — API route + Server Action

- `POST /api/nesting` (`{ projectId }` → run → job) + `GET /api/nesting/[id]` (poll). Server Action
  `runNestingAction({ projectId })` for the dashboard (thin adapter; validation-family split, Option
  B). Auth → validate → service → map `Result`. `runtime = "nodejs"`.

### R5 — Trigger UI + job status (project detail)

- On `[projectId]`: a **Nest** control (disabled unless `PARTS_READY`), a run-pending state, and a
  **latest-job summary** (status, sheets, utilization, waste, weight, cost, or the `FAILED` reason).
  **Full sheet-layout SVG visualization is FT-070** — R5 is the trigger + metrics summary only. i18n
  (`en`/`fr`), dark mode, responsive, actions as props (ADR-012).

### R6 — Tests + wrap-up

- **Unit:** strategy (packing correctness, spacing/margin, rotation swap, multi-sheet, determinism),
  metrics (area/weight/cost math), service (ownership→404, `NOT_READY`, `TOO_COMPLEX`,
  `PART_TOO_LARGE`→FAILED, atomic persist + rollback, advance-once). **Handler:** route + action
  matrices. **E2E:** `nesting-auth.spec.ts` (unauth `POST`/`GET` → JSON 401). Real-PG integration
  deferred (no harness — the FT-040/050 precedent).

---

## Acceptance Criteria

- [x] Running nesting on a `PARTS_READY` project produces a persisted `NestingJob` (`DONE`) with ≥ 1
      `Sheet`, placements (`x,y,rotation` + geometry), and metrics (utilization, waste, sheets,
      weight, cost).
- [x] Parts overflow onto **multiple sheets** when they don't fit one; each sheet has its own
      utilization.
- [x] The run **snapshots** parameters + part geometry — editing parameters/parts afterward does not
      change the job; **re-nesting creates a new job**, never mutates a past one.
- [x] `quantity` is respected (a part with qty N places N times); `rotationMode` is honored (fixed /
      90° swap).
- [x] First successful job advances the project `PARTS_READY → NESTED`; a later job does not error.
- [x] Zero confirmed parts → `NOT_READY`; a part larger than the usable sheet → `PART_TOO_LARGE`
      (job `FAILED`, user-safe reason); over the part cap → `TOO_COMPLEX`, no hang.
- [x] Ownership enforced through the project (foreign `projectId`/`jobId` → 404, no leak); the client
      supplies no geometry.
- [x] Same parts + parameters → identical job (deterministic). Migration applied; arch §2/§3 updated.
- [x] All FT-000 gates pass (typecheck, lint, format, test, e2e, build).

---

## Edge Cases

- **No confirmed parts** → `NOT_READY` (nothing to nest).
- **A part bigger than the usable sheet** (bbox > sheet − 2×margin) → `PART_TOO_LARGE`, job `FAILED`,
  no partial sheets (fail fast, honest reason). _(Alternative — a partial result with an unplaced
  list — deferred; MVP fails the run.)_
- **Very many parts / high quantities** → `TOO_COMPLEX` before packing (part-count cap).
- **`pricePerSheet` unset** → `estimatedCost` null (FT-070 renders "not computed"); weight still
  computes (density has a default).
- **Re-nest after edits** → a new `NestingJob`; the old one is untouched (immutable history).
- **Project deleted** → cascade removes its jobs (→ their sheets).
- **Degenerate part geometry** (zero area — an FT-040 `DEGENERATE` that still confirmed) → area 0
  contributes nothing to utilization/weight; still placed by bbox (or skipped if bbox is empty —
  flagged for R2).
- **Concurrent runs** → each creates an independent job. **Explicitly by design: no deduplication, no
  cancellation, no singleton lock** — two runs simply produce two jobs (immutable history is the
  point). The status advance is idempotent (advance-once-if-`PARTS_READY`). Unlike parse, nothing
  shared is mutated, so no lock is needed — recorded so no one later "optimizes" this into a
  singleton/dedup that would silently drop a legitimate re-run.

---

## Build Order

1. R1 — `NestingJob` + `Sheet` schema + migration (+ arch §2).
2. R2 — pure `RectanglePackingStrategy` + `computeMetrics` → `NestingPlan`.
3. R3 — repositories + `NestingService` (run/get/list, snapshot, atomic persist, advance) + DI.
4. R4 — `POST /api/nesting` + `GET /api/nesting/[id]` + `runNestingAction`.
5. R5 — trigger UI + latest-job metrics summary (viz is FT-070).
6. R6 — tests (unit / handler / e2e auth) + acceptance/DoD sweep.

---

## Exit Criteria

A `PARTS_READY` project reliably produces a persisted, immutable `NestingJob` — parts packed across
one or more sheets with placements + metrics, parameters + geometry snapshotted, the project advanced
to `NESTED`, deterministic and ownership-enforced — **ready for FT-070 to visualize it and FT-080 to
report on it.**

---

## Definition of Done

Follows `docs/definition-of-done.md`:

- [x] TypeScript strict (no `any`); ESLint incl. layer boundaries + no raw `process.env`/`console`
- [x] Responsive trigger UI + job summary; dark mode; i18n `en`/`fr`, no hardcoded strings
- [x] Meaningful, non-enumerating errors; user-safe `error` token; no `cause` leak
- [x] Loading (run pending) / empty (never nested) / error (`FAILED` reason) states
- [x] Tests — unit + handler + e2e per `Test Requirements`
- [x] Docs updated — this file, per-R plan docs, architecture-design §2/§3

### Architecture gates

- [x] No business logic in UI/routes; strategy + metrics **pure** (return `NestingPlan`); only
      `NestingService` writes jobs/sheets via repos
- [x] Data access only via repositories (ADR-012); DB library only behind Prisma (`server/db`)
- [x] Ownership via `ProjectService`; project status only via `advanceStatus`; `NestingJob` immutable
      (one row per run, snapshotted); REST canonical, action thin

---

## Out of Scope (MVP non-goals)

Polygon / true-shape (NFP) nesting — `ACCURATE` (a later FT; the strategy seam is present); arbitrary-
angle rotation in FAST; holes/nesting parts inside part holes; background/queued execution (Inngest
seam only — sync MVP, `NestingJobStatus` reserves the states); manual placement editing; per-plan job
quotas (→ FT-100); the sheet-layout **visualization** (→ FT-070) and **PDF report** (→ FT-080);
grouping by material/thickness into separate jobs (MVP nests one project's confirmed parts as one set).

## Future (intentional extension points)

The `NestingStrategy` seam makes `ACCURATE`/NFP additive; the invocation-agnostic `NestingService` +
`NestingJobStatus` make the Inngest worker offload (arch §18) a drop-in for heavy jobs; the immutable
one-row-per-run model gives free result history; `placements` as `Json` can gain a row-per-placement
table if V4 per-part analytics need it.

---

## Open Decisions (resolved 2026-07-10, via AskUserQuestion)

- **Execution model** — **synchronous, persisted as a `NestingJob`** (invocation-agnostic; poll
  endpoint present; part-count cap keeps FAST in the timeout; Inngest worker additive later for
  ACCURATE). Chosen over async-via-Inngest-now (more infra than the MVP needs). ✅
- **MVP strategy** — **FAST only (rectangle / bounding-box)**; `PolygonNestingStrategy` (ACCURATE /
  NFP) deferred behind the strategy interface. Chosen over shipping both (NFP is a large, separate
  algorithm project). ✅
- **FAST packing** — **bounding-box MaxRects / skyline bottom-left** (higher utilization than a shelf,
  same interface). Ignores concavity (ACCURATE's job); honors kerf/spacing/margin + `rotationMode`
  (90° swap). ✅
- **Data model** — **`NestingJob` + `Sheet`** (two tables, `placements` as `Json`); `NestingResult` is
  the aggregate view, not a table; immutability = one row per run. cuid ids (project convention). ✅
- **Metrics** — utilization/weight use **true polygon area** (packing uses bbox); weight =
  area×thickness×density (mm³→m³, kg/m³); cost = sheets×pricePerSheet (null when unpriced). ✅
- **Status** — first successful job advances `PARTS_READY → NESTED` (advance-once); running nesting is
  the only trigger. ✅
- **Part too large** — a part exceeding the usable sheet fails the run (`PART_TOO_LARGE`, job
  `FAILED`), no partial result in the MVP. ✅ _(push-back-able: partial + unplaced list later)_

### Review round (2026-07-10, user 12-point review — applied)

- **Audit: `createdByUserId` on `NestingJob`** — record the actor who triggered the run (job history:
  "who ran/reran nesting"), the session user; `onDelete: SetNull` (keep the job). Forward-looking for
  teams (FT-100+), cheap now. ✅
- **`algorithmVersion` (e.g. `"fast-v1"`)** in the snapshot — `mode: FAST` doesn't identify the packer;
  bumping it when packing output changes keeps **old jobs explainable/reproducible**. ✅
- **Structured, versioned `RunSnapshot`** replaces a bare `params Json` — `{ version, algorithmVersion,
strategy, generatedAt, parameters, ordering, parts[] }`; scales to future seed/tolerances/heuristic
  without a migration. ✅
- **Geometry snapshotted once on the job, not per placement** — `RunSnapshot.parts[]` holds geometry;
  `Placement` is a `{ partId, x, y, rotation }` ref. Keeps high-quantity jobs small (O(distinct parts),
  not O(placements)) while preserving immutability/renderability. ✅
- **Placement/snapshot versioning** — `RunSnapshot.version` governs both `Json` contracts; new fields
  (rotationOrigin, flip, mirror, layer) slot in behind a bumped version. ✅
- **Rotation documented** — degrees; FAST = `0`/`90`; `FREE`/`ACCURATE` = any float later. ✅
- **Determinism = a documented ordering rule** — expand qty → sort bbox-area desc → tie-break `partId`
  (code-unit) → expansion index; no RNG (seed fixed + recorded if ever needed). Recorded as
  `ordering: "bboxAreaDesc"`. ✅
- **Concurrent runs** — **no dedup, no cancellation, no singleton lock** (explicit) — two runs = two
  jobs; immutable history is the point. ✅
- **Lifecycle invariant** — sync MVP writes `DONE`/`FAILED` **directly**; `PENDING`/`RUNNING` reserved
  for the async worker. ✅
- **Metrics invariant** — `DONE` ⇒ metrics populated (cost null iff unpriced); `FAILED` ⇒ metrics
  null. Documented, not just Prisma-nullable. ✅
- **Immutable `NestingInput`** — `{ parts, parameters, sheet, algorithmVersion }`, all `readonly`; the
  strategy is pure geometry, the service assembles the input. ✅
- **Naming** — the section is **Packing Strategy** (`FAST`/`ACCURATE`/`AI` are all packing strategies);
  the impl stays `RectanglePackingStrategy` (role-named, not `FAST`-tied). ✅

---

## Related

- `docs/features/main.md` — FT-060, FT-070 (visualizes the job), FT-080 (reports on it)
- `docs/features/05-sheet-constraints/05-sheet-constraints.md` — `NestingParameters` (snapshotted here)
- `docs/features/04-dxf-parsing/04-dxf-parsing.md` — `ConfirmedPart` + the geometry contract
- `docs/features/02-projects/02-projects.md` — ownership, `advanceStatus`, `PARTS_READY → NESTED`
- `docs/architecture-design.md` §2 (`NestingJob`/`Sheet`), §3 (`NestingService` + strategies), §6
  (risk R2), §18 (worker offload), §21 (future AI optimization)
- ADR-012 (data-access / boundaries), ADR-008 (Inngest — the future worker), ADR-005 (Neon)
