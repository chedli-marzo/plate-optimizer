# FT-120 — Universal Shape Support (curves + segment stitching)

**Status:** R1 + R2 + R3 + R4 COMPLETE — branch `feat/ft-120-r1-curves` off
`feat/ft-120-shape-support`, uncommitted (user commits). Feature done. Direction approved; spec revised
after correctness review + library verification.

**Depends on:** FT-040 (parse pipeline — `DxfParser` → `RawGeometry` → `detectParts` → `ParsedDrawing`;
`DXF_CIRCLE_SEGMENTS`; `DetectedPart` schema + `DetectedEntityType` enum). No other feature depends on it.
**Core modules:** `server/dxf` (parser extraction), `modules/parts/detection` (tessellation +
`assemble-loops` topology), `prisma/schema/parts.prisma`. **Last Updated:** 2026-08-20.

> **R1 as-built (curves):** migration `20260820120000_add_shape_entity_types` (ELLIPSE/SPLINE);
> parser extracts `RawArc`/`RawEllipse`/`RawSpline`; primitives `arcToPolyline`/`ellipseToPolygon`/
> `bsplineToPolyline` (de Boor, non-rational); full ellipse + closed non-rational spline → parts;
> rational/periodic/fit-point → `SPLINE_UNSUPPORTED`. `north-arrow-2.dxf` flipped (33 periodic splines
> → 0 parts, `SPLINE_UNSUPPORTED`).
>
> **R2 as-built (stitching):** migration `20260820140000_add_stitched_provenance` (STITCHED enum +
> `sourceEntityHandles` column); parser extracts `RawLine`; `assemble-loops.ts` (node clustering via
> grid hash + Euclidean equality, exact-duplicate dedup, degree classification → `AMBIGUOUS_JUNCTION`,
> cycle walk, self-intersection → `DEGENERATE`, containment → `INNER_LOOP_UNSUPPORTED`); `detectParts`
> is now a router feeding open segments (LINE/ARC/elliptical-arc/open-spline/open-polyline) to the
> assembler; STITCHED parts carry all handles (`sourceEntityHandles`), primary = min. `LOOP_TOLERANCE`
> env (0.01 mm) wired at DI. Real `lines-elipse.dxf` fixture: 96 loose LINEs → 1 clean STITCHED part.
>
> **R3 as-built (bulge):** parser carries per-vertex `bulge` (group 42, unscaled) on `RawPolylineVertex`;
> `bulgeToArcPoints`/`arcThrough`/`expandPolylineBulges` in `geometry-ops` (sagitta anchored on the RIGHT
> normal → DXF sign: positive bulge sweeps CCW around the arc centre = bends below a left→right chord,
> pinned by test); `detectPolyline` tessellates bulged segments before ring/segment handling. No schema
> change.
>
> **R4 as-built (wrap-up):** tessellation-output caps `MAX_TESSELLATED_VERTICES_PER_ENTITY` (10 000) +
> `MAX_TESSELLATED_VERTICES_PER_DRAWING` (200 000) env, wired at DI; `detectParts` drops a part over the
> per-entity ceiling — or once the per-drawing total is spent — as a `TOO_COMPLEX` **warning** (kept
> total: detection never throws / returns `Result`, so a hard fail would break the `detect` port
> contract). Per-primitive generation is already bounded by the fixed `DXF_CIRCLE_SEGMENTS` count, so
> the caps bound what is RETURNED to persistence/rendering, not intermediate generation. Docs reconciled
> (`04-dxf-parsing.md` invariants, `features.md`). No schema change. Gate: typecheck ✓ lint ✓ build ✓.

> Turns the MVP's three-entity parser (`CIRCLE` / `LWPOLYLINE` / `POLYLINE`, closed-only) into one
> that produces a manufacturing part from **any** DXF outline: curves (`ELLIPSE`, `SPLINE`, polyline
> bulge arcs) and outlines drawn as **loose `LINE` / `ARC` segments** stitched into closed loops.
> This is the deferred feature FT-040 explicitly carved out — see `04-dxf-parsing.md` § Pipeline &
> Invariants.

---

## Contract-change scope (corrected — this is NOT persistence-free)

The downstream **nesting contract is unchanged** — a part is still one closed CCW `Polygon`; the
engine (FT-060), results (FT-070), reports (FT-080) are untouched. But the **parts domain + its
persistence do change**, verified against the code:

- **`DetectedEntityType` enum** (`parts.prisma:25`, `DetectedEntityKind` mirror in
  `domain/parsed-drawing.ts:13`) gains `ELLIPSE`, `SPLINE`, `STITCHED` → **enum migration**.
- **`sourceEntityHandle String`** (`parts.prisma:29`) is single + the ordering index
  `@@index([uploadedFileId, sourceEntityHandle])`. A stitched part comes from **many** handles, so
  add **`sourceEntityHandles String[]`** (full provenance) and keep `sourceEntityHandle` = the
  **min** handle (the deterministic ordering/seed key, index preserved) → **column migration**.
- **`RawEntity` union** (`server/dxf/types.ts`), **`ParseWarning` union**
  (`domain/parsed-drawing.ts:39`), and **env** all grow.

**Precise claim:** _no nesting-contract or downstream-consumer change; parts-domain types + a
persistence migration (enum values + one provenance column) DO change._

---

## Why the work is still confined to the parse layer

Downstream is polygon-only; nothing knows how the polygon was born. The `CIRCLE` path already proves
the seam end-to-end (parser emits `center`/`radius`; detection tessellates via `circleToPolygon`).
Every new shape follows the same two-step seam:

```text
R2 parser  : DXF entity ─▶ RawEntity (faithful raw params, mm-scaled, NO geometry math)
R3 detect  : RawEntity  ─▶ closed CCW Polygon  ─▶ DetectedPartCandidate
```

### Detection topology (architectural boundary)

`detect-parts.ts` becomes a **router**, not a bag of special cases. Segment→loop logic lives in its
own genuine topology component `assemble-loops.ts`:

```text
RawEntity[]
   ├── closed entities ───────────────► entity → geometry
   │      ├── CIRCLE  → polygon
   │      ├── ELLIPSE (full) → polygon
   │      └── SPLINE (closed, supported repr) → polygon
   │
   └── open entities  (LINE, ARC, elliptical arc, open SPLINE)
                 │
                 ▼   segments → topology → geometry
          assembleLoops()
                 │  spatial index → deterministic traversal → ring validation →
                 │  self-intersection check → containment classification → provenance aggregation
                 ▼
          DetectedPartCandidate[]   (+ warnings for junctions / open / holes / degenerate)
```

Boundary: `entity → geometry` for closed kinds; `segments → topology → geometry` for open kinds.

---

## Two distinct problems

| #     | Problem                     | DXF entities                                                       | Approach                           |
| ----- | --------------------------- | ------------------------------------------------------------------ | ---------------------------------- |
| **A** | **Self-closed curves**      | `ELLIPSE` (full), closed supported `SPLINE`, polyline `bulge` arcs | Tessellate → vertices              |
| **B** | **Loose boundary segments** | `LINE`, `ARC`, elliptical arc, open `SPLINE`                       | Stitch endpoints into closed rings |

Motivating drawing hits both: ellipse + spline blob (A); trapezoid as four `LINE`s (B — logged
`LINE · handle 97/98/99`).

---

## Non-goals (deferred)

- **Holes as manufacturing features.** Inner loops are **detected and classified** (containment) but
  **not passed downstream** — surfaced as `INNER_LOOP_UNSUPPORTED`. The part model stays a single
  outer `Polygon`. Real hole support is a separate FT (touches nesting geometry).
- **Rational / periodic / fit-point-only SPLINEs** in R1 — preserved in the raw model but produce
  `SPLINE_UNSUPPORTED`, never a silent wrong approximation. (Later R may add rational eval.)
- **`INSERT`/blocks, `TEXT`, `HATCH`, dimensions** → stay `UNSUPPORTED_ENTITY`.
- **3D** — Z projected away as today.
- **Repairing** self-intersecting or overlapping geometry — flagged, never fixed.

---

## Requirement split

Build-dependency order; each R a branch off `feat/ft-120-shape-support`, each section one commit
(FT-050+ workflow). Recommended execution = numeric order; **R2 is the main production capability**,
R1 is its prerequisite (`arcToPolyline` is shared infrastructure).

### R1 — Raw curve support + curve primitives (no stitched loops yet)

**Delivers:** `ELLIPSE` (full) and closed **non-rational control-point** `SPLINE` become parts; the
tessellation primitives; the enum migration. Open kinds are **extracted** but still warn until R2.

- **Migration:** `DetectedEntityType` += `ELLIPSE`, `SPLINE` (STITCHED added in R2 with its column).
- **R2 parser** — add to `RawEntity`, faithful + mm-scaled, **no math**:
  - `RawEllipse` — `center`, `majorAxisEndpoint` (relative), `axisRatio`, `startParam`, `endParam`.
  - `RawArc` — `center`, `radius`, `startAngle`, `endAngle` (**radians** — `dxf-parser` already
    converts the file's degrees; see § Angle).
  - `RawSpline` — preserve what the library exposes: `controlPoints`, `knots`, `degree`, `closed`,
    `periodic`, `rational` (flag), `fitPoints?`. **⚠️ Library gap (verified in `dxf-parser@1.1.2`):
    control-point weights (group code 41) are NOT parsed — a `rational` spline arrives with the flag
    set but no weights, so it is un-evaluable. `RawSpline` therefore carries NO `weights` field, and
    `rational: true` → `SPLINE_UNSUPPORTED` unconditionally** (correct evaluation is impossible
    without a parser change). The parser still decides nothing; R3 decides what it can evaluate.
- **R3 primitives** (`geometry-ops.ts`), each unit-tested:
  - `ellipseToPolygon(ellipse, segments)` — full ellipse → N-gon, parametric, CCW.
  - `arcToPolyline(arc, segments)` — arc → **open** chain; contract in § Angle & endpoint guarantees.
  - `splineToPolyline(spline, options)` — **explicitly scoped**: non-rational B-spline via de Boor
    (Bézier is the special case). **Rational (`weights` present), periodic, or fit-point-only →
    return an "unsupported representation" signal**, not an approximation. Document the exact
    supported representations at the function contract.
- **R3 router:** full ellipse / closed-supported spline → `candidate`. `ARC` / elliptical arc /
  open or unsupported spline → open-segment path (warns until R2; unsupported spline repr →
  `SPLINE_UNSUPPORTED`).
- **Complexity — incremental, never post-hoc** (see § DoS). Per-entity ceiling enforced _inside_ each
  tessellator as points are generated.

**Edge cases:** degenerate axis ratio / zero radius → `DEGENERATE`; spline `closed` flag set but ends
diverge > tolerance → `SPLINE_UNSUPPORTED` or `OPEN_LOOP`; knot/degree inconsistency → `DEGENERATE`.

### R2 — Loop assembly (the main feature)

**Delivers:** the highest-value unlock — line/arc outlines stitched into parts (the trapezoid + most
real CAD exports). New file `detection/assemble-loops.ts` — pure, total, never throws.

- **Migration:** `DetectedEntityType += STITCHED`; add `sourceEntityHandles String[]` to
  `DetectedPart`; `sourceEntityHandle` stays = min handle (ordering index unchanged).
- **R2 parser:** add `RawLine` (`start`, `end`).
- **Algorithm:**
  1. **Edges.** Each open segment → a directed edge with two endpoints. `LINE` = its ends; `ARC` /
     elliptical arc = `arcToPolyline` chain (keep interior points; adjacency keyed on the two ends).
  2. **Endpoint index = acceleration only.** Spatial hash buckets snapped to `LOOP_TOLERANCE`, but
     equality is decided by **actual Euclidean distance ≤ `LOOP_TOLERANCE`**, not bucket identity.
     `LOOP_TOLERANCE` = **max endpoint distance permitted to stitch** (not "snap coordinates").
  3. **Duplicate / overlap policy** (before traversal): **exact duplicate edges deduplicated**;
     **partial-overlap / collinear-overlapping edges → `AMBIGUOUS_JUNCTION` / `DEGENERATE`**, never
     used to build a part.
  4. **Node degree semantics:** `0` isolated → drop; `1` open endpoint → its component is
     `OPEN_LOOP`; `2` deterministic continuation; **`>2` → `AMBIGUOUS_JUNCTION`, never guess an edge**.
  5. **Walk** each component of degree-2 nodes into a closed ring; concatenate chains, drop the seam
     duplicate.
  6. **Validate each ring:** `collapseDuplicatePoints`, `|signedArea| > EPSILON`, `ensureCcw`, and
     **self-intersection test → `DEGENERATE`** (endpoint stitching cannot catch a mid-span crossing,
     so the assembled ring is explicitly checked for simplicity).
  7. **Containment classification** (not "largest ring"): build **all** valid rings, compute the
     containment tree (point-in-polygon of a representative vertex). **Rings with no container →
     candidate parts.** **Rings contained by a candidate → `INNER_LOOP_UNSUPPORTED`** (not passed
     downstream). Handles `outer ⊃ inner ⊃ inner-inner` (alternating fill by depth is out of scope —
     any contained ring warns) and independent `partA+holeA`, `partB+holeB` correctly.
  8. **Provenance aggregation:** `sourceEntityType: "STITCHED"`, `sourceEntityHandles` = **all**
     contributing handles (sorted), `sourceEntityHandle` = their min.

**Edge cases:** multiple disjoint loops → multiple parts; CW loop → CCW output; sub-tolerance gap
closes, super-tolerance gap → `OPEN_LOOP`; branching junction → `AMBIGUOUS_JUNCTION`; mid-span
crossing → `DEGENERATE`; duplicate/overlapping edges per policy above.

### R3 — Polyline bulge arcs (quality fix)

**Delivers:** correct geometry for arced polylines (a `LWPOLYLINE` vertex `bulge` = arc tangent,
currently read as a straight chord → silently wrong).

- **R2 parser:** extract per-vertex `bulge` onto `RawPolyline.vertices` (currently dropped).
- **R3:** `bulge ≠ 0` segment → replace the chord with `arcToPolyline` derived from the bulge; zero
  bulge unchanged. **DXF bulge sign convention must be verified against our CCW/coordinate
  convention with a reference fixture — not implemented from memory.**

### R4 — Wiring, config, i18n, docs, wrap-up

- **env** (`config/env.ts`, injected at `server/di.ts`, never read in pure modules):
  `LOOP_TOLERANCE` (mm, default 0.01); `MAX_TESSELLATED_VERTICES_PER_ENTITY`;
  `MAX_TESSELLATED_VERTICES_PER_DRAWING`; reuse `DXF_CIRCLE_SEGMENTS` as the shared curve segment
  count.
- **Warnings:** add `AMBIGUOUS_JUNCTION`, `SPLINE_UNSUPPORTED`, `INNER_LOOP_UNSUPPORTED` to the union
  - presentation map (`detected-entity-presentation.ts`) + `en.json`/`fr.json` parity.
- **Fixtures** (`modules/parts/__fixtures__`): ellipse, closed non-rational spline, rational spline
  (→ `SPLINE_UNSUPPORTED`), line-stitched trapezoid, arc+line loop, bulge polyline (+ reference for
  each sign), branching junction, nested outer+inner, two independent part+hole pairs. `north-arrow-2.dxf`
  flips "0 parts" → "detected" — update its pinned expectation.
- **Docs:** update `04-dxf-parsing.md` § Invariants (below) + `features.md`; ADR only if a spline dep
  is added (default: none — hand-rolled).

---

## Angle & endpoint guarantees (arc / elliptical arc)

Lock at the R2/R3 boundary:

- **Radians** cross the boundary — `dxf-parser` pre-converts `ARC` angles from the file's degrees
  (`arc.js`: `Math.PI/180 * value`), and `ELLIPSE` `startAngle`/`endAngle` (group 41/42) are native
  radians. R3 receives radians directly; no unit conversion in R3.
- **CCW** from `startAngle` to `endAngle`; **wrap across 0**: `start=2π−0.17, end=0.17` = a **~20° CCW**
  arc, never the reflex −340°. Arcs > π and the full-circle case (`0 → 2π`, e.g. a full ellipse)
  follow the same rule.
- **Exact endpoints forced:** `arcToPolyline(...)[0]` === evaluated start point and `[last]` ===
  evaluated end point — pinned, not left to float accumulation (so stitching adjacency is exact).

---

## Invariant changes (reconcile in `04-dxf-parsing.md`)

- ~~"One closed entity = one detected part."~~ → **"One closed _loop_ = one detected part"** (a loop =
  a single closed entity or a stitched chain).
- ~~"Supported entity set = LWPOLYLINE / POLYLINE / CIRCLE."~~ → add `ELLIPSE`, `SPLINE` (supported
  reprs), `ARC`, `LINE`; `UNSUPPORTED_ENTITY` narrows to non-geometric kinds.
- Still load-bearing: never execute bytes; DoS caps gate cost; detection pure + total;
  `DetectedPart` read-only; confirm copies stored geometry.

---

## DoS / complexity (must be incremental)

Tessellation and stitching **multiply** vertices — a small file can explode in output points.

- **Enforce during generation, never after.** Inside each tessellator:
  `if (generated >= MAX_TESSELLATED_VERTICES_PER_ENTITY) return TOO_COMPLEX` **before** pushing the
  next point — never generate 10M points then check.
- **Two ceilings:** per-entity **and** per-drawing (`MAX_TESSELLATED_VERTICES_PER_DRAWING`) — 500
  individually-valid curves can still overwhelm.
- **Spline subdivision depth / segment count is bounded by config, never by file-supplied values.**
- Existing entity/vertex caps still gate **before** tessellation. Parse stays synchronous within the
  serverless budget.

---

## Test Requirements

**Unit** (the bulk — all pure):

- `geometry-ops`: `ellipseToPolygon` (count, on-curve tolerance, CCW, degenerate ratio);
  `arcToPolyline` (exact first/last, CCW, 0°-crossing, >180°, full-circle); `splineToPolyline`
  (known control pts → samples; **rational/periodic/fit-point → unsupported signal**, never wrong
  points; closed vs open).
- `assemble-loops`: 4 lines → square; arc+line loop; two disjoint loops → 2 parts; CW → CCW;
  sub-/super-tolerance gap; degree-3 → `AMBIGUOUS_JUNCTION`; **mid-span crossing → `DEGENERATE`**;
  exact-duplicate edges deduped; **partial overlap → ambiguous/degenerate**; **distance check beats
  bucket collision** (two endpoints in one bucket but > tolerance apart do NOT merge); nested
  outer+inner → part + `INNER_LOOP_UNSUPPORTED`; independent part+hole pairs classified by
  containment; provenance = all handles, min as seed.
- `bulge`: positive, negative, small arc, semicircle (180°), closed polyline, bulge on final→first
  segment, zero bulge, mixed bulge/straight — **each vs. a reference fixture** (sign convention).
- `dxf-parser`: each new entity extracted with mm-scaled params; spline weights/periodic/fit-points
  preserved; bulge preserved; `$INSUNITS` scaling applies.
- DoS: per-entity + per-drawing ceilings trip `TOO_COMPLEX` incrementally.

**Integration:** real fixtures through `ParseService` → expected `ParsedDrawing` (parts + warnings),
incl. flipped `north-arrow-2.dxf` and `sourceEntityHandles` persistence round-trip.

**E2E:** upload line-stitched-trapezoid → review shows the part → confirm → appears in nesting.

---

## Decisions (locked)

| Decision                    | Locked choice                                                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spline implementation       | Hand-rolled de Boor, **zero deps**                                                                                                                      |
| Supported spline reprs (R1) | Non-rational control-point B-spline (closed→part / open→stitch); **rational (no weights available) / periodic / fit-point-only → `SPLINE_UNSUPPORTED`** |
| Rational weights            | **Not available** — `dxf-parser@1.1.2` drops group-41 weights; `rational: true` → `SPLINE_UNSUPPORTED` (forced, not a choice)                           |
| Adaptive tessellation       | No for R1 — fixed count                                                                                                                                 |
| Segment count               | Reuse `DXF_CIRCLE_SEGMENTS`                                                                                                                             |
| Endpoint matching           | Spatial hash accel + **actual Euclidean distance** check                                                                                                |
| `LOOP_TOLERANCE`            | Max stitch distance, default **0.01 mm**, configurable                                                                                                  |
| Junction degree > 2         | `AMBIGUOUS_JUNCTION`, never guess                                                                                                                       |
| Self-intersection           | Reject as `DEGENERATE` (post-assembly simplicity check)                                                                                                 |
| Duplicate edges             | Exact duplicates deduped; partial overlaps → ambiguous/degenerate                                                                                       |
| Nested loops                | Containment classification: uncontained → part, contained → `INNER_LOOP_UNSUPPORTED`                                                                    |
| Provenance                  | `STITCHED` + `sourceEntityHandles[]` (all), `sourceEntityHandle` = min (ordering key)                                                                   |
| Complexity guard            | Incremental during generation; per-entity **and** per-drawing ceilings                                                                                  |
| Angles                      | Radians at boundary (library pre-converts arc; ellipse native); CCW; exact endpoints forced                                                             |
| Holes                       | Deferred                                                                                                                                                |
| Persistence                 | Enum values + `sourceEntityHandles` column migrate; **no nesting-contract change**                                                                      |

**Verdict:** architecture approved; spec revised to lock correctness (spline representations,
incremental DoS caps, distance-based stitching, self-intersection, containment, full provenance,
angle convention). R1 → R2 → R3 → R4 is the build order; R2 is the primary capability.
