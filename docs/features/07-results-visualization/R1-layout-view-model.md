# FT-070 · R1 — Layout view-model + pure placement geometry

**Parent:** [07-results-visualization.md](07-results-visualization.md) → Requirement R1
**Depends on:** FT-060 (whole engine — `NestingJob`/`RunSnapshot`/`Sheet`/`Placement`, `NestingService`),
FT-040 (`polygonToSvgPath` — moved here), `shared/utils/geometry` (`Polygon`/`BoundingBox`/`polygonArea`).
**Goal:** build the **pure, server-side** layer FT-070 renders from — the polygon→path serializer (moved
to `shared` so `modules/nesting` uses it without a boundary violation), the placement transform that puts
a part where the packer did, the view-model that joins placements→geometry, and the one lean service read
(`getLatestResult`). **No UI, no client code** — R2 renders this.

> **Branch:** `feat/ft-070-r1-layout-view-model` — off the feature branch
> `feat/ft-070-results-visualization` (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged
> **locally** into the feature branch when done.
>
> **Commit messages:**
> C1 `refactor(geometry): move polygonToSvgPath to shared/utils/geometry` ·
> C2 `feat(geometry): shared polygon transforms + nesting sheet-layout view-model` ·
> C3 `feat(nesting): getLatestJob service read for the layout viewer`

---

## Design

### C1 — move `polygonToSvgPath` to `shared/utils/geometry`

`modules/nesting` must not import `modules/parts` (ESLint `boundaries/dependencies`). The polygon→path
serializer is **pure geometry shared across features** (arch §1) — it belongs in `shared`, exactly like
`Polygon`/`polygonArea` already do.

- Move `src/modules/parts/svg/polygon-to-svg-path.ts` → `src/shared/utils/geometry/polygon-to-svg-path.ts`
  (and its test). Behavior **unchanged** (returns the `d` string only, rounds to 3 dp, no Y-flip — the
  consumer owns orientation).
- Re-export from `shared/utils/geometry/index.ts`.
- `modules/parts` re-exports it from its own `svg/` barrel (or updates `part-preview.tsx`'s import) so
  **parts import paths stay working** — a pure move, no behavior change (the Refactoring rule: preserve
  behavior).

### C2a — shared geometry transforms (`shared/utils/geometry`, pure)

These are **geometry, not nesting** — a polygon + rotation + translation → a polygon. Shared so FT-080's
PDF path reuses them verbatim. New files beside `polygon-area.ts` / `polygon-to-svg-path.ts`:

```ts
// rotate-polygon.ts — rotate each point about the origin by `degrees` (CCW). 0 = identity; 90 → (x,y)→(-y,x).
export function rotatePolygon(polygon: Polygon, degrees: number): Polygon

// translate-polygon.ts — shift every point by (dx,dy).
export function translatePolygon(polygon: Polygon, dx: number, dy: number): Polygon

// transform-placement.ts — the Placement-Contract composite (see parent § Placement Contract):
//   rotate → compute rotated bbox → translate so bbox.min lands at (x,y).
export function transformPlacement(
  polygon: Polygon,
  placement: { readonly x: number; readonly y: number; readonly rotation: number },
): Polygon {
  const rotated = rotatePolygon(polygon, placement.rotation) // 0 | 90 (FAST); any float safe
  const box = boundsOf(rotated) // reuse the shared bounds helper
  return translatePolygon(rotated, placement.x - box.minX, placement.y - box.minY)
}
```

- Direction of `rotatePolygon` is **pinned by the R4 golden fixture** so on-screen orientation never
  silently flips; the fit (magnitude) is direction-independent.
- `boundsOf` — bbox of a ring; reuse an existing shared bounds util if present, else add it beside
  `polygonArea`.
- **Total + deterministic**: no clock, no RNG, no I/O. A degenerate/empty polygon returns empty (the
  renderer's degenerate guard handles it). Re-exported from `shared/utils/geometry/index.ts`.

### C2b — the layout view-model (`modules/nesting`, pure)

**`toSheetLayout(job)`** — `src/modules/nesting/domain/sheet-layout.ts`. This is the **only** piece that
knows the persisted job's shape; renderers consume `LayoutView` and never touch the job again.

```ts
export interface PlacedPart {
  readonly partId: string
  readonly polygon: Polygon // absolute sheet-space (mm), ready to serialize
}
export interface SheetLayoutView {
  readonly index: number
  readonly utilization: number
  readonly parts: readonly PlacedPart[]
}
export interface LayoutView {
  readonly sheetWidth: number // mm — full sheet (the run's parameters)
  readonly sheetHeight: number // mm
  readonly edgeMargin: number // mm — the inset guide
  readonly sheets: readonly SheetLayoutView[]
}
export function toSheetLayout(job: NestingResult): LayoutView
```

- Joins each sheet's `placements[]` with **its corresponding immutable part geometry carried on the
  persisted job** (by `partId`; the FT-060 placement invariant guarantees a hit — a miss is skipped
  defensively, keeping the view total). Applies the shared `transformPlacement` per placement. _(This doc
  does not name the storage field — how FT-060 stores the geometry is FT-060's business; FT-070 reads
  "the job's part geometry".)_
- Sheet dims + margin come from the job's **run parameters** (the snapshotted values — the source of truth
  for THIS job, not the project's current params).
- Pure — no I/O; the job aggregate in, `LayoutView` out. The single place the placement→geometry join
  lives (R2's RSC leaf consumes `SheetLayoutView`, never re-does the join).

### C3 — `getLatestJob` service read

Add to `NestingService` (`services/nesting.service.ts`) + its interface:

```ts
getLatestJob(userId: string, projectId: string): Promise<Result<NestingResult | null, NestingError>>
```

- Owner-check the project (`projects.get` → `NOT_FOUND` on foreign/missing, the existing `mapProjectError`).
- `jobs.listByProject({ projectId })` (already newest-first) → head; **`null`** when the project has never
  nested (not an error — the page renders the empty state).
- For the head job, reuse the private `loadResult(job)` (re-reads its sheets in `index` order) → the
  aggregate. One owned path; replaces the R5 page's `listJobs`+`[0]`.
- **No DI change** — it uses the already-injected `jobs`/`sheets`/`projects`. Re-exported types unchanged.

---

## Edge Cases

- **Never nested** → `getLatestJob` returns `ok(null)` (empty state), never an error.
- **`FAILED` head job** → returned as-is (its `sheets` are empty); `toSheetLayout` yields zero sheets and
  R3 shows the reason, not a layout.
- **`partId` with no geometry match** → skipped in `toSheetLayout` (cannot happen for a service-written
  job; keeps the view total rather than throwing).
- **Rotation other than 0/90** (future `FREE`/`ACCURATE`) → `rotatePolygon` already handles any float; the
  bbox-min normalization still holds. No FAST-only assumption baked in.
- **Degenerate/empty polygon** → `transformPlacement` returns empty; the R2 leaf renders nothing for it.

---

## Test Requirements

### Unit

- `polygon-to-svg-path.test.ts` — **moves** with the file (behavior unchanged: `d` string, 3-dp rounding,
  empty polygon → `""`).
- `rotate-polygon.test.ts` / `translate-polygon.test.ts` — identity at 0 / shift; `90` maps `(x,y)→(-y,x)`
  (direction pinned); empty → empty.
- `transform-placement.test.ts` — `rotation 0` translates bbox-min → `(x,y)`; `rotation 90` swaps w/h and
  still lands bbox-min at `(x,y)` (**direction fixture** — a known L-shape → known absolute coords);
  empty polygon → empty.
- `sheet-layout.test.ts` — `toSheetLayout`: joins placements→part geometry (single + multi-sheet); dims
  from the run parameters; a missing `partId` is skipped (not thrown); `FAILED`/no-sheet job → zero sheets.
- `nesting.service.test.ts` (extend) — `getLatestJob`: owned newest job → aggregate; never-nested →
  `ok(null)`; foreign project → `NOT_FOUND`; repo fault → `INTERNAL`.

### Integration

- _Deferred_ (no real-PG harness — the FT-040/050/060 precedent).

### E2E

- _None in R1_ (pure layer; the viewer e2e is R4).

---

## Definition of Done for R1

- [x] `polygonToSvgPath` lives in `shared/utils/geometry`; `modules/parts` imports still resolve (behavior
      unchanged); `modules/nesting` no longer needs any `modules/parts` import.
- [x] `rotatePolygon` / `translatePolygon` / `transformPlacement` live in `shared/utils/geometry`, are
      pure/total/deterministic (grep-clean of Prisma/di/env/`Date.now`/`Math.random`), and unit-tested
      incl. the 90° direction fixture.
- [x] `toSheetLayout(job)` (in `modules/nesting`) joins via the shared transform, names no persistence
      field, and is pure + unit-tested.
- [x] `NestingService.getLatestJob` owned + `null`-on-never-nested; unit-tested; no DI change.
- [x] Public barrels export the shared transforms + the `LayoutView`/`SheetLayoutView` types +
      `toSheetLayout` (server-consumed in R2).
- [x] Gate green: `pnpm typecheck`, `lint`, `format:check`, `test`.

**Status: COMPLETE (2026-07-12).** C1 moved `polygonToSvgPath` -> `shared/utils/geometry` (parts re-export; nesting no longer imports parts). C2 added shared `boundsOf`/`rotatePolygon`/`translatePolygon`/`transformPlacement` + nesting `toSheetLayout(job)`. C3 added `NestingService.getLatestJob`. Gate green.
