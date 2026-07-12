# FT-060 · R2 — Pure Packing Strategy + Metrics (→ `NestingPlan`)

**Parent:** [06-nesting-engine.md](06-nesting-engine.md) → Requirement R2
**Depends on:** R1 (the `NestingJob`/`Sheet` schema + `RunSnapshot`/`Placement` shapes this produces),
FT-040 · R3 (the `Point`/`Polygon`/`BoundingBox` geometry contract + shoelace `signedArea` — relocated
to `shared` in C1), FT-050 · R2 (`NestingParametersValues` + `DEFAULT_NESTING_PARAMETERS`).
**Goal:** the **pure geometry core** of the engine — a `NestingStrategy` interface, the immutable
`NestingInput`, the MVP `RectanglePackingStrategy` (bbox MaxRects / skyline bottom-left), the
deterministic ordering rule, a `PolygonNestingStrategy` stub, and a pure `computeMetrics` — all
returning value objects with **no Prisma, no DI, no env, no clock, no RNG**. R3 assembles the input +
persists; this round only computes.

> **Branch:** `feat/ft-060-r2-strategy-and-metrics` — off the **feature branch**
> `feat/ft-060-nesting-engine` (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged
> **locally** into the feature branch when done (no per-R PR). Each section is **one commit**.
>
> **Commit messages:**
> C1 `refactor(geometry): relocate geometry contract to shared/utils/geometry + add polygonArea` ·
> C2 `feat(nesting): add pure RectanglePackingStrategy + strategy value objects` ·
> C3 `feat(nesting): add computeMetrics + strategy/metrics unit tests`

---

## Design

### Why a pure core (the FT-040 split, applied to compute)

The parent locks a **pure-core / impure-service** split: the strategy + metrics are total, referentially
transparent functions of their inputs; `NestingService` (R3) does all I/O — reads parts/parameters,
assembles the snapshot, persists, advances status. Benefits: the packer is unit-testable with plain
fixtures (no DB), byte-for-byte deterministic (snapshot tests), and swappable behind the interface
(`ACCURATE`/NFP, a future AI packer) without touching callers. This round ships **only** the pure layer.

### C1 first: the geometry contract moves to its arch-prescribed home (`shared`)

`architecture-design.md` §1 says the `Part` polygon math "lives in `shared/utils/geometry/`, not in any
single module" — but FT-040 shipped it inside `modules/parts/domain/geometry.ts`. nesting is the **first
cross-module consumer**, and the ESLint `boundaries/dependencies` rule forbids `modules/nesting`
importing `modules/parts` (even type-only). Rather than duplicate the contract or widen the boundary,
**C1 relocates the contract to `shared/utils/geometry/` (the arch home) and has `modules/parts`
re-export it** — zero churn in the 8 parts files, single source of truth, and nesting imports from
`shared` (allowed by the boundary graph: `shared` is a leaf every module may depend on).

- **Move** `Point` / `Polygon` / `BoundingBox` (types) into `src/shared/utils/geometry/index.ts`.
- **Add** `polygonArea(polygon: Polygon): number` there — the **absolute** shoelace area (`|signedArea|`)
  used by metrics (true material area). Distinct from parts' `signedArea` (which keeps its **sign** for
  winding/CCW normalization and stays in `modules/parts/detection/geometry-ops.ts` — a detection
  concern). `polygonArea` is the shared, sign-free area helper both features can use.
- **Re-export** from `modules/parts/domain/geometry.ts`:
  `export type { Point, Polygon, BoundingBox } from "@/shared/utils/geometry"` — so
  `@/modules/parts` and every internal `domain/geometry` import path keeps resolving unchanged.
- Behavior-preserving relocation (the CLAUDE.md refactor rule): no logic change, gates stay green.

> **Scope note:** this touches `modules/parts` from the nesting branch, but it is a _prerequisite
> relocation_ (aligning code with arch §1), not an unrelated feature — the honest place to fix the
> drift is the moment the second consumer arrives.

### The value objects (C2) — immutable, geometry-typed

All under `src/modules/nesting/domain/` (types) + `strategy/` (behavior). Mirrors the parent § Packing
Strategy exactly:

```ts
// domain/nesting-plan.ts — the pure contract between service and strategy
import type { BoundingBox, Polygon } from "@/shared/utils/geometry"
import type { NestingParametersValues } from "@/modules/nesting/constants/default-nesting-parameters"

export interface NestingInputPart {
  readonly partId: string
  readonly boundingBox: BoundingBox // what FAST packs
  readonly polygon: Polygon // carried for metrics + snapshot (bbox packing ignores it)
  readonly quantity: number // ≥ 1; the packer expands
}

export interface NestingInput {
  readonly parts: readonly NestingInputPart[]
  readonly parameters: NestingParametersValues // sheet size, kerf, spacing, margin, rotationMode
  readonly sheet: { readonly width: number; readonly height: number } // USABLE size (already inset by edgeMargin), mm
  readonly algorithmVersion: string // pins the packer; echoed into RunSnapshot
}

export interface Placement {
  readonly partId: string // → SnapshotPart.partId (geometry looked up there)
  readonly x: number // mm — sheet-space origin of the part-local frame (includes edgeMargin offset)
  readonly y: number // mm
  readonly rotation: number // degrees applied by the packer — FAST: 0 | 90
}

export interface PlannedSheet {
  readonly index: number // 0-based, stable
  readonly placements: readonly Placement[]
}

export interface NestingPlan {
  readonly sheets: readonly PlannedSheet[] // placement only — NO metrics (computeMetrics is a separate pure step)
}

export interface NestingStrategy {
  pack(input: NestingInput): NestingPlan // pure: no I/O, no Prisma, no clock, no RNG
}
```

**Refinement of the parent sketch:** the parent wrote `NestingPlan = { sheets, metrics }`. We keep the
strategy **placement-only** (`{ sheets }`) and compute metrics in a **separate** pure `computeMetrics`
(C3) — the strategy is geometry, metrics is area math; they have different inputs (metrics needs true
polygon area, the packer needs only bboxes) and different reasons to change. The service composes the
`NestingJob` from both. _(Recorded so the deviation is intentional, not an omission.)_

The `RunSnapshot` / `SnapshotPart` **types** also land here (`domain/run-snapshot.ts`) — the value
objects R1's `snapshot Json` column is re-typed to at the repo (R3) and the service assembles (R3).
Defining them in R2 keeps the pure contract in one place; nothing writes them yet.

```ts
// domain/run-snapshot.ts — the structured, versioned snapshot (typed shape of NestingJob.snapshot)
export interface SnapshotPart {
  readonly partId: string
  readonly polygon: Polygon
  readonly boundingBox: BoundingBox
  readonly quantity: number
  readonly rotation: number // the part's own confirmed rotation (FT-040), degrees
}
export interface RunSnapshot {
  readonly version: 1
  readonly algorithmVersion: string
  readonly strategy: "FAST"
  readonly generatedAt: string // ISO — the SERVICE stamps this (clock lives in R3, never here)
  readonly parameters: NestingParametersValues
  readonly ordering: "bboxAreaDesc"
  readonly parts: readonly SnapshotPart[]
}
```

`ALGORITHM_VERSION = "fast-v1"` + `SNAPSHOT_VERSION = 1` + `SNAPSHOT_ORDERING = "bboxAreaDesc"` live in
`src/modules/nesting/constants/nesting-algorithm.ts` (single source; R3 echoes them into the snapshot).

### The deterministic ordering rule (C2) — a named, tested function

`strategy/ordering.ts` — `orderParts(parts): OrderedItem[]`, exactly the parent § Determinism rule:

1. **Expand** each part into `quantity` items (`{ partId, boundingBox, polygon, expansionIndex }`).
2. **Sort** by:
   1. bounding-box **area descending** (largest first — first-fit-decreasing basis),
   2. tie-break **`partId`** by **UTF-16 code-unit** order (`a < b ? -1 : a > b ? 1 : 0` — the FT-040
      handle comparator; **never** `localeCompare`, which drifts by ICU/locale),
   3. then **`expansionIndex`** ascending (a part's own copies keep a fixed order).
3. **No RNG.** Deterministic; if a future heuristic needs randomness the seed is fixed + recorded in
   `RunSnapshot` (never `Math.random()` — repo-banned anyway).

Pure + total; unit-tested for exact order incl. ties. `RunSnapshot.ordering: "bboxAreaDesc"` records it.

### `RectanglePackingStrategy` (C2) — bbox MaxRects / skyline bottom-left

`strategy/rectangle-packing-strategy.ts` — `export const rectanglePackingStrategy: NestingStrategy`.
Pure `pack(input)`:

1. **Footprint per item.** Each item's packing footprint = its bbox size **inflated by the spacing
   allowance** `gap = kerf + minSpacing` (mm) — applied as a gutter so neighbours keep `≥ gap`
   separation. (The exact gutter convention — half-gap per side vs full-gap gutter — is pinned in C2
   with the packing tests; the **invariant** is: no two footprints overlap, and every placed part is
   `≥ gap` from its neighbours.) `edgeMargin` is **already** applied by the caller: `input.sheet` is the
   **usable** rect and every emitted `Placement.x/y` is offset back into full sheet space by
   `edgeMargin` (documented so the frame is unambiguous).
2. **Orientation from `rotationMode`.** `NONE` → fixed (`w×h`, rotation `0`); `STEP_90` → the packer may
   **swap w/h** (rotation `0` or `90`), choosing the orientation that fits / packs tighter; `FREE` →
   treated as `STEP_90` in the MVP (arbitrary-angle bbox rotation buys little for rectangles; lands with
   ACCURATE). Emitted rotation is always `0` or `90`.
3. **Placement — MaxRects / skyline bottom-left.** Maintain a free-rectangle set (MaxRects) — best short
   side fit, bottom-left tie-break — or a skyline BL. Behind the interface, so a plain shelf packer could
   swap in later with no caller change. Place items in the `orderParts` order.
4. **Multiple sheets.** An item that fits **no** free space on the current sheet opens a **new** sheet
   (same usable size). Overflow is expected, not an error.
5. **Precondition (no PART_TOO_LARGE here).** The strategy assumes **every item fits an empty usable
   sheet**. The `PART_TOO_LARGE` domain error is `NestingService`'s (R3): it pre-checks each footprint
   against the usable rect and fails the run **before** calling `pack`. Keeping `pack` **total + pure**
   (it never throws a domain error) is deliberate — a defensive `Error` on a violated precondition is a
   programmer-error guard, not a `Result`.
6. **Degenerate geometry.** A zero-area / empty bbox item (an FT-040 `DEGENERATE` that still confirmed)
   is placed at its (near-zero) footprint — it contributes nothing to utilization/weight (C3) but is not
   dropped. Flagged in the parent; handled explicitly + tested.

Returns `{ sheets: PlannedSheet[] }`. Pure + deterministic: same input + same `algorithmVersion` ⇒
byte-identical plan.

`strategy/polygon-nesting-strategy.ts` — `polygonNestingStrategy: NestingStrategy` **stub**: `pack`
throws a clear "ACCURATE/NFP nesting is not implemented (deferred — FT-060 out of scope)" error. Present
so the seam + DI shape (R3) are real; never selected in the MVP (`mode: FAST`).

### `computeMetrics` (C3) — true-area utilization, weight, cost

`metrics/compute-metrics.ts` — pure `computeMetrics(input): NestingMetrics`, the parent § Metrics:

```ts
export interface NestingMetrics {
  readonly utilization: number // 0–1, Σ(part polygon area) / (sheetsRequired × sheet area)
  readonly wastePercent: number // (1 − utilization) × 100
  readonly sheetsRequired: number
  readonly estimatedWeight: number // kg
  readonly estimatedCost: number | null // null when pricePerSheet unset
  readonly perSheetUtilization: readonly number[] // one per sheet (→ Sheet.utilization in R3)
}
```

- **Area is true polygon area** via `polygonArea` (shoelace) — the honest material number — **even
  though packing used bboxes**. A `partId → polygonArea` lookup is built from the input parts; each
  placement contributes its part's area.
- **Sheet area** = `parameters.sheetWidth × sheetHeight` (the **full** sheet — utilization is fraction
  of purchased material, so it is measured against the bought sheet, not the margin-inset usable rect;
  documented so the denominator is unambiguous).
- **Utilization** = Σ(placed part areas) / (`sheetsRequired` × sheet area). **Per-sheet** likewise
  (that sheet's placed areas / sheet area). Guard `sheetsRequired = 0` (no parts → empty plan) → all
  metrics `0` / cost per price (no divide-by-zero).
- **Weight (kg)** = Σ(part polygon area mm² × `sheetThickness` mm × `materialDensity` kg/m³) ÷ **1e9**
  (mm³→m³). Density always present (FT-050 default 7850).
- **Cost** = `sheetsRequired × pricePerSheet` when `pricePerSheet != null`, else **null** (FT-070 shows
  "not computed").

`computeMetrics` takes the `plan` + the `parts` (for polygon area) + `parameters` — a plain value in,
value out. No I/O.

### Module layout (after R2)

```text
src/shared/utils/geometry/index.ts        # C1 — Point, Polygon, BoundingBox, polygonArea (+ .test.ts)
src/modules/parts/domain/geometry.ts        # C1 — re-exports the 3 types from shared (no churn elsewhere)
src/modules/nesting/constants/nesting-algorithm.ts   # C2 — ALGORITHM_VERSION, SNAPSHOT_VERSION, SNAPSHOT_ORDERING
src/modules/nesting/domain/nesting-plan.ts           # C2 — NestingInput(Part), Placement, PlannedSheet, NestingPlan, NestingStrategy
src/modules/nesting/domain/run-snapshot.ts           # C2 — RunSnapshot, SnapshotPart
src/modules/nesting/strategy/ordering.ts             # C2 — orderParts (+ .test.ts)
src/modules/nesting/strategy/rectangle-packing-strategy.ts  # C2 — rectanglePackingStrategy (+ .test.ts)
src/modules/nesting/strategy/polygon-nesting-strategy.ts    # C2 — polygonNestingStrategy stub (+ .test.ts)
src/modules/nesting/metrics/compute-metrics.ts       # C3 — computeMetrics (+ .test.ts)
src/modules/nesting/index.ts                         # C2/C3 — barrel: types + strategies + computeMetrics
```

No Prisma, no `server/di`, no `@/config/env`, no `Date.now`/`Math.random` in any R2 file — a **purity
grep test** asserts it (below). Nothing is wired into `di.ts` this round (R3).

---

## Commit 1 — relocate geometry contract to `shared` + `polygonArea`

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Create `src/shared/utils/geometry/index.ts`: move `Point`/`Polygon`/`BoundingBox` (verbatim, incl.
   the contract doc comment) here; add `polygonArea(polygon): number` = `Math.abs` of the shoelace sum
   (share the loop with, or mirror, parts' `signedArea` — sign-free).
2. Rewrite `src/modules/parts/domain/geometry.ts` to
   `export type { Point, Polygon, BoundingBox } from "@/shared/utils/geometry"` (keep its doc comment as
   a pointer). All existing `domain/geometry` + `@/modules/parts` importers resolve unchanged.
3. Confirm no other move needed — `signedArea`/`computeBoundingBox`/`circleToPolygon` stay in
   `modules/parts/detection` (detection concerns, not shared contract).

**Verify**

- `pnpm typecheck`, `lint` (boundaries: parts→shared is allowed), `test` (the 8 parts files + existing
  suites unchanged) all green. New `geometry.test.ts` covers `polygonArea` (unit square = 1, triangle,
  CW == CCW magnitude, degenerate/collinear = 0).

**Commit**

```
refactor(geometry): relocate geometry contract to shared/utils/geometry + add polygonArea
```

---

## Commit 2 — strategy value objects + `RectanglePackingStrategy` + ordering + stub

**Time:** 1.5 days · **Complexity:** 4/5 (the packer is the algorithmic heart)

**Steps**

1. `constants/nesting-algorithm.ts` — `ALGORITHM_VERSION = "fast-v1"`, `SNAPSHOT_VERSION = 1`,
   `SNAPSHOT_ORDERING = "bboxAreaDesc"` (typed `as const`).
2. `domain/nesting-plan.ts` + `domain/run-snapshot.ts` — the interfaces above (all `readonly`).
3. `strategy/ordering.ts` — `orderParts` (expand → area-desc → `partId` code-unit → expansionIndex).
4. `strategy/rectangle-packing-strategy.ts` — `rectanglePackingStrategy: NestingStrategy` (MaxRects /
   skyline BL; `gap = kerf + minSpacing` inflation; `rotationMode` swap; multi-sheet; `edgeMargin`
   offset back to sheet space; total/pure).
5. `strategy/polygon-nesting-strategy.ts` — deferred stub (throws).
6. `index.ts` barrel — export the types + `rectanglePackingStrategy` + `polygonNestingStrategy` +
   constants (value exports OK; this module has no `server-only` core).

**Verify** (unit — `rectangle-packing-strategy.test.ts`, `ordering.test.ts`,
`polygon-nesting-strategy.test.ts`)

- **Ordering:** exact sequence incl. area ties (code-unit) + same-part expansion order.
- **Single sheet:** N small parts all placed, non-overlapping, inside the usable rect.
- **Spacing/margin:** adjacent placements keep `≥ kerf + minSpacing`; all placements `≥ edgeMargin`
  from the sheet edge (assert against full sheet coords).
- **Rotation:** `NONE` never rotates; `STEP_90` swaps a tall part into a wide slot (rotation `90`);
  `FREE` behaves like `STEP_90`.
- **Multi-sheet:** parts exceeding one sheet's capacity overflow to sheet `index 1…`, each sheet valid.
- **Determinism / snapshot:** same input twice ⇒ deep-equal plan; a committed fixture snapshot.
- **Degenerate:** a zero-area bbox item is placed (not dropped), plan still valid.
- **Purity grep:** the test reads the strategy source files and asserts **no** `prisma`, `server/di`,
  `process.env`, `Date.now`, `Math.random` tokens (the FT-040 pure-core guard).

**Commit**

```
feat(nesting): add pure RectanglePackingStrategy + strategy value objects
```

---

## Commit 3 — `computeMetrics` + metrics tests + barrel

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `metrics/compute-metrics.ts` — `computeMetrics({ plan, parts, parameters }): NestingMetrics`
   (true-area utilization + per-sheet, waste, sheetsRequired, weight mm³→m³, cost or null).
2. Export `computeMetrics` + `NestingMetrics` from `index.ts`.

**Verify** (unit — `compute-metrics.test.ts`)

- **Utilization:** a known layout (e.g. one 100×100 square poly on a 200×200 sheet) → `0.25`; waste
  `75`. Per-sheet matches.
- **Multi-sheet:** utilization uses `sheetsRequired × sheet area` as the denominator.
- **Weight:** hand-computed kg for a known area × thickness × density ÷ 1e9.
- **Cost:** `pricePerSheet` set → `sheets × price`; unset → **null** (not `0`).
- **Degenerate / empty:** zero-area part contributes `0`; empty plan (`sheetsRequired 0`) → all-zero
  metrics, no divide-by-zero.
- **Purity grep:** metrics source free of Prisma/di/env/clock/RNG.

**Commit**

```
feat(nesting): add computeMetrics + strategy/metrics unit tests
```

---

## Edge Cases (pure-layer)

- **Zero parts** → `orderParts` returns `[]`; `pack` returns `{ sheets: [] }`; `computeMetrics` → all-zero
  (`sheetsRequired 0`, cost per price). (The `NOT_READY` domain guard is R3's, not the pure layer's.)
- **Part larger than the usable sheet** → **not** decided here; the strategy's documented precondition
  is "every item fits". R3 pre-checks and raises `PART_TOO_LARGE`. A C2 test asserts the defensive guard
  throws a non-domain `Error` if the precondition is violated (so a service bug is loud, not silent).
- **Degenerate (zero-area) geometry** → placed by bbox, contributes 0 to metrics; never dropped.
- **`rotationMode: FREE`** → treated as `STEP_90` (documented MVP simplification).
- **`pricePerSheet` unset** → `estimatedCost` null; weight still computes (density has a default).
- **Huge quantities** → handled as ordinary placements here; the **part-count cap** (`TOO_COMPLEX`) is
  R3's env-bounded guard, not the pure packer's.
- **Non-finite / negative inputs** → out of scope for the pure layer: FT-050 Zod already guarantees
  finite, in-range parameters; FT-040 guarantees valid geometry. The packer assumes validated input.

---

## Test Requirements

### Unit

- `shared/utils/geometry`: `polygonArea` (square/triangle/CW==CCW/degenerate). **(C1)**
- `strategy/ordering`: exact order incl. ties + expansion order. **(C2)**
- `strategy/rectangle-packing-strategy`: placement validity, spacing, margin, rotation swap,
  multi-sheet, determinism/snapshot, degenerate, precondition guard, purity grep. **(C2)**
- `strategy/polygon-nesting-strategy`: `pack` throws the deferred error. **(C2)**
- `metrics/compute-metrics`: utilization/per-sheet/waste/weight/cost/null/degenerate/empty, purity
  grep. **(C3)**

### Integration

- _None._ The pure layer has no I/O; repository/service integration is R3/R6.

### E2E

- _None at R2_ (no user-facing surface) — arrives R4–R6.

---

## Definition of Done for R2

- [ ] Geometry contract relocated to `src/shared/utils/geometry/` + `polygonArea`; `modules/parts`
      re-exports the 3 types (no churn); parts suite unchanged. _(C1)_
- [ ] `NestingInput`/`NestingInputPart`/`Placement`/`PlannedSheet`/`NestingPlan`/`NestingStrategy` +
      `RunSnapshot`/`SnapshotPart` value objects (all `readonly`); `nesting-algorithm` constants
      (`ALGORITHM_VERSION = "fast-v1"`). _(C2)_
- [ ] `orderParts` (documented deterministic rule) + `rectanglePackingStrategy` (bbox MaxRects/skyline
      BL; kerf+minSpacing gap; edgeMargin inset; `rotationMode` 0/90 swap; multi-sheet; total/pure) +
      `polygonNestingStrategy` stub. _(C2)_
- [ ] `computeMetrics` — true polygon area, per-sheet, weight (mm³→m³), cost-or-null. _(C3)_
- [ ] **Pure:** no Prisma/`server/di`/`env`/`Date.now`/`Math.random` in any R2 file (grep test);
      deterministic (snapshot test). _(C2/C3)_
- [ ] `pnpm typecheck`, `lint` (boundaries incl. parts→shared, no cross-module import), `format:check`,
      `test`, `build` pass.

**Status: R2 COMPLETE (2026-07-11).** C1: geometry contract relocated to `src/shared/utils/geometry/`
(+ `polygonArea`); `modules/parts/domain/geometry.ts` re-exports the 3 types (zero churn). C2:
`nesting-algorithm` constants (`fast-v1`) + `domain/nesting-plan.ts` + `domain/run-snapshot.ts` +
`orderParts` + `rectanglePackingStrategy` (skyline bottom-left — a MaxRects-equivalent behind the seam;
`gap = kerf + minSpacing` gutter; `edgeMargin` offset; `rotationMode` 0/90; first-fit multi-sheet;
total/pure/deterministic) + `polygonNestingStrategy` stub + barrel. C3: `computeMetrics` (true polygon
area, per-sheet, weight mm³→m³, cost-or-null) + barrel. **Pure** (purity-grep matches imports/calls, not
prose) + deterministic (coordinate snapshot). Full gate green: typecheck / lint (parts→shared allowed,
no cross-module) / format:check / test (**612**, +37) / build. Commit msgs: C1 `refactor(geometry):
relocate geometry contract to shared/utils/geometry + add polygonArea` · C2 `feat(nesting): add pure
RectanglePackingStrategy + strategy value objects` · C3 `feat(nesting): add computeMetrics +
strategy/metrics unit tests`.

> **Implementation notes:** (1) packer is **skyline bottom-left**, not full MaxRects — simpler, correct,
> deterministic, swappable behind the interface. (2) `NestingPlan = { sheets }` (placement only); metrics
> is a separate `computeMetrics`. (3) `pack` is total+pure — `PART_TOO_LARGE` is R3's guard; the strategy
> only throws a defensive precondition `Error`. (4) `Placement.x,y` = sheet-space position of the part's
> **bbox min corner**. (5) purity-grep must match import/call patterns, not the words in doc comments.

> **Next:** R3 — `NestingJobRepository` + `SheetRepository` + `NestingService` (owner-check →
> `NOT_READY`/`TOO_COMPLEX`/`PART_TOO_LARGE` pre-check → assemble `RunSnapshot` → `pack` → `computeMetrics`
> → one-tx persist `DONE`/`FAILED` + advance status) + `NestingError` + validators + DI.
