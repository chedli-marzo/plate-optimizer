# FT-040 · R3 — Part Detection + Geometry (pure → `ParsedDrawing`)

**Parent:** [04-dxf-parsing.md](04-dxf-parsing.md) → Requirement R3
**Depends on:** R2 (the `DxfParser` port → `RawGeometry`; `DXF_CIRCLE_SEGMENTS` env — added R2, **consumed
here**), the Geometry contract locked in the parent (§ Geometry contract / § Parse output)
**Goal:** the **detection algorithm** — one pure function `detectParts(rawGeometry, { circleSegments })
→ ParsedDrawing` that turns normalized raw geometry into `DetectedPartCandidate`s (one per closed
entity) + `ParseWarning`s, plus the pure `polygonToSvgPath` render helper. **Everything pure — no I/O,
no Prisma, no env reads, no service, no persistence, no UI** (persistence is R4, transport R5, UI R6).

> **Branch:** `feat/ft-040-r3-part-detection` (off `develop`; per `CONTRIBUTING.md`). Each section is
> **one commit** — self-contained, leaves the repo working.

> No migration, no new dependency, no env change (R2 already added `DXF_CIRCLE_SEGMENTS`). This R
> introduces the **`modules/parts` domain module** (the first `parts` code outside the schema + the
> `server/dxf` seam). Nothing consumes `detectParts` yet — R4's `ParseService` wires it with the env
> caps. R3 ships the pure algorithm + helpers, unit-tested in isolation against in-memory
> `RawGeometry` fixtures.

---

## Design

### Boundary map — where R3 sits

```text
R2:  bytes ─▶ DxfParser.parse ─▶ RawGeometry { entities[], unsupported[], normalizedUnit }
                                     │
     ┌───────────────────────────── R3 (this doc) ─────────────────────────────┐
     ▼                                                                          ▼
   detectParts(rawGeometry, { circleSegments }) ─▶ ParsedDrawing {             polygonToSvgPath(polygon)
     parts: DetectedPartCandidate[]   (one per CLOSED entity)                    ─▶ SVG path `d` string
     warnings: ParseWarning[]         (UNSUPPORTED_ENTITY / OPEN_LOOP / DEGENERATE)   (R6 renders it)
     normalizedUnit: "mm" }
     └────────────────────────────────────────────────────────────────────────┘
                                     │
R4:  ParseService (impure) ─▶ maps DetectedPartCandidate → DetectedPart rows (adds id/fileId), persists
```

R3 delivers **two pure functions** and the **domain contract types** they share. `detectParts` reads
`RawGeometry` (R2's output) and produces the value object the parent locked; it never sees bytes, the
library, storage, or the DB. `polygonToSvgPath` is an independent render helper (R6 consumes it).
Neither imports the other; neither reads env (`circleSegments` is injected).

### Module layout — the first `modules/parts` code

Mirrors the established module shape (`modules/projects`, `modules/uploads`): a `domain/` for pure
contract types, plus focused pure-logic files. **Decision — layout (flag):**

```text
src/modules/parts/
├── domain/
│   ├── geometry.ts          # Point, Polygon, BoundingBox (the shared geometry contract — types only)
│   ├── parsed-drawing.ts    # ParsedDrawing, DetectedPartCandidate, ParseWarning, DetectedEntityKind
│   └── part-order.ts        # bySourceEntityHandle — the shared deterministic comparator (R3 + R4 reuse)
├── detection/
│   ├── geometry-ops.ts      # pure primitives: signedArea, ensureCcw, collapseDuplicatePoints,
│   │                        #   closesWithinTolerance, computeBoundingBox, circleToPolygon (+ EPSILON)
│   ├── geometry-ops.test.ts
│   ├── detect-parts.ts      # detectParts — orchestrates the primitives over RawGeometry
│   └── detect-parts.test.ts
├── svg/
│   ├── polygon-to-svg-path.ts
│   └── polygon-to-svg-path.test.ts
└── index.ts                 # barrel: detectParts, polygonToSvgPath, + the domain types
```

- **`domain/` holds types + the one shared pure comparator** (`part-order.ts`) — the one-way
  dependency arrow the parent module follows: `detection → domain`, `svg → domain`, and (R4)
  `repository → domain` for the comparator, so both the pure detector and the DB read sort **through
  the same function** (see § Ordering). Nothing depends up on a service (there is none yet).
- **`detection/geometry-ops.ts` is the pure primitive layer** — each op (winding, dedup, bbox,
  tessellation, closure test) is independently unit-testable, so `detect-parts.ts` stays a thin
  orchestration read. Same discipline as R2's `insunits.ts` split from the adapter.
- Alternative considered — a single `detect-parts.ts` with private helpers. Rejected: the geometry
  primitives are the part most worth testing exhaustively (winding, degeneracy, closure tolerance),
  and burying them makes each case need a full `detectParts` fixture. Splitting is the cheaper test
  surface. **(Recommendation: the split above.)**

### The domain contract (locked in the parent — restated with the R3 refinements)

`domain/geometry.ts` — the **single** geometry definition every helper, R4 repo mapping, R6 render, and
FT-050 nesting points at (parent § Geometry contract, verbatim):

```ts
export type Point = { readonly x: number; readonly y: number } // mm
export type Polygon = readonly Point[] // outer ring only (no holes in MVP); first vertex NOT repeated
export type BoundingBox = {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
} // mm
```

**Decision — `Point` vs R2's `RawPoint` (flag):** structurally identical (`{ x, y }` mm), kept as
**separate types**. `RawPoint` lives at the `server/dxf` boundary (library-facing, "as extracted");
`Point` is the domain contract ("normalized, CCW ring member"). `detectParts` maps `RawPoint → Point`
(a trivial `{ x, y }` copy). Reason: the two evolve independently — a later parser swap must not force
a domain-type edit, and the domain must not import from `server/dxf`. The one-line map is cheap
insurance for the boundary. _(Alternative: re-export `RawPoint` as `Point`. Rejected — couples the
domain to the infra seam.)_

`domain/parsed-drawing.ts` — the pure parse output (parent § Parse output), with **two flagged
refinements**:

```ts
/** The DXF entity kinds FT-040 turns into a part (mirrors the Prisma `DetectedEntityType` enum). */
export type DetectedEntityKind = "LWPOLYLINE" | "POLYLINE" | "CIRCLE"

/** Geometry + provenance only — NO id, NO fileId, NO persistence concern (R4 adds those). */
export interface DetectedPartCandidate {
  readonly polygon: Polygon // mm, normalized: CCW, no repeated first vertex, no dup-adjacent points
  readonly boundingBox: BoundingBox // mm, derived once here — NEVER recomputed on read (parent)
  readonly sourceEntityType: DetectedEntityKind
  readonly sourceEntityHandle: string
}

export interface ParseWarning {
  readonly code: "UNSUPPORTED_ENTITY" | "OPEN_LOOP" | "DEGENERATE" // i18n-keyed, user-safe
  readonly entityType?: string // present for UNSUPPORTED_ENTITY (the DXF kind), else absent
  readonly handle?: string // the source entity handle, when one exists
}

export interface ParsedDrawing {
  readonly parts: DetectedPartCandidate[] // stable order by sourceEntityHandle (see § Ordering)
  readonly warnings: ParseWarning[] // TRANSIENT — R4 returns them in the response, never persists them
  readonly normalizedUnit: "mm" // carried from RawGeometry.normalizedUnit
}
```

- **Refinement 1 — `sourceUnit` → `normalizedUnit` (flag).** The parent's `ParsedDrawing` sketch wrote
  `sourceUnit: "mm"`, but R2 renamed `RawGeometry`'s field to `normalizedUnit` for exactly the reason
  that applies here too: the value is a **post-normalization constant the code guarantees**, not what
  the file declared — `sourceUnit` would falsely imply the DXF said "mm". Aligning the two types on
  `normalizedUnit` keeps one honest name across the pipeline. _(Recommendation: rename. Flag so the
  parent-doc sketch/actual divergence is a conscious choice, and I'll update the parent's snippet in
  C2 to match — see Docs.)_
- **Refinement 2 — `DetectedEntityKind` alias.** The union is named once and reused by
  `DetectedPartCandidate.sourceEntityType`; it mirrors the Prisma `DetectedEntityType` enum values so
  R4's row mapping is a same-named pass-through. _(Not imported from `@/generated/prisma` — the domain
  stays framework-free; it's a hand-kept mirror, guarded by R4's mapping being total over the union.)_

### `detectParts` — the algorithm (one closed entity → one candidate)

```ts
export function detectParts(
  geometry: RawGeometry,
  options: { readonly circleSegments: number },
): ParsedDrawing
```

Pure, synchronous, total (**never throws** — every bad shape becomes a `warning`, not an exception;
parent invariant "never silently dropped" and "empty is a success"). Steps, in order:

1. **Unsupported → warnings (1:1).** Each `geometry.unsupported[i]` becomes one
   `{ code: "UNSUPPORTED_ENTITY", entityType: type, handle }`. (R2 already collected these; R3 only
   re-shapes them into the warning taxonomy — never stitched, never dropped.)
2. **Each `RawEntity` → a candidate or a warning:**
   - **`CIRCLE`** → `circleToPolygon(center, radius, circleSegments)` → a candidate
     (`sourceEntityType: "CIRCLE"`). A circle is always "closed"; the only failure is a **non-positive
     radius** → `DEGENERATE` warning, no part.
   - **`LWPOLYLINE` / `POLYLINE`** → decide closure, then normalize:
     - **Closed** iff `raw.closed === true` **OR** `closesWithinTolerance(vertices)` (first ≈ last
       within `EPSILON`). If **neither** → `OPEN_LOOP` warning, no part (open segments are never
       stitched — parent invariant).
     - If closed: `collapseDuplicatePoints` (drop adjacent points within `EPSILON`, **and** drop a
       trailing point that duplicates the first — the contract forbids a repeated first vertex) →
       `ensureCcw` (reverse if `signedArea < 0`) → `computeBoundingBox`. If the collapsed ring has
       **< 3 distinct points** or **|signedArea| ≤ EPSILON** (collinear / zero-area) → `DEGENERATE`
       warning, no part. Otherwise a candidate (`sourceEntityType` = the raw `kind`).
3. **Order the parts** by `sourceEntityHandle` (see § Ordering) — deterministic.
4. **Order the warnings** deterministically too (see § Ordering) so the same DXF yields byte-identical
   output every run.
5. Return `{ parts, warnings, normalizedUnit: geometry.normalizedUnit }`.

**Ordering invariant (explicit, even where numerically moot).** For a polyline the pipeline is fixed at
`collapseDuplicatePoints → ensureCcw → computeBoundingBox`: **the bounding box is derived from the final,
winding-normalized ring.** Reversing winding cannot change a min/max, so the numbers are invariant — but
pinning the order documents that the stored `boundingBox` always describes the stored `polygon` exactly,
with no chance of a future edit computing it from a pre-normalization ring.

**Decision — closure policy (flag).** A polyline counts as closed if **either** the DXF flag is set
**or** its ring geometrically closes within `EPSILON`. This is the parent's "non-closed polyline that
looks closed (first == last vertex but flag unset) → treated as closed if the ring closes within
tolerance" edge case, made concrete. The flag-set-but-geometrically-open case (a valid closed
polyline whose last→first edge is simply the implicit closing segment) is still a part — the flag is
authoritative when set; the tolerance test only **adds** closures the flag missed, never removes one.

**Decision — `EPSILON` value + location (flag).** A single module-level constant
`EPSILON = 1e-6` (mm) in `geometry-ops.ts`, used for both duplicate-point collapse and closure. **Not
env** — it's a numerical-robustness constant, not an operator-tunable policy (unlike the DoS caps),
and exposing it as config would invite meaningless per-environment drift. 1e-6 mm (1 nanometre) is far
below any real fabrication tolerance yet safely above float noise from the `$INSUNITS` scaling in R2.
**Its doc comment states its purpose explicitly:** _`EPSILON` compensates only for floating-point
representation error — it is **not** a fabrication tolerance nor a geometry-repair threshold._ That
distinction matters: it is why 1e-6 (not a coarse "snap CAD points together" value) is correct.
_(Alternatives: a coarser fabrication tolerance like 1e-3 mm — rejected for the MVP; that's a
"snap near-coincident CAD points" feature, a heavier decision than de-duplicating exact/near-exact
repeats. Flagged so a future tightening/loosening is a deliberate change, not a silent constant.)_

**Decision — degeneracy criteria (flag).** A closed entity fails to a `DEGENERATE` warning when it
**cannot form a valid simple outer ring**: (a) circle with `radius <= 0`; (b) polyline with **< 3**
distinct points after collapse; (c) polyline with **|signedArea| <= EPSILON** (all points collinear /
zero enclosed area). Self-intersection is **not** checked (parent: "self-intersection is not
guaranteed clean in the MVP"; deep repair deferred) — only the obvious, cheap cases are flagged.

**Decision — winding via the shoelace signed area (flag).** `signedArea > 0` = CCW (standard math
convention, Y-up). `ensureCcw` reverses the ring iff `signedArea < 0`. The circle tessellation emits
CCW **by construction** (increasing angle, Y-up) so it needs no reversal, but it's run through the same
`ensureCcw` for uniformity (idempotent when already CCW). Result: every stored polygon is CCW, so
nesting/area/SVG downstream never re-detect orientation (parent contract).

### `circleToPolygon` — the tessellation (consumes `DXF_CIRCLE_SEGMENTS`)

```ts
// n vertices at angles 2πk/n for k = 0..n-1 (start angle 0 = +X axis), CCW, first vertex NOT repeated.
circleToPolygon(center: Point, radius: number, segments: number): Polygon
```

- **Decision — exact `segments` count, not radius-adaptive (flag).** A 100 mm circle and a 5 mm circle
  both get `DXF_CIRCLE_SEGMENTS` (default 64) segments. Adaptive tessellation (more segments for larger
  radii, to bound chord error) is a real technique but **YAGNI for the MVP** — 64 segments keeps chord
  error under ~0.1% of the radius, well within preview + first-cut nesting needs, and a single knob is
  simpler to reason about. Flagged as a conscious non-goal; revisit if nesting accuracy demands it.
- **Decision — minimum-segment floor (flag).** `DXF_CIRCLE_SEGMENTS` is a validated positive int, so an
  operator could set it to `1` or `2` — which is not a polygon. `circleToPolygon` applies
  `Math.max(3, segments)` so a mis-set env can never produce a degenerate 1-/2-gon. Defensive, cheap,
  and documented; the default (64) is unaffected. _(Alternative: trust the env / validate `>= 3` in
  `env.ts`. Rejected — the pure function guarding its own precondition is more robust than a distant
  schema constraint, and keeps the function correct in isolation for tests.)_
- **Decision — deterministic start angle (flag).** The first vertex is placed at **angle 0 (the +X
  axis)** and the ring proceeds **CCW** (increasing angle, `2πk/n`). Fixing the start angle makes the
  tessellation fully reproducible — the same circle always yields byte-identical vertices, so
  `ParsedDrawing` stays value-stable for snapshot tests and version diffs.
- **First vertex not repeated** (contract). The implicit closing edge is `vertex[n-1] → vertex[0]`.

### Ordering — one shared comparator, application-side (locked strategy)

Parent: "same DXF → same `ParsedDrawing`, parts in a **stable order by `sourceEntityHandle`**", matching
R4's `listDetected(fileId)`. The subtle risk: if the pure detector sorts one way and the repository
another, the review grid **reshuffles after persistence** (e.g. JS vs Postgres disagree on
`["10", "2", "A"]`). **Locked strategy (Option A — application-side sort, no DB-collation dependence):**

- **One comparator, in `domain/part-order.ts`, reused by both R3 and R4.** R3's `detectParts` sorts its
  `parts` through it; R4's `listDetected` fetches rows and sorts them **in-process** through the **same**
  function — it does **not** rely on `ORDER BY sourceEntityHandle` / Postgres collation. This removes an
  entire class of nondeterministic UI behaviour: ordering is a property of _our_ code, deterministic
  across databases, and directly unit-testable. _(Rejected — Option B, forcing a `C`-collation column:
  correct but couples determinism to a PostgreSQL detail; app-side sorting is DB-agnostic and testable
  in isolation.)_
- **Comparator definition — explicit UTF-16 code-unit order, NOT `localeCompare` (flag).**

  ```ts
  // domain/part-order.ts — pure, locale-independent, environment-stable.
  export const bySourceEntityHandle = (
    a: { readonly sourceEntityHandle: string },
    b: { readonly sourceEntityHandle: string },
  ): number =>
    a.sourceEntityHandle < b.sourceEntityHandle
      ? -1
      : a.sourceEntityHandle > b.sourceEntityHandle
        ? 1
        : 0
  ```

  `<`/`>` compare by **UTF-16 code unit** — no locale, no ICU version dependence. `localeCompare` was
  **rejected**: its result can vary with the Node/ICU version and the chosen locale, which is exactly
  the nondeterminism we're removing. DXF handles are hex strings (`"2A"`, `"1FF"`), so this is
  **lexicographic, not numeric-hex** order — that's fine; the invariant needs _stable + reproducible_,
  not human-numeric.

- **Equal handles preserve input order (stable sort).** Uniqueness is not enforced (R1 — handles are
  provenance only), so two entities can share a handle. `Array.prototype.sort` is **stable** (ES2019+),
  and the comparator returns `0` for equal handles, so their **original DXF order is preserved** — the
  output stays deterministic even for malformed files.
- **Warnings order.** Warnings are ordered the same deterministic way (by `handle` via the same
  comparator where a handle is present; entries without a handle keep their generation order after
  those with one). So a given DXF always yields the identical warning sequence — `ParsedDrawing` is
  fully value-stable for snapshot tests and for diffing two parser runs (the parent's
  "version-comparable" goal).

### `polygonToSvgPath` — the render helper (pure)

```ts
polygonToSvgPath(polygon: Polygon): string // returns ONLY the `d` attribute, e.g. "M0 0L100 0L100 50Z"
```

- **Returns the path `d` string only** — not `<svg>` markup, not a React component (parent § SVG
  preview). The R6 component supplies the `viewBox` from the stored `boundingBox` and owns all markup.
- **Decision — no Y-axis flip here (flag).** DXF/geometry is Y-**up**; SVG is Y-**down**, so a CCW ring
  renders vertically mirrored unless flipped. `polygonToSvgPath` emits the **raw polygon coordinates
  untouched** and leaves orientation to the R6 component (a flipped `viewBox` or a
  `transform="scale(1,-1)"`). Reason: the helper stays a pure coordinate **serializer** with no
  rendering policy, and the component already owns the `viewBox`/bbox — the natural place to decide
  screen orientation. Flagged because it's a real correctness concern R6 must honor; a one-line note
  will live in the helper's doc comment. _(Alternative: flip inside the helper. Rejected — bakes a
  presentation concern into a geometry helper and makes the `d` string disagree with the stored
  polygon's coordinates.)_
- **Decision — coordinate precision (flag).** Coordinates are rounded to **3 decimal places** (µm
  precision) in the `d` string via a small `round(n)` helper, to keep the path compact and stable
  (avoids `0.30000000000000004`-style float tails bloating the markup / thrashing snapshots).
  **Only the SVG path string is rounded — the stored `polygon` (and its `boundingBox`) remain full
  float precision.** The SVG is a **derived preview** (never stored, parent), so rounding the rendered
  path is a display concern that touches no persisted geometry — no data loss. _(Flag: 3 dp is a
  preview-fidelity choice; trivially adjustable.)_
- **Empty / degenerate input** → returns `""` (an empty `d` renders nothing). `detectParts` never
  produces such a polygon (degenerate rings become warnings, not parts), but the helper guards its own
  precondition for reuse safety.
- **Format:** `M x0 y0 L x1 y1 … Z` (absolute move, line-tos, closepath). The trailing `Z` closes the
  ring — consistent with "first vertex not repeated" (the ring is closed by `Z`, not by a duplicate
  point).

### What R3 deliberately does NOT do

- **No persistence, no `id`/`fileId`.** `DetectedPartCandidate` carries geometry + provenance only; R4's
  `ParseService` maps candidates → `DetectedPart` rows and is the **only** writer.
- **No I/O, no env read, no Prisma, no `server/dxf` internals.** Input is an in-memory `RawGeometry`;
  `circleSegments` is injected. The module imports the `RawGeometry` **type** from `server/dxf` (a type
  dependency on R2's contract) but never the adapter or the library.
- **No open-segment stitching, no holes/islands, no self-intersection repair** — parent non-goals; the
  first two are reported (`OPEN_LOOP` / left as outer-ring-only), the last is best-effort (`DEGENERATE`
  for the obvious cases only).
- **No warning for assumed units** — R2 already decided the mm assumption is documented, not surfaced
  per-file (not in the parent's warning taxonomy).

---

## Commit 1 — Domain contract types + pure geometry primitives

**Time:** half-day · **Complexity:** 3/5

**Steps**

1. `src/modules/parts/domain/geometry.ts` — `Point`, `Polygon`, `BoundingBox` (types only, verbatim
   from the parent contract; doc comment points to parent § Geometry contract as the source of truth).
2. `src/modules/parts/domain/parsed-drawing.ts` — `DetectedEntityKind`, `DetectedPartCandidate`,
   `ParseWarning`, `ParsedDrawing` (with the `normalizedUnit` refinement). Types only.
3. `src/modules/parts/domain/part-order.ts` — `bySourceEntityHandle` (the shared code-unit comparator,
   above) + its unit test. Pure; imported by R3's detector and R4's `listDetected`.
4. `src/modules/parts/detection/geometry-ops.ts` — the pure primitives + `EPSILON` (doc comment states
   it compensates for float error only — not a fabrication/geometry-repair tolerance):
   - `signedArea(polygon): number` (shoelace; `> 0` = CCW).
   - `ensureCcw(polygon): Polygon` (reverse iff `signedArea < 0`; idempotent).
   - `collapseDuplicatePoints(points): Point[]` (drop adjacent within `EPSILON`; drop trailing point
     equal to first — no repeated first vertex).
   - `closesWithinTolerance(points): boolean` (first ≈ last within `EPSILON`; needs ≥ 2 points).
   - `computeBoundingBox(polygon): BoundingBox` (min/max over points; derived once).
   - `circleToPolygon(center, radius, segments): Polygon` (`Math.max(3, segments)` floor; start angle 0
     = +X; CCW; first vertex not repeated).
5. `src/modules/parts/detection/geometry-ops.test.ts` — exhaustive unit tests (below).

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm test` pass. No import from `@/server/di`, `@/server/db`,
  `@/config/env`, or `dxf-parser` anywhere under `modules/parts` (grep — the module is pure).

**Commit**

```
feat(parts): add geometry contract types + pure geometry primitives (winding, bbox, tessellation)
```

---

## Commit 2 — `detectParts` + `polygonToSvgPath` + barrel

**Time:** 1 day · **Complexity:** 3/5

**Steps**

1. `src/modules/parts/detection/detect-parts.ts` — `detectParts(geometry, { circleSegments })`
   orchestrating the C1 primitives per the algorithm above: unsupported → warnings, each entity →
   candidate or warning (closure policy, degeneracy, winding), then sorts parts + warnings via
   `bySourceEntityHandle` (stable). Imports the `RawGeometry`/`RawEntity`/`RawPolyline`/`RawCircle`
   **types** from `@/server/dxf` (R2 contract) — types only, no adapter.
2. `src/modules/parts/svg/polygon-to-svg-path.ts` — `polygonToSvgPath(polygon)` → `d` string (3-dp
   rounding, no Y-flip, `""` on empty; doc comment records the Y-orientation contract for R6).
3. `src/modules/parts/index.ts` — barrel: `detectParts`, `polygonToSvgPath`, `bySourceEntityHandle`
   (R4 reuses it), and the domain types (`Point`, `Polygon`, `BoundingBox`, `ParsedDrawing`,
   `DetectedPartCandidate`, `ParseWarning`, `DetectedEntityKind`). **Not wired into `server/di.ts`** —
   R4's `ParseService` consumes it with
   `{ circleSegments: env.DXF_CIRCLE_SEGMENTS }` (note the intentional unused-until-R4 state).
4. `src/modules/parts/detection/detect-parts.test.ts` + `src/modules/parts/svg/polygon-to-svg-path.test.ts`
   — unit tests (below).
5. `docs/features/04-dxf-parsing/04-dxf-parsing.md` — align the `ParsedDrawing` snippet's `sourceUnit`
   → `normalizedUnit` (refinement 1) so the parent matches the shipped type. _(This is the parent
   FT-040 doc — per the standing rule I do **not** run prettier on it; the edit is a one-field rename.)_

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `format:check` pass. `detectParts` is total
  (no throw path) — verified by the garbage/degenerate fixtures returning warnings, not exceptions.
  Determinism check: the same fixture parsed twice → deep-equal `ParsedDrawing`.

**Commit**

```
feat(parts): add pure detectParts (closed-entity → candidate + warnings) and polygonToSvgPath
```

---

## Edge Cases

- **Closed `LWPOLYLINE` (flag set)** → one CCW candidate; CW input is reversed to CCW.
- **Open polyline (flag clear, ring open)** → `OPEN_LOOP` warning, no part (never stitched).
- **Polyline flag clear but first ≈ last within `EPSILON`** → treated as closed → a candidate
  (parent's "looks closed" case).
- **Polyline with an explicitly repeated closing vertex** (`… , P0`) → trailing duplicate collapsed;
  stored ring does not repeat the first vertex.
- **Polyline with < 3 distinct points after collapse** (a line, a point, a spike) → `DEGENERATE`.
- **Collinear / zero-area ring** (`|signedArea| <= EPSILON`) → `DEGENERATE`.
- **`CIRCLE` with `radius > 0`** → `Math.max(3, circleSegments)`-gon, CCW, first vertex not repeated.
- **`CIRCLE` with `radius <= 0`** → `DEGENERATE`, no part.
- **`DXF_CIRCLE_SEGMENTS` mis-set to 1 / 2** → floored to 3 (never a degenerate poly-line "circle").
- **Empty `RawGeometry`** (no entities, no unsupported) → `ParsedDrawing { parts: [], warnings: [] }` —
  a **success** (parent: empty is `PARSED` with 0 parts).
- **Only unsupported entities** (e.g. a drawing of `LINE`s / `TEXT`) → `parts: []` +
  `UNSUPPORTED_ENTITY` warnings; still a success.
- **Duplicate handles across entities** → each entity yields its own candidate/warning (handle is
  provenance only, uniqueness not enforced — R1); ordering stays deterministic (stable sort).
- **Same DXF parsed twice** → deep-equal `ParsedDrawing` (determinism — no `Date`/random, stable sort).

---

## Test Requirements

Per the R-doc convention (Unit / Integration / E2E).

### Unit

**`geometry-ops.ts` (`geometry-ops.test.ts`):**

- `signedArea` — CCW square → `> 0`; the same square reversed (CW) → `< 0`; equal magnitudes;
  collinear points → `≈ 0`.
- `ensureCcw` — CW ring reversed to CCW; already-CCW ring returned unchanged (idempotent); vertex set
  preserved (same points, possibly reversed).
- `collapseDuplicatePoints` — adjacent points within `EPSILON` collapsed to one; a trailing point equal
  to the first dropped; a clean ring returned unchanged; points **just outside** `EPSILON` kept.
- `closesWithinTolerance` — first ≈ last (within `EPSILON`) → `true`; clearly open → `false`; fewer
  than 2 points → `false`.
- `computeBoundingBox` — correct `min/max` over a known ring, incl. negative coordinates.
- `circleToPolygon` — `n` vertices for `segments = n` (first not repeated); **first vertex at angle 0
  (`{ x: cx + r, y: cy }`)**; output is CCW; all vertices at `radius` from `center`; `segments < 3`
  floored to 3; a known 4-segment circle matches expected points (within float tolerance).

**`bySourceEntityHandle` (`part-order.test.ts`):**

- Sorts by UTF-16 code unit (`"10"` before `"2"` before `"A"` — lexicographic, not numeric-hex).
- Returns `0` for equal handles → a stable sort preserves input order (assert via a two-field fixture).
- Locale-independent (no `localeCompare`) — a fixed input yields the same order regardless of environment.

**`detectParts` (`detect-parts.test.ts`, in-memory `RawGeometry` fixtures — no library, no I/O):**

- Closed `LWPOLYLINE` (CCW) → one candidate, `sourceEntityType: "LWPOLYLINE"`, polygon CCW, correct
  bbox, right handle.
- Closed `LWPOLYLINE` given **CW** → candidate polygon normalized to **CCW**.
- Closed `POLYLINE` → candidate `sourceEntityType: "POLYLINE"`.
- **Open** polyline (flag clear, ring open) → **no part**, one `OPEN_LOOP` warning (with handle).
- Polyline **flag clear but geometrically closed** → **a candidate** (closure-by-tolerance).
- Polyline with a **repeated closing vertex** → stored polygon does **not** repeat the first vertex.
- Polyline with **< 3 distinct points** / **zero area** → **no part**, one `DEGENERATE` warning.
- `CIRCLE` (`radius > 0`) → candidate with `circleSegments` (floored ≥ 3) vertices, CCW, `sourceEntityType:
"CIRCLE"`, bbox = the enclosing square.
- `CIRCLE` (`radius <= 0`) → **no part**, one `DEGENERATE` warning.
- `unsupported: [{ type: "LINE", handle }]` → one `UNSUPPORTED_ENTITY` warning (`entityType: "LINE"`),
  no part — never dropped.
- **Empty** `RawGeometry` → `{ parts: [], warnings: [] }` (success).
- **Ordering** — a fixture with several entities (out-of-order handles) → `parts` in
  `bySourceEntityHandle` order; two entities sharing a handle → **input order preserved** (stable);
  parsing twice → **deep-equal** `ParsedDrawing` (determinism).
- **Totality** — a fixture combining every degenerate/unsupported case → `detectParts` **returns**
  (never throws); all bad entities appear as warnings.
- `normalizedUnit` carried through as `"mm"`.

**`polygonToSvgPath` (`polygon-to-svg-path.test.ts`):**

- A known square → `"M… L… L… L… Z"` with the expected coordinates and a trailing `Z`.
- Coordinates rounded to 3 dp (a `0.1 + 0.2`-style input renders `0.3`, not a float tail).
- No Y-flip — coordinates match the input polygon (orientation is R6's concern; asserted here so the
  contract is pinned).
- Empty polygon → `""`.

### Integration

- _None_ — R3 is pure, no I/O, no DB, no transport. All behavior is exercised by the unit suite against
  in-memory fixtures. (Persistence of candidates → rows is R4's `ParseService`; that's where the
  repository integration tests live.)

### E2E

- _None at R3_ — no user-facing surface yet (arrives R6).

---

## Definition of Done for R3

- [ ] `modules/parts/domain` — `Point`/`Polygon`/`BoundingBox` (geometry contract) +
      `ParsedDrawing`/`DetectedPartCandidate`/`ParseWarning`/`DetectedEntityKind`
      (`normalizedUnit`, not `sourceUnit`). Types only. _(C1)_
- [ ] `geometry-ops.ts` — `signedArea`, `ensureCcw`, `collapseDuplicatePoints`,
      `closesWithinTolerance`, `computeBoundingBox`, `circleToPolygon` (`≥ 3` floor) + `EPSILON`. _(C1)_
- [ ] `detectParts(geometry, { circleSegments }) → ParsedDrawing` — one candidate per **closed** entity
      (`LWPOLYLINE`/`POLYLINE`/`CIRCLE`); closure = flag **or** within-tolerance; CCW-normalized,
      no repeated first vertex, dup-adjacent collapsed; bbox derived once; **pure + total** (never
      throws). _(C2)_
- [ ] Unsupported → `UNSUPPORTED_ENTITY`, open → `OPEN_LOOP`, degenerate → `DEGENERATE`; nothing
      silently dropped; empty input is a success. _(C2)_
- [ ] `bySourceEntityHandle` shared comparator in `domain/part-order.ts` — UTF-16 code-unit order (no
      `localeCompare`), stable on equal handles; R3 sorts through it, R4's `listDetected` reuses it
      (app-side sort, no DB-collation dependence). _(C1)_
- [ ] Deterministic: parts + warnings sorted via the shared comparator; same DXF → deep-equal
      `ParsedDrawing`; equal handles keep input order. _(C2)_
- [ ] `polygonToSvgPath(polygon) → d` string (3-dp, no Y-flip, `""` on empty). _(C2)_
- [ ] `modules/parts` imports **no** `dxf-parser`, `@/server/di`, `@/server/db`, or `@/config/env`
      (grep clean); only the `RawGeometry` **type** from `@/server/dxf`. Not wired into `di.ts`
      (intentional — R4). _(C1/C2)_
- [ ] Parent `04-dxf-parsing.md` `ParsedDrawing` snippet aligned to `normalizedUnit`. _(C2)_
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass.

**Status: R3 COMPLETE (2026-07-05) — both commits implemented; uncommitted (user commits).**

> **Next:** R4 — `DetectedPartRepository` + `ConfirmedPartRepository` + `ParseService` (the only
> part-writer: owner-check → parse lock → `StorageService.get` → `DxfParser.parse` → `detectParts` →
> persist atomically) + DI wiring (inject `DxfParser` with the R2 caps, `detectParts` with
> `DXF_CIRCLE_SEGMENTS`). Ordering is already locked: `listDetected` fetches then sorts in-process via
> the shared `bySourceEntityHandle` — **no** reliance on `ORDER BY`/Postgres collation.
