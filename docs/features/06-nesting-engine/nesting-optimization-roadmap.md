# Nesting Optimization — Roadmap User Stories

**Status:** 📋 Roadmap (proposed, no code yet) — written 2026-08-20
**Goal:** reduce **material consumption and cost**. Explicitly **not** CNC cut-process optimization
(no tool path, cut sequencing, or common-line cutting).
**Grounded in:** [nesting-optimization-analysis.md](nesting-optimization-analysis.md) (read of the
shipped engine) and [06-nesting-engine.md](06-nesting-engine.md) (FT-060 spec).

> Sequence: **Correctness → Foundation (benchmark + multi-start) → Multi-format → True-shape →
> Search/packing.** Each optimization step is **evidence-gated** by the FT-140 benchmark harness — a
> change ships only if it measurably reduces material/cost on the corpus. User-story format matches
> `docs/features/main.md`.

**Cross-cutting constraints (apply to every FT below):**

- **Determinism + audit** — the packer stays pure/deterministic; any new choice point (ordering,
  format, strategy) is recorded in `RunSnapshot` and every algorithm change bumps `ALGORITHM_VERSION`.
  Past `NestingJob`s remain immutable and reproducible.
- **Time budget** — runs are synchronous; multi-start (× orderings) and multi-format (× formats)
  multiply packing cost, so candidate counts are capped alongside `MAX_NESTING_PARTS`.

---

# FT-130 — Per-Part Material & Thickness Correctness

**Status:** ✅ Done (2026-08-20) — backend guard + part-thickness weight + enumerated UI error. No
schema/migration (`ConfirmedPart` already carries `material`/`thickness`); `SNAPSHOT_VERSION` 1→2 so the
part-driven weight is reproducible; `ALGORITHM_VERSION` unchanged (packer output identical).
**Priority:** P0 (correctness) · **Depends on:** FT-060 (engine), FT-040 (`ConfirmedPart.material`,
`.thickness`) · **Blocks:** FT-160.

## User Story

As a fabrication engineer, I want the engine to never nest parts of different material or thickness
onto the same sheet, so that a plan I receive is always physically cuttable.

## Scope

- Group confirmed parts by **(material, thickness)** before nesting.
- **Interim rule:** if a project's confirmed parts mix material/thickness, **reject the run** with a
  clear, actionable error (which parts differ) — no silent, physically-invalid nest.
- Weight/cost use the **part's** thickness/material, not only `NestingParameters` — remove the current
  silent fallback (analysis § 1.3, last row).
- Out of scope (deferred to FT-160): producing several result sets in one run for mixed groups; the
  interim is reject-then-guide.

## Delivers

A guarantee that every nesting result is material- and thickness-consistent.

## Exit Criteria

- A project mixing material or thickness cannot produce a `DONE` nesting job; it returns a typed,
  translated error naming the conflict.
- A single-group project nests exactly as before (no regression on the benchmark corpus once FT-140
  exists; until then, existing FT-060 tests stay green).
- Weight for a uniform-thickness project is computed from the part thickness and matches the prior
  value when part thickness == parameter thickness.

## As built

- **Guard:** `nestingService.run` computes the distinct `(material, thickness)` groups (sorted material
  ASC → thickness ASC) right after the empty-parts check; > 1 group ⇒ `MIXED_MATERIAL_THICKNESS`, **no
  job persisted**. The sorted groups ride on the error (`stockGroups`) and surface as an enumerated ICU
  message: _"Mixed material/thickness: Steel 6 mm, Aluminium 3 mm — all parts must share one…"_.
- **Weight:** `computeMetrics` takes an explicit `thickness` (the group's uniform part thickness), used
  for both part and stock weight — the `parameters.sheetThickness` fallback is gone. **Density stays
  project-level** (`parameters.materialDensity`); per-material density is deferred (see the analysis
  note below).
- **Audit:** `SnapshotPart` now carries `material` + `thickness`; `SNAPSHOT_VERSION` 1→2.
  `ALGORITHM_VERSION` untouched — the packer output is byte-identical.
- **Out of scope, unchanged:** mixed groups still reject rather than producing several result sets (that
  is FT-160).

---

# FT-140 — Nesting Benchmark Harness

**Status:** ✅ Done (2026-08-20) — deterministic `runBenchmark` over a synthesized corpus, committed
baseline snapshot, `pnpm bench:nesting` scoreboard. Internal tooling only (no schema/UI). Baseline
(`fast-v1`): **5 sets · 15 sheets · 64.1 % mean util**.
**Priority:** P1 (foundation — do first) · **Depends on:** FT-060 · **Blocks:** FT-150, FT-170, FT-190.

## User Story

As the engineering team, I want a repeatable way to measure nesting quality across a corpus of real
part sets, so that every future optimization change can be accepted or rejected on evidence rather
than intuition.

## Scope

- A **corpus** of representative part sets (varied part counts, sizes, aspect ratios; real DXF-derived
  geometry) checked into the repo as fixtures.
- A **deterministic harness** (script/test) that runs the engine over the corpus and reports, per set
  and in aggregate: **sheet count, utilization, waste, material cost**, and run time — tagged by
  `ALGORITHM_VERSION`.
- Baseline numbers for the shipped skyline packer recorded as the reference.
- No product-surface/UI change; this is internal tooling.

## Delivers

An objective, versioned scoreboard for nesting quality — the gate for FT-150/170/190.

## Exit Criteria

- `pnpm <bench script>` produces a stable, deterministic report (same input + version ⇒ identical
  numbers).
- The current engine's baseline is captured and committed.
- A one-line summary (aggregate utilization + total sheets) is easy to diff between two runs.

## As built

Lives in `src/modules/nesting/benchmark/` (in-module, so importing the strategy/metrics respects the
ESLint boundaries):

- **`corpus.ts`** — named, **synthesized** part-sets (`small-plates`, `mixed-rectangles`, `large-plates`,
  `tall-strips`, `circles`; FT-150 added `mixed-heterogeneous`). An integrity test guards non-empty, unique
  names, valid parts, and that each part fits the usable sheet (never `PART_TOO_LARGE`).
- **`run-benchmark.ts`** — pure `runBenchmark(corpus)` drives the **same** pipeline as the service
  (inset by `edgeMargin` → `rectanglePackingStrategy.pack` → `computeMetrics` → `calculateCost`) with no
  I/O, plus `formatReport` for the scoreboard. Tagged by `ALGORITHM_VERSION`.
- **`benchmark.test.ts`** — determinism + a committed **baseline snapshot** (the regression gate).
- **`pnpm bench:nesting`** — prints the scoreboard (needs `--disable-console-intercept`, wired into the
  script) and gates the snapshot.

**Decisions**

- **Synthesized, not DXF-derived** (deviates from the scope's wording, agreed with the user): the corpus
  is self-contained and byte-reproducible, with no coupling to the parser or object storage. DXF-derived
  sets are an easy additive follow-up behind the same `BenchmarkSet` shape.
- **Run time is excluded from the deterministic report/baseline** — timing is machine-dependent and would
  break "same input + version ⇒ identical numbers." (The CLI can print wall-clock separately.)
- **Small 800 × 600 benchmark sheet (not the 3000 × 1500 default).** The first baseline exposed that on a
  large sheet every set fit on **one** sheet, making utilization = area ÷ sheet-area — packing-independent,
  so the gate was blind to the very improvements it exists to measure. The small sheet forces each set to
  spill across **~3 sheets**, so sheet count and utilization respond to packing quality.

**Baseline:** originally `fast-v1` (5 sets · 15 sheets · 64.1 % util). **FT-150 rebaselined it to
`fast-v2`** and added a 6th `mixed-heterogeneous` set (6 sets · 17 sheets · 65.4 % util). `circles` sits at
41.8 % utilization (bbox packing wastes the corners) — the clearest true-shape (FT-170) target. Update the
snapshot **deliberately**, with an `ALGORITHM_VERSION` bump, when an optimization is meant to move these
numbers.

---

# FT-150 — Multi-Start Nesting & Scoring

**Status:** ✅ Done (2026-08-20) — packs under 4 orderings, keeps the fewest-sheets plan. `ALGORITHM_VERSION`
`fast-v1 → fast-v2`. Benchmark-proven on the corpus: **18 → 17 sheets** (a whole sheet saved on the
heterogeneous set, 3 → 2), utilization up, no per-set regression, **runtime 2.2×** (bounded, gated).
**Priority:** P1 (foundation) · **Depends on:** FT-140 (must prove the gain), FT-130 (grouping).

## User Story

As a fabrication engineer, I want the engine to try several layouts and keep the best one, so that I
consistently use fewer sheets without doing anything differently.

## Scope

- Pack the same input under **several deterministic orderings** (e.g. bbox-area desc, height desc,
  width desc, perimeter desc) and keep the best result.
- **Scoring** (single format): **fewest sheets → highest utilization → deterministic tie-break** (the
  full cost→sheets→utilization hierarchy only diverges across formats, so it activates in FT-160).
- Record the **winning ordering** in `RunSnapshot`; bump `ALGORITHM_VERSION`.
- Cap the number of orderings (≈4) to stay within the sync time budget.

## Delivers

A few points of utilization / occasional whole-sheet savings, at ~linear extra cost, fully
deterministic.

## Exit Criteria

- On the FT-140 corpus, aggregate sheet count is **≤** baseline and utilization **≥** baseline (net
  improvement, no set regresses materially).
- Re-running the same job yields a byte-identical plan; the chosen ordering is auditable in the snapshot.
- Run time stays within the serverless budget for a `MAX_NESTING_PARTS` job.

## As built

- **Orderings** (`strategy/ordering.ts`): `ORDERINGS` = the 4 fixed rules **in priority order** —
  `bboxAreaDesc`, `heightDesc`, `widthDesc`, `perimeterDesc` — via a generic `orderBy(parts, ordering)`.
  The array index **is** the tie-break priority. `OrderingName` lives in `constants/nesting-algorithm.ts`
  so the domain snapshot types its field without importing the strategy.
- **Multi-start packer** (`strategy/rectangle-packing-strategy.ts`): extracted the ordering-agnostic
  `packItems`; `packOrdered(input, name)` packs one ordering (exported for the benchmark/tests); `pack`
  runs **all 4** and keeps the plan with the **fewest sheets**, replacing only on a strict `<` so the
  **lowest-priority-index ordering wins ties**. Exactly `ORDERINGS.length` packs — the bounded ~4× work.
- **Scoring = fewest sheets, priority tie-break.** In a single sheet format, Σ part area and sheet area are
  fixed, so fewer sheets ⇒ strictly higher utilization — utilization adds no information as a tie-breaker
  and is deliberately **not** used. (The full cost → sheets → utilization hierarchy activates across
  formats in FT-160.)
- **Audit:** the winning ordering rides on `NestingPlan.ordering`; the service records it in
  `RunSnapshot.ordering` (widened to `OrderingName`). A FAILED (`PART_TOO_LARGE`, no-pack) job keeps the
  priority-0 default. `ALGORITHM_VERSION` bumped `fast-v1 → fast-v2` (packing output can change); old jobs
  stay `fast-v1` and reproducible.
- **Evidence (the real proof, per the FT-140 gate):** the crafted strategy tests prove multi-start
  _selects_ the best ordering; the benchmark proves it is _useful_ — single-start (fast-v1) vs multi-start
  (fast-v2) on the corpus: **18 → 17 sheets**, mean utilization up, no per-set regression. The gain comes
  from the `mixed-heterogeneous` set (**3 → 2 sheets**); the 5 single-part-type sets are unaffected because
  ordering is irrelevant when all parts are identical.
- **Runtime gate (added at review):** multi-start trades computation for layout, so a test measures
  single vs multi over the corpus and guards **ratio < 10×** (structurally ~4×; measured **2.2×**) and a
  generous absolute ceiling, printed under `pnpm bench:nesting`. The hard determinism bound is the exact
  `ORDERINGS.length` pack count.
- **Corpus note:** FT-150 exposed that the FT-140 corpus was mostly single-part-type sets (ordering-blind),
  so it added a representative `mixed-heterogeneous` set — the ordering-sensitive case FFD loses on.

---

# FT-160 — Multiple Sheet Formats (Option A: pick the best format)

**Priority:** P2 (stock optimization) · **Depends on:** FT-130 (grouping), FT-150 (scoring),
FT-140 (evidence).

## User Story

As a fabrication engineer with more than one stock size, I want the app to nest my parts on each
available format and automatically choose the cheapest, so that I buy the least material — and I want
to see the alternatives it considered.

## Scope

- **Stock library** owned by the **user** (reusable across projects): label, width, height, thickness,
  material, `pricePerSheet`, active flag. CRUD in settings.
- Per project: nest against every **active, matching (material, thickness)** stock format that the
  parts fit; each format nested **independently** (no packer change — Option A).
- **Scoring across formats:** **lowest material cost → fewest sheets → highest utilization →
  deterministic id tie-break.** Formats where a part cannot fit are skipped, not fatal; `PART_TOO_LARGE`
  only when **no** format fits.
- Persist the chosen `sheetStockId` + a snapshot of the winning width/height/price; record **all**
  candidates and scores in `RunSnapshot`. Bump `SNAPSHOT_VERSION` + `ALGORITHM_VERSION`.
- **Result view:** a comparison table of formats (sheets / utilization / cost) with the winner marked.
- `NestingParameters` sheet fields become the fallback "single format" (or seed a stock row) — migration
  decision resolved here.

## Delivers

Automatic cheapest-format selection with a transparent, auditable comparison.

## Exit Criteria

- A project with ≥2 matching formats nests each and selects the winner per the scoring order; the
  result view shows every candidate with the winner marked.
- The chosen format and all candidate scores are reconstructable from `RunSnapshot`.
- A project with one format behaves exactly as FT-150 (no regression).
- Total candidate packs (orderings × formats) stay capped within the time budget.

## As built

- **Stock library** (`SheetStock`, user-owned, cascade on `User`): label, width/height/thickness,
  material, nullable `pricePerSheet`, `isActive`, `@@index([userId, isActive])`. Full CRUD in settings —
  validator (`sheet-stock-validators.ts`) → repository (`{ id, userId }`-scoped single-row ops) → service
  (`createSheetStockService`, no ownership port: the session user is always the owner) → `stock.*` UI
  (`stock-library`, `stock-form-dialog`, `stock-fields-form`, `delete-stock-button`) + en/fr messages.
- **Engine selection** (`nesting.service.ts`): the run builds a `FormatSpec` per **active, matching
  (material, thickness)** stock format, plus a single **"Project default"** fallback spec from the
  project's `NestingParameters` sheet fields when **no** stock format matches. Each spec is packed
  **independently** through the unchanged multi-start packer (`evaluate(spec)` → `null` if any part does
  not fit that sheet). `compareCandidates` orders `(cost ?? Infinity) → sheets asc → utilization desc →
id asc`; the winner is `evaluated[0]`. `PART_TOO_LARGE` (FAILED job) only when **no** spec fits.
- **`ALGORITHM_VERSION` deliberately NOT bumped** (stays `fast-v2`). Option A nests each format through the
  **byte-identical** packer — the placement algorithm did not change, only which sheet dims are fed in — so
  bumping it would spuriously rebaseline the FT-140 benchmark. Only **`SNAPSHOT_VERSION` 2 → 3** changed
  (the snapshot gained `format` + `candidates`). The corpus has no stock formats, so every benchmark run
  takes the fallback path and the baseline stays **17 sheets** — the no-regression proof.
- **Snapshot** (`run-snapshot.ts`, v3): `+ format: ChosenFormat | null` (winner: `sheetStockId`, label,
  dims, snapshotted `pricePerSheet`) and `+ candidates: FormatCandidate[]` (every evaluated format with its
  sheets / utilization / cost, **best-first** — `candidates[0]` is the winner). `parameters` now carries the
  **winning format's** effective sheet dims so the viewer/report draw the right sheet. `format`/`candidates`
  are `null`/`[]` on a FAILED job.
- **Provenance + cost** (`NestingJob += sheetStockId, chosenPricePerSheet` — plain columns, **not** an FK, so
  deleting a stock row never breaks history). Cost is centralized in `deriveJobCost`: a stock-format job
  prices from its **snapshotted** `chosenPricePerSheet` (`null` ⇒ "not computed"), a fallback job from the
  project's **current** pricing (`calculateCost`) — `sheetStockId` (not the price) discriminates the two, so
  an unpriced stock win reads as "not computed" rather than falling back to project pricing.
- **Migration decision resolved:** `NestingParameters` sheet fields **stay** as the fallback single format —
  they are **not** seeded into a stock row. No data migration; two additive schema migrations only
  (`add_sheet_stock`, `add_nesting_job_chosen_format`). A project with zero stock formats behaves exactly as
  FT-150.
- **Result view** (`format-comparison.tsx`, client island): a table of all `candidates` (label / size /
  sheets / utilization / cost) with `candidates[0]` badged **Chosen**; renders **only when ≥ 2 formats
  competed** (a lone fallback/single match has nothing to compare). Wired into the project Results card from
  the server-held full job (`latestJob.job.snapshot.candidates`); the lean summary projection still drops
  geometry.
- **DI** (`server/di.ts`): `sheetStockService` singleton; `nestingService` gets a `stock.listActive`
  adapter over the repo (`SheetStockView` structurally satisfies `StockFormatRow`) — no feature module
  imports another.

---

# FT-170 — True-Shape (Polygon) Nesting

**Priority:** P3 (geometric optimization) · **Depends on:** FT-140 (evidence), FT-150.
Implements the deferred `polygonNestingStrategy` (currently a throwing stub) behind the existing
`NestingStrategy` seam.

## User Story

As a fabrication engineer nesting round or irregular parts, I want them packed by their true outline
rather than their bounding box, so that concave and circular parts interlock and I waste far less
material.

## Scope

- Replace bounding-box placement with **polygon placement** (e.g. no-fit-polygon / raster) behind the
  same `NestingStrategy` interface — ACCURATE mode becomes real; FAST/bbox stays available.
- Support **arbitrary rotation steps** (bbox-only 0/90 no longer the ceiling).
- Deterministic and snapshot-audited like FAST; new `ALGORITHM_VERSION`; may need an explicit seed in
  `RunSnapshot` if any randomized search is introduced.
- Respect kerf/minSpacing/edge margin as true clearances between outlines.
- Mode selection (FAST vs ACCURATE) surfaced to the user with a speed/quality note.

## Delivers

Materially tighter nests for non-rectangular parts — the largest single material-saving lever.

## Exit Criteria

- On the FT-140 corpus (especially round/concave sets), utilization improves meaningfully over FAST
  with no correctness regressions; results stay deterministic.
- ACCURATE no longer throws; FAST behavior is unchanged.
- Runs remain within the time budget (or are explicitly gated/queued if ACCURATE exceeds it).

## As built

- **No seam / renderer / report change.** The `Placement` contract already carried arbitrary rotation
  (`transformPlacement` = rotate → bbox → translate), and the FT-070 viewer + FT-080 report bake geometry
  through it — so true-shape needed only a new pure strategy behind the existing `NestingStrategy`, plus
  mode plumbing. `computeMetrics` (true polygon area) was reused unchanged.
- **Algorithm — deterministic raster bottom-left** (`polygonNestingStrategy`, replacing the throwing
  stub): rasterize each part's polygon at every allowed rotation onto a fixed grid, place bottom-left-first
  (lowest row → column → rotation) with a bitmap collision test, multi-start over `ORDERINGS` (fewest
  sheets wins), first-fit across sheets. Rotations from `rotationMode`: NONE→0°, STEP_90→0/90/180/270,
  FREE→24 discrete 15° steps (`FREE_ROTATION_STEP_DEG`). Clearance (`kerf + minSpacing`) via mask dilation.
  Pure/total/deterministic — no RNG, so no seed. Chose raster over NFP (analysis §2 note) for simplicity +
  robustness on concave/round shapes; recommended by the user.
- **`accurate-v1`** is a **separate version namespace** from FAST (`fast-v2` unchanged). An ACCURATE job
  records `mode: ACCURATE`, `snapshot.strategy: "ACCURATE"`, `algorithmVersion: "accurate-v1"`; a FAST job
  is untouched. The grid pitch + rotation set **are** the algorithm identity — changing either bumps to
  `accurate-v2`.
- **Two calibrated constants** (define `accurate-v1`): `RASTER_RESOLUTION_MM = 4` (2 mm made the corpus run
  ~8.5 s — too slow for a committed test; 4 mm ≈ 1.1 s and keeps the win) and conservative rasterization —
  a cell is filled if the polygon **overlaps** it (superset), not by cell-centre sampling (which
  under-covered an edge sliver at non-multiple pitches and let neighbours overlap). Exact for convex parts
  (triangles/rects/discs); a deeply concave mid-row bulge could be under-covered — an `accurate-v1` limit.
- **Mode selection end-to-end.** `NestingMode += ACCURATE` (migration `add_accurate_nesting_mode`); the
  service takes `run(userId, projectId, mode = "FAST")` and resolves a per-mode
  `{ strategy, algorithmVersion, maxParts }` from an injected `modes` record (replacing the single
  `strategy`/`maxParts` deps). `runNestingSchema` gained `mode` (defaults FAST; unknown rejected); the REST
  route + server action forward it; NestControl has a FAST/ACCURATE segmented radio + per-mode hint (en/fr).
- **Own work cap.** `MAX_ACCURATE_PARTS` (default 500, below FAST's 5000) — raster packing is heavier, so
  ACCURATE gets a lower `Σ quantity` cap; over it ⇒ `TOO_COMPLEX` before packing.
- **Pro entitlement (added on top of the plan).** ACCURATE is Pro-only, **server-enforced**:
  `PLAN_LIMITS.accurateNesting` (FREE false / PRO true) → `UsageLimitService.canUseAccurateNesting` →
  `RunQuotaPort.canUseAccurateNesting`; a non-Pro ACCURATE run returns `ACCURATE_REQUIRES_PRO` (403) with
  no job. FAST is never gated. The UI also locks the Accurate toggle (disabled + Pro badge) for Free users —
  defence in depth, never the only guard.
- **Evidence (the FT-140 gate).** ACCURATE is proven **useful**, not just present, on a dedicated concave
  `TRUE_SHAPE_CORPUS` (right-triangle sets, kept apart so the FAST baseline + FT-150 comparison stay put):
  **FAST 7 sheets / 37.0 % → ACCURATE 4 sheets / 62.9 %** — both sets drop sheets, no per-set regression.
  `true-shape-benchmark.test.ts` asserts the strict win + determinism and pins the committed `accurate-v1`
  baseline; both scoreboards print under `pnpm bench:nesting`.

---

# FT-180 — Part-in-Hole Nesting

**Priority:** P3+ (after true-shape) · **Depends on:** FT-170 **and** a part model that captures
**holes** (inner loops) — currently deferred (FT-120 emits `INNER_LOOP_UNSUPPORTED`; a part is a single
outer polygon today). This FT is blocked until hole geometry is represented.

## User Story

As a fabrication engineer, I want small parts placed inside the usable holes of larger parts, so that
otherwise-scrapped interior material is used.

## Scope

- Extend the part geometry model to carry **inner loops (holes)** as usable negative space (the
  geometry-model change FT-120 deferred).
- In true-shape placement, treat a part's holes as **candidate placement regions** for smaller parts,
  honoring clearances.
- Deterministic + snapshot-audited; new `ALGORITHM_VERSION`.

## Delivers

Recovery of interior scrap — additional material savings on parts with large holes.

## Exit Criteria

- A dataset with a large holed part + small parts places the small parts inside the hole when they fit
  with clearance; utilization improves versus FT-170 on that set.
- No part is ever placed in a hole too small or without required clearance.

---

# FT-190 — Packing-Algorithm Benchmark & Search Improvements

**Priority:** P4 (packing quality) · **Depends on:** FT-140 (mandatory gate).

## User Story

As the engineering team, I want to adopt a better placement algorithm and search steps **only when the
benchmark proves they help**, so that we add complexity only for real material gains.

## Scope

- **Benchmark MaxRects / waste-map placement vs skyline** behind the `NestingStrategy` seam; keep it
  **only if** the FT-140 corpus shows a meaningful utilization gain. (Also reconciles the stale
  `features.md` "MaxRects" claim with reality.)
- Optional, each benchmark-gated: **more orderings**, a **local-improvement** pass (swap/relocate),
  better candidate-placement search.
- Every adopted change bumps `ALGORITHM_VERSION` and is recorded in `RunSnapshot`.

## Delivers

Evidence-driven packing improvements — no speculative complexity.

## Exit Criteria

- Any adopted change shows a documented, reproducible improvement on the FT-140 corpus; anything that
  doesn't is dropped, not merged.
- Determinism and snapshot audit preserved.

---

# FT-200 — Exact Part Dimensions (cut length + true area)

**Priority:** P1 (usability / trust) · **Depends on:** FT-040 (detected parts), FT-070 (results view).
Independent of the packing algorithm — pure derive over the existing tessellated outline.

## User Story

As a fabrication engineer, I want each part to show its **exact** measurements — the real cut length
(perimeter of the actual outline) and the true enclosed area — **not** a bounding-box approximation,
so that I can verify scale, identify the part, and know how much cutting/material it represents.

## Scope

- Derive per part, from the **true tessellated outer polygon** (the same points the nester and area
  metric already use — no new geometry, no schema change if computed on read):
  - **Cut length** = perimeter of the closed outline (Σ segment lengths, including the closing edge).
    This is the exact path length to be cut, following curves/bulges as tessellated — not a bbox.
  - **True area** = shoelace area of the outline (already computed for utilization; reuse it).
  - **Overall extent** (w × h of the min-area or axis extent) may be shown as a _secondary_ size hint,
    clearly labeled as extent — never presented as "the dimensions." Primary = cut length + area.
- Precision follows tessellation: state that curved outlines report the tessellated approximation
  (bounded by `DXF_CIRCLE_SEGMENTS`), so cut length is exact for straight parts and a tight
  approximation for curves — document the tolerance.
- Surface in the **part-review grid** (FT-040) and **results/part list** (FT-070); include in the
  **PDF report** (FT-080) part table. Format to the user's unit (mm/in per `UserPreferences`), reuse
  the shared unit-format helpers; i18n keys for headers — no hardcoded units/strings.
- Out of scope: editing dimensions, per-part scale overrides, hole-perimeter/area subtraction (single
  outer polygon today — see FT-180 for holes).

## Delivers

Exact per-part cut length + area (curve-following, not bbox), for scale verification, identification,
and material/cut estimation — zero packer risk.

## Exit Criteria

- Every detected/confirmed part shows **cut length** and **true area** in the review grid, results
  list, and PDF report, in the user's unit — matching hand-computed values for known fixtures
  (a rectangle, a circle, a bulge/curved part).
- Cut length for a circle equals `π·d` within the tessellation tolerance; for a rectangle it is exact.
- A part parsed at wrong scale is visibly wrong (measures off by the scale factor).
- No value is derived from an axis-aligned bounding box as the primary dimension.
- Headers translated (EN/FR); dark mode + responsive layout hold.

---

## Roadmap at a glance

| FT     | Title                                     | Priority | Depends on              |
| ------ | ----------------------------------------- | -------- | ----------------------- |
| FT-130 | Per-part material & thickness correctness | P0       | FT-060, FT-040          |
| FT-140 | Nesting benchmark harness                 | P1       | FT-060                  |
| FT-150 | Multi-start nesting & scoring             | P1       | FT-140, FT-130          |
| FT-160 | Multiple sheet formats (Option A)         | P2       | FT-130, FT-150          |
| FT-170 | True-shape nesting                        | P3       | FT-140, FT-150          |
| FT-180 | Part-in-hole nesting                      | P3+      | FT-170 + holes-in-model |
| FT-190 | Packing benchmark & search                | P4       | FT-140                  |
| FT-200 | Exact part dimensions (cut length + area) | P1       | FT-040, FT-070          |

**Explicitly out of scope:** common-line cutting and any CNC cut-path / sequencing / pierce
optimization — the goal is material and cost, not the cut process.
