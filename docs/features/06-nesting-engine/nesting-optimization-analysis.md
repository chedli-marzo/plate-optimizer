# Nesting Optimization — Current State & Multi-Sheet-Size Options

**Status:** 📋 Analysis (no code change) — written 2026-08-19
**Scope:** (1) what "optimization" the shipped engine actually performs and where it lives, (2) what it
takes to support **several stock sheet sizes** (multiple machines / formats).
**Related:** [06-nesting-engine.md](06-nesting-engine.md) (FT-060 spec),
[../05-sheet-constraints/](../05-sheet-constraints/) (`NestingParameters`), `docs/architecture-design.md`
§3 (strategy seam).

> This document is a **read of the code as shipped**, plus a costed design sketch for multi-format
> nesting. It defines no new business rules on its own — the open decisions are listed explicitly in
> § 2.5 and must be answered before implementation.

---

## 1. Is the cut optimized — where and how

**Short answer:** the _material layout_ is optimized by a greedy bounding-box heuristic. The _cut itself_
(tool path, cut order, common-line cutting, true part shape) is **not** optimized at all.

### 1.1 Where the optimization lives

| Concern                                       | File                                                                                                                                                                       |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Part ordering (the heuristic's core)          | [`src/modules/nesting/strategy/ordering.ts`](../../../src/modules/nesting/strategy/ordering.ts)                                                                            |
| Placement (FAST mode)                         | [`src/modules/nesting/strategy/rectangle-packing-strategy.ts`](../../../src/modules/nesting/strategy/rectangle-packing-strategy.ts)                                        |
| True-shape mode (ACCURATE)                    | [`src/modules/nesting/strategy/polygon-nesting-strategy.ts`](../../../src/modules/nesting/strategy/polygon-nesting-strategy.ts) — **shipped (FT-170)**, raster bottom-left |
| Metrics (utilization / waste / weight / cost) | [`src/modules/nesting/metrics/compute-metrics.ts`](../../../src/modules/nesting/metrics/compute-metrics.ts)                                                                |
| Orchestration (usable rect, guards, persist)  | [`src/modules/nesting/services/nesting.service.ts`](../../../src/modules/nesting/services/nesting.service.ts)                                                              |

### 1.2 The algorithm, step by step

1. **Expand + sort** (`orderParts`) — each part is expanded into `quantity` items, then sorted by
   **bounding-box area descending**, tie-broken by `partId` (UTF-16 order) then `expansionIndex`. This is
   the classic _first-fit-decreasing_ basis. The comparator is total, so runs are reproducible
   (`RunSnapshot.ordering = "bboxAreaDesc"`).
2. **Place** (`rectanglePackingStrategy.pack`) — a **skyline bottom-left** heuristic: for each item, the
   lowest feasible `y` is chosen, ties broken by the leftmost `x` (`findSpot`). The skyline is then raised
   over the occupied span (`raiseSkyline`).
3. **Sheet selection** — **first-fit across already-open sheets** (`pack`, the `for (const candidate of
sheets)` loop): the earliest sheet with room wins; a new sheet opens only when no open sheet fits.
   Better utilization than next-fit and still deterministic.
4. **Rotation** — `orientationsFor` tries `0°` and a `90°` swap, and **only** when `rotationMode ≠ NONE`.
   Squares skip the swap (no-op). Rotation `0` wins ties.
5. **Spacing** — `gap = kerf + minSpacing` inflates each footprint on the right/top before placement, so
   neighbours always keep at least `gap` between them. `edgeMargin` is _not_ handled in the packer: the
   service shrinks the sheet to a usable rect (`usableW/H = sheet − 2 × edgeMargin`) and the packer offsets
   every placement back into full-sheet coordinates.
6. **Measure** (`computeMetrics`) — utilization uses the **true polygon area** (shoelace), not the packed
   bounding box, over the **full purchased sheet** area. So the reported number is honest even though the
   packing itself is bbox-based. `estimatedWeight = area × thickness × density`;
   `estimatedCost = sheetsRequired × pricePerSheet` (or `null`).

**Purity note:** the packer is pure, total and deterministic — no I/O, no clock, no RNG. Same input +
same `algorithmVersion` ⇒ byte-identical plan. This is what makes the `RunSnapshot` audit trail meaningful,
and it constrains every improvement below (a randomized/annealing optimizer would need an explicit seed in
the snapshot).

### 1.3 What is **not** optimized

| Gap                              | Consequence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **True-shape (polygon) nesting** | ~~`polygonNestingStrategy` throws — ACCURATE unimplemented.~~ **Shipped (FT-170):** ACCURATE is a deterministic **raster bottom-left** packer (rotate → rasterize → BL place → multi-start), behind the unchanged `NestingStrategy` seam; concave parts interlock. Pro-gated, `accurate-v1`, 4 mm grid + FREE 15° steps. Chose raster over NFP for simplicity/robustness; proven on the concave corpus (FAST 7 → ACCURATE 4 sheets). FAST bbox stays the default.                                      |
| **Part-in-hole nesting**         | A small part is never placed inside a larger part's interior hole.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Common-line cutting**          | Neighbours never share a cut; every pair pays the full `kerf + minSpacing` gutter.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Cut sequence / tool path**     | No cut ordering, lead-in/lead-out, pierce-point or travel optimization exists anywhere in the codebase. If "cut optimization" means the CNC program, that feature is absent.                                                                                                                                                                                                                                                                                                                           |
| **Search / multi-start**         | One greedy pass with one ordering. No backtracking, no alternative orderings, no local improvement step.                                                                                                                                                                                                                                                                                                                                                                                               |
| **Overhang space**               | Skyline cannot fill the space _under_ a ledge (a waste-map or MaxRects free-rect list can).                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Per-part material/thickness**  | ✅ **Resolved — FT-130 (2026-08-20).** The engine now reads each `ConfirmedPart.material`/`.thickness`: a run whose parts span more than one `(material, thickness)` group is rejected with `MIXED_MATERIAL_THICKNESS` (no job persisted), and weight uses the group's **part** thickness, not `parameters.sheetThickness`. Density remains project-level (`materialDensity`) — per-material density is still future. Producing several result sets for mixed groups stays deferred to FT-160 (§ 2.4). |

### 1.4 Cheap improvements (no schema change)

> **Evidence gate now exists (FT-140, 2026-08-20):** `pnpm bench:nesting` runs a deterministic corpus
> through the pure engine and pins a committed baseline (`fast-v1`: 5 sets · 15 sheets · 64.1 % mean util).
> Every improvement below must show a measurable gain on that corpus before it ships. See
> `src/modules/nesting/benchmark/` and the FT-140 story in the roadmap.

Ordered by value / effort:

1. ✅ **Multi-start ordering — shipped (FT-150, `fast-v2`).** Packs under 4 orderings (bbox area / height /
   width / perimeter desc), keeps the fewest-sheets plan (priority tie-break), records the winning ordering
   in `RunSnapshot.ordering`. Benchmark-proven: 18 → 17 sheets on the corpus, runtime ~2.2×. Scoring is
   fewest-sheets only — in a single format utilization is redundant with sheet count.
2. **MaxRects / waste-map placement** behind the same `NestingStrategy` seam — recovers the space skyline
   loses under overhangs. Note: `docs/features/features.md` already _claims_ MaxRects for FT-060; the
   shipped code is skyline bottom-left. Either the doc or the code should change.
3. **Free rotation steps** — **done for ACCURATE (FT-170):** the true-shape packer honors `STEP_90`
   (0/90/180/270) and `FREE` (24 × 15° steps). FAST stays bbox 0/90 (180/270 are identical for a box).

---

## 2. Supporting multiple sheet sizes

### 2.1 Why it does not work today

- Sheet geometry lives on **`NestingParameters`**, which is **one row per project**, with a single
  `sheetWidth` / `sheetHeight` / `sheetThickness` / `pricePerSheet`
  ([`default-nesting-parameters.ts`](../../../src/modules/nesting/constants/default-nesting-parameters.ts)).
- `NestingStrategy.pack` receives **one** `sheet: { width, height }`.
- `Sheet` rows carry no dimensions ([`prisma/schema/nesting.prisma:80`](../../../prisma/schema/nesting.prisma#L80)) —
  the format is implied by the job's snapshot.
- `computeMetrics` divides by a single `sheetWidth × sheetHeight`.

### 2.2 Option A — "pick the best format" (recommended first step)

> **Shipped — FT-160.** Built as sketched, with two deltas: `ALGORITHM_VERSION` was **not** bumped (the
> packer is byte-identical — only which sheet dims are fed in changed — so `SNAPSHOT_VERSION` 2→3 alone
> marks the snapshot shape change and the FT-140 baseline stays 17 sheets), and the winning-format score
> is `chosenPricePerSheet` snapshotted on `NestingJob` with cost centralized in `deriveJobCost`. See the
> roadmap's FT-160 "As built".

The user maintains a list of stock formats; the engine packs **once per format** and keeps the winner.
Answers "choose one sheet size based on optimization" and requires **no packer change**.

**Data**

- New table `SheetStock`, owned by the **user** (machine stock is reusable across projects):
  `id`, `userId`, `label` (e.g. "Machine A — 3000×1500"), `width`, `height`, `thickness`, `material`,
  `pricePerSheet`, `isActive`, timestamps.
- Per-project selection: either a `ProjectSheetStock` join table, or the simpler MVP — the project uses
  every active stock row whose `material`/`thickness` matches. **Open decision** (§ 2.5).
- `NestingParameters` keeps the _process_ parameters (`kerf`, `minSpacing`, `edgeMargin`, `rotationMode`,
  `materialDensity`); its sheet fields become the fallback "single format" for projects with no stock rows,
  or are migrated into a seeded `SheetStock` row.

**Engine / service**

- `NestingService.run` loops the candidate formats: `strategy.pack` + `computeMetrics` per candidate, then
  scores. Suggested score order: **total cost** (`sheets × pricePerSheet`) → **sheet count** → **utilization**
  → stock `id` (deterministic tie-break). Formats where a part does not fit are skipped, not fatal;
  `PART_TOO_LARGE` only when _no_ format fits.
- Cap the candidate count (≈8) alongside `MAX_NESTING_PARTS` — packing cost is now N×.

**Persistence**

- `NestingJob` gains `sheetStockId` + a snapshot of the chosen `width`/`height`/`price`.
- `RunSnapshot` records **all** candidates and their scores, so the choice is auditable. Bump
  `SNAPSHOT_VERSION` and `ALGORITHM_VERSION`.

**UI**

- Stock CRUD (list / add / edit / deactivate) in project or account settings.
- Result view: a comparison table — "3000×1500 → 4 sheets, 71 %, €X · 2500×1250 → 6 sheets, 68 %, €Y" —
  with the winner marked. This is the visible payoff of the feature.

**Effort:** ~2 R-slices (stock CRUD; engine + persistence + UI), roughly 2–3 days.

### 2.3 Option B — mixed formats in one run

Big parts on big sheets, remainder on smaller formats — variable-sized bin packing.

Everything in Option A, plus:

- `NestingStrategy.pack` takes `sheets: readonly SheetSpec[]` (with an optional `quantityAvailable`;
  `null` = unlimited). Determinism rules must be re-specified for the new choice points.
- Greedy assignment: repeatedly pick the format with the best marginal cost per placed area for the
  remaining items until none are left. Alternatives (largest-format-first, then fill offcuts) should be
  benchmarked before committing.
- `Sheet` rows gain `sheetStockId` + `width` / `height` — a sheet's format is no longer implied by the job.
- `computeMetrics` denominator becomes **Σ per-sheet area**; cost becomes **Σ per-sheet price**; weight uses
  each sheet's thickness (or mixing thickness is forbidden — see § 2.5).
- Downstream: the SVG viewer
  ([`sheet-layout-viewer.tsx`](../../../src/modules/nesting/components/sheet-layout-viewer.tsx)) and the PDF
  report both derive one `viewBox` from the job's parameters and must switch to per-sheet dimensions.

**Effort:** ~3 further R-slices on top of Option A (engine; persistence + metrics; viewer + report),
roughly 1–1.5 weeks.

### 2.4 Prerequisite — group parts by material + thickness

A 6 mm part cannot be cut from a 55 mm sheet. Multi-format nesting makes today's silent mismatch
(§ 1.3, last row) unacceptable: parts must be grouped by **(material, thickness)** and each group nested
against the formats that match it.

This changes cardinality — one run produces **several groups**, each with its own sheets and metrics — and
therefore touches `NestingJob`/`Sheet`, the metrics shape, the viewer and the report. The cheaper interim
rule is to **reject** a project whose confirmed parts mix material/thickness, with a clear error — **this
interim reject is now shipped (FT-130, `MIXED_MATERIAL_THICKNESS`); the several-groups-per-run cardinality
change remains future (FT-160).**

### 2.5 Open decisions (resolved in FT-160 unless noted)

1. **Stock ownership** — **Resolved: per user**, and every active stock row whose `(material, thickness)`
   matches the project's parts is a candidate (no per-project join table — the simpler MVP).
2. **Selection scoring** — **Resolved:** `(cost ?? Infinity) → sheets → utilization desc → id`. An unset
   `pricePerSheet` sorts **last** (its cost is `Infinity`), never as free; if the winner is nonetheless an
   unpriced format, its job cost reads "not computed".
3. **Mixed material/thickness** — **Resolved (FT-130): reject** the run (`MIXED_MATERIAL_THICKNESS`). The
   several-result-sets-per-run cardinality change stays future (Option B).
4. **Sheet availability** — **Deferred:** every format is treated as **unlimited**. Finite stock counts
   remain future work (belongs with Option B).
5. **Migration** — **Resolved: kept as a fallback format.** `NestingParameters` sheet fields are **not**
   seeded into a `SheetStock` row; a project with no matching stock nests on the "Project default" format.

---

## Summary

- The engine optimizes **material layout** with a deterministic greedy heuristic. **FAST** (default) packs
  **bounding boxes** (FFD ordering + skyline bottom-left + first-fit). **ACCURATE** (FT-170, Pro) packs the
  **true polygon outline** via a raster bottom-left packer, so concave/round parts interlock. Multi-format
  selection (FT-160) picks the cheapest fitting stock format.
- It does **not** optimize the cut: no common-line cutting, no cut sequencing (true-shape nesting is now
  shipped in ACCURATE mode; part-in-hole is FT-180, still future).
- Multi-format support splits cleanly into **Option A** (pick the best format — small, high user value,
  no packer change) and **Option B** (mix formats in one run — larger, touches schema, metrics, viewer and
  report). Both depend on first fixing **per-part material/thickness grouping**.
