# FT-070 — Results & Visualization

**Status:** ✅ COMPLETE (2026-07-12) — R1–R4 shipped; all acceptance criteria + DoD met; full gate green (769 unit/component/page tests + e2e + build). Net-new: server-rendered SVG sheet layout + custom pan/zoom/sheet-nav viewer, fed by the immutable job via `getLatestJob`/`toSheetLayout`; metrics summary (FT-060 R5) reused. Deviations: none — built as designed.
**Depends on:** FT-060 (`NestingJob` + `Sheet` — the immutable result this feature reads; its `RunSnapshot`
carries the part geometry, `Placement`s carry `x,y,rotation`), FT-050 (`NestingParameters` snapshotted on
the job — sheet size + margin drive the SVG viewBox), FT-040 (the `Polygon`/`BoundingBox` geometry
contract, now in `shared/utils/geometry`), FT-020 (project ownership at the UI boundary).
**Core modules:** `modules/nesting` (view-models + rendering + viewer), `shared/utils/geometry` (the pure
polygon→path serializer moves here), `app/(dashboard)/dashboard/projects/[projectId]`.
**Feature branch:** `feat/ft-070-results-visualization` (off `develop`). Each requirement branches off
**this** branch (e.g. `feat/ft-070-r1-layout-view-model`) and merges back **locally** (no per-R PR); one
PR — feature → `develop` — closes the feature (two-level flow, `CONTRIBUTING.md`).
**Last Updated:** 2026-07-12

> Turns the persisted, immutable `NestingJob` into an **interactive review interface**: an **SVG sheet
> layout** (the sheet outline + every placed part, drawn from the job's snapshot geometry + placements)
> with **zoom / pan / sheet navigation**, next to the metrics the run already computed (utilization,
> waste, weight, cost). **The nesting algorithm is never rerun during visualization** — everything is
> derived from the stored job. FT-080 then reports on the same job.
> See `docs/features/main.md` FT-070, `docs/architecture-design.md` §1 (shared geometry), §3
> (`NestingService` read path).

---

## Scope boundary — what FT-070 actually adds

FT-060 · R5 already shipped the **metrics summary** island on project detail (`nesting-job-summary.tsx`:
sheets, utilization, waste, weight, cost, or the `FAILED` reason). FT-070's **net-new** is the
**sheet-layout SVG + the zoom/pan/navigation viewer**. This feature therefore:

- **Keeps** the R5 metrics summary (the "Display: utilization/waste/weight/cost" line of main.md is
  already satisfied); FT-070 does not re-build it.
- **Adds** the visual layout beneath it, fed by the **full** job result (`snapshot` + `sheets`), which
  the summary projection deliberately dropped.

This keeps the change focused and avoids re-litigating the metrics UI.

---

## Invariants (load-bearing)

- **FT-070 consumes a job view model, not the persistence shape.** The renderer's contract is the
  aggregate `NestingService` returns — a job with `sheets`, `placements`, immutable part `geometry`, and
  the run's `parameters`. It **never** names `RunSnapshot` (how FT-060 happens to store the geometry). If
  `RunSnapshot` were renamed or restructured tomorrow, FT-070 would not change — it joins each placement
  with "the immutable part geometry carried on the persisted job", full stop.
- **Read-only. The algorithm never reruns.** FT-070 only reads a persisted `NestingJob`; there is no
  packing, no metrics recompute, no DB write. Metrics + geometry are read from the job the service returns.
- **Geometry _processing_ stays server-side.** All raw polygons and every transformation (rotate,
  translate, placement, path-serialize) run on the server (RSC); the client receives finished `<path>`
  markup and a viewport transform — never the raw polygon model and never any transform logic. (The SVG
  path still encodes the shape implicitly — what stays server-side is the raw model + the math, not the
  shape's existence.) Honors "select only required fields" + "Default to Server Components"; mirrors the
  FT-040 `PartPreview` isomorphic-leaf precedent.
- **Placements are refs; geometry is joined at render** — see the **Placement Contract** section below.
- **The viewer visualizes the latest `DONE` job.** A `FAILED` job shows its reason (R5 summary), no
  layout. A project never nested shows the empty state. Job **history** (older jobs) is out of scope.
- **Ownership at the UI boundary** (the FT-020/060 policy): the page resolves the job through
  `NestingService` (project-scoped); a foreign/missing job never renders. The client supplies no ids that
  bypass this — the page reads the owned project's latest job server-side.

---

## Rendering model (locked)

**Server-rendered SVG + a thin client pan/zoom/nav shell** (locked decisions 1 & 2):

```text
<SheetLayoutViewer>              ← "use client": owns ONLY viewport state (zoom k, pan tx/ty, active sheet)
  renderedSheets: ReactNode[]    ← RSC-built <svg> per sheet, passed in as a named prop (NOT arbitrary children)
  <div viewport overflow-hidden>
    <div style="transform: translate(tx,ty) scale(k)">
      {renderedSheets[activeSheet]}
    </div>
  </div>
  controls: zoom ±, reset/fit, sheet tabs (multi-sheet)

<SheetLayout>                    ← RSC pure leaf: (SheetLayoutView, parameters) → <svg> markup
  sheet rect (full W×H) + edge-margin inset guide
  for each placement: <path d={ absolute polygon }} />   ← polygonToSvgPath after the placement transform
  Y-flip (geometry Y-up, SVG Y-down), semantic colors, part <title> for a11y
```

- **Named prop, not `children`.** `SheetLayoutViewer` takes `renderedSheets: React.ReactNode[]` (pre-
  rendered SVG documents), not React `children`. The API is self-documenting — it is a **list of sheet
  SVGs**, not arbitrary composition.
- **Presentation attributes only; transforms are data-driven.** SVG styling uses **presentation
  attributes / classes** (fill, stroke, stroke-width) — **never geometry in CSS**. Positioning is done by
  the pure geometry transform (R1), baked into the emitted path coordinates; the client's only transform
  is the **viewport** CSS `translate/scale` on the wrapper. This bright line stops anyone later "moving a
  part" with a CSS transform instead of the geometry pipeline (which would desync SVG from a future PDF).

- **Why server-render the SVG:** the polygon→path serialization, Y-flip, and placement transform are
  **pure geometry** — they belong on the server (RSC), not duplicated in a client bundle, and they keep
  the raw geometry off the wire. The client shell attaches wheel/pointer handlers and toggles which
  server-rendered sheet is visible; **all sheets are rendered once** (no refetch on navigation).
- **Why a CSS-transform shell (no viewBox math on the client):** the RSC `<svg>` emits a **fixed
  viewBox** sized to the sheet; the client applies `transform: translate() scale()` to the wrapping
  `<div>`. Pan/zoom is purely visual — the client never recomputes a viewBox and never touches geometry.
- **Why no pan/zoom dependency:** ~50 lines (wheel-to-zoom around the cursor, pointer-drag-to-pan, reset/
  fit buttons) give full control over dark mode, keyboard, and `aria`, with zero bundle cost (CLAUDE
  "no dependency unless significant value").

---

## Placement Contract

> One of the most important contracts in the whole nesting engine — promoted here so it is easy to find,
> not buried in a repo view. Both the packer (FT-060) and every renderer (FT-070 SVG, FT-080 PDF) obey it.

**`Placement.x,y` is the sheet-space position of the placed part's _rotated_ bounding-box _minimum
corner_.** `rotation` (FAST: `0` or `90`; any float later) is applied **first**.

**Renderer responsibilities** — to place a part exactly where the packer did:

1. **Rotate** the part-local polygon by `placement.rotation` about the origin.
2. **Compute** the rotated polygon's bounding box.
3. **Translate** so the rotated bbox's min corner lands at `(placement.x, placement.y)`.

This is self-consistent with the packer regardless of its internals: the part lands with its (rotated)
bbox min at `(x,y)`, which **is** the contract. The three steps are **pure geometry** — they live in
`shared/utils/geometry` (`transformPlacement`, composed of `rotatePolygon` + a bounds helper +
`translatePolygon`), not in `modules/nesting`, so FT-080's PDF path reuses them verbatim. A `90°`-swap
golden fixture pins the direction so the on-screen orientation never silently flips.

---

## Read path (no new persistence)

FT-060 already exposes `NestingService.getJob(userId, jobId)` → `Result<NestingResult, NestingError>` — the
aggregate (the job + its `Sheet`s + the immutable part geometry). FT-070 adds **one** lean service method
so the page fetches the latest owned job in a single owned call instead of `listJobs` + head + `getJob`:

- **`NestingService.getLatestJob(userId, projectId): Result<NestingResult | null, NestingError>`** —
  owner-check the project → newest job for the project → its sheets → the aggregate (or `null` when the
  project has never nested). Named to **parallel the existing `getJob`** (domain concept = _job_) and to
  avoid `getLatest**Result**`, which reads as returning a `Result<T,E>` — the overloaded core type. It
  still _returns_ the `NestingResult` aggregate, exactly like `getJob` does. Replaces the R5 page's
  `listJobs`+`[0]` for the summary **and** feeds the viewer, removing a redundant query. `listJobs` stays
  for a future job-history list (not built here).

No schema change, no new table, no new API route (the viewer is server-rendered inside the project-detail
Server Component; the existing `GET /api/nesting/[id]` remains the programmatic poll).

---

## Security & policy

Same posture as FT-060, applied to a read:

- **Ownership transitive through the project** — `getLatestJob` owner-checks before returning any job;
  a foreign/missing project → `NOT_FOUND`, no layout, no leak.
- **No client geometry, no client ids that bypass ownership** — the page derives the job from the owned
  project server-side; the client shell only manipulates a viewport transform over already-rendered SVG.
- **No internal-detail leak** — a read fault degrades the viewer section to an inline i18n error (never
  the `cause`), never a page 404 (the project already resolved) — the FT-060 section-error pattern.
- **Bounded render** — the placement count is already capped at run time (`MAX_NESTING_PARTS`, FT-060), so
  the SVG node count is bounded by construction; no new guard needed.

---

## Requirements

### R1 — Shared geometry transforms + layout view-model + service read

- **Move `polygonToSvgPath` → `shared/utils/geometry`** (arch §1: the polygon math is shared, not
  parts-owned) so `modules/nesting` can use it without importing `modules/parts` (boundary rule).
  `modules/parts` re-exports it — its import paths stay unchanged.
- **Add the pure geometry transforms to `shared/utils/geometry`** — `rotatePolygon`, `translatePolygon`,
  and `transformPlacement` (the Placement-Contract composite: rotate → bounds → translate min→`x,y`).
  Reusable, renderer-agnostic, pure/total/deterministic — FT-080 reuses them.
- **`toSheetLayout(job)`** in `modules/nesting` — the pure view-model builder that joins each placement
  with **its immutable part geometry carried on the persisted job** (via `transformPlacement`), carrying
  sheet dims + margin (the run's snapshotted `parameters`) + per-sheet utilization. The one place the
  placement→geometry join happens; the only piece that knows the job's shape (renderers see only
  `LayoutView`).
- **`NestingService.getLatestJob(userId, projectId)`** + DI already wired (no new deps).

### R2 — SVG rendering (server) + pan/zoom/nav viewer (client)

- **`SheetLayout`** RSC leaf — `(SheetLayoutView, sheetDims, margin)` → `<svg>`: sheet rect + edge-margin
  guide + a `<path>` per placement (Y-flip, `vectorEffect="non-scaling-stroke"`, **presentation
  attributes only** — semantic fill/stroke tokens, never geometry in CSS, per-part `<title>`).
  Degenerate/empty guards (the `PartPreview` precedent).
- **`SheetLayoutViewer`** client shell — wheel-to-zoom (around cursor), pointer-drag-to-pan, zoom ±/reset/
  fit buttons, and **sheet-tab navigation** for multi-sheet jobs (all sheets pre-rendered and passed via a
  **`renderedSheets` prop**, not `children`; the shell toggles the visible one). Keyboard-operable,
  `aria`-labeled, dark-mode + responsive.

### R3 — Wire into project detail + i18n

- On `[projectId]`: switch the R5 data path to `getLatestJob`; render `SheetLayoutViewer` under the
  **Imbrication** section when the latest job is `DONE`, feeding it the RSC `SheetLayout`s via
  `renderedSheets`. Keep the R5 metrics summary above it. Empty state (never nested) + `FAILED` (reason,
  no layout) + **`DONE`-with-zero-sheets → inline error** + inline section error. i18n `en`/`fr` (viewer
  labels, sheet nav, zoom controls), no hardcoded strings.

### R4 — Tests + wrap-up

- **Unit:** placement transform (0°/90°, bbox min lands at `x,y`, direction fixture), `toSheetLayout`
  join + multi-sheet, `polygonToSvgPath` (moved — tests move with it). **Component:** `SheetLayout`
  (paths/viewBox/degenerate) incl. a **golden-fixture SVG snapshot** (`simple-job` view model → `<svg>`),
  `SheetLayoutViewer` (zoom/pan/reset, tab switch, keyboard/aria). **Page:** viewer renders for `DONE`,
  empty for never-nested, reason for `FAILED`, `DONE`-zero-sheets → inline error. **E2E:** the layout is
  visible on an authenticated project-detail with a nested job (extends `projects` e2e if a fixture
  exists; else a focused component/page assertion — no new auth leg, `/api/nesting` auth is FT-060 · R6).
  Acceptance + DoD sweep; flip Status → COMPLETE.

---

## Acceptance Criteria

- [x] A project with a `DONE` nesting job shows an **SVG sheet layout** — the sheet outline + every placed
      part in its correct position and rotation — beneath the existing metrics summary.
- [x] The layout supports **zoom** (wheel + buttons), **pan** (drag), and **reset/fit**; a **multi-sheet**
      job exposes **sheet navigation** and every sheet is inspectable.
- [x] Metrics (utilization, waste, weight, cost — or "cost not computed") are shown, **derived solely from
      the persisted job**; the algorithm is **never rerun** during visualization.
- [x] A never-nested project shows the empty state; a `FAILED` job shows its reason and no layout; a
      `DONE` job with zero sheets (invalid persisted data) shows the inline error state, never a blank.
- [x] Geometry _processing_ (raw polygons + transform logic) stays server-side; the client gets finished
      SVG markup only; ownership is enforced (a foreign/missing job never renders).
- [x] Placed parts match the packer (a 90°-rotated part renders swapped, bbox-min at `x,y`) — pinned by a
      **golden fixture** (view model → SVG snapshot).
- [x] Responsive, dark-mode, keyboard-operable + `aria`-labeled; i18n `en`/`fr`, no hardcoded strings.
- [x] All FT-000 gates pass (typecheck, lint, format, test, e2e, build).

---

## Edge Cases

- **Never nested** → empty state (no viewer), not an error.
- **`FAILED` job** → R5 reason, no layout (there are no sheets).
- **`DONE` with zero sheets** → **invalid persisted data** (the FT-060 metrics invariant guarantees
  `DONE ⇒ ≥ 1 sheet`). Treated as a fault: the viewer section renders the **inline error state**, never a
  silent blank. Defensive — it should be impossible, so failing loud beats hiding it.
- **Single sheet** → no sheet-nav chrome (one sheet, no tabs).
- **Many sheets** → sheet navigation; all pre-rendered (no refetch), bounded by the run's part cap.
- **Degenerate part geometry** (zero-area polygon that still confirmed) → skipped/neutral in the SVG (the
  `PartPreview` degenerate guard), never a broken `viewBox`.
- **Zoom/pan extremes** → clamped zoom range + a **reset/fit** control always restores a sensible view;
  pan cannot lose the sheet permanently.
- **Very small / very large sheet** → the fixed viewBox + `preserveAspectRatio` keeps it framed; zoom
  handles inspection of dense small parts.

---

## Build Order

1. R1 — shared `polygonToSvgPath` move + pure placement transform + `toSheetLayout` + `getLatestResult`.
2. R2 — `SheetLayout` (RSC) + `SheetLayoutViewer` (client pan/zoom/nav).
3. R3 — wire into project detail + i18n.
4. R4 — tests (unit/component/page/e2e) + acceptance/DoD sweep + Status → COMPLETE.

---

## Exit Criteria

A user opening a nested project sees an interactive SVG of every sheet — parts placed and rotated exactly
as packed — with zoom, pan, and sheet navigation, alongside the run's metrics, all derived from the
immutable `NestingJob` with **no algorithm rerun** — **ready for FT-080 to render the same layout into a
PDF report.**

---

## Definition of Done

Follows `docs/definition-of-done.md`:

- [x] TypeScript strict (no `any`); ESLint incl. layer boundaries (`modules/nesting` never imports
      `modules/parts`; the shared serializer move removes the only temptation) + no raw
      `process.env`/`console`
- [x] Responsive viewer; dark mode; i18n `en`/`fr`, no hardcoded strings
- [x] Keyboard-operable + `aria`-labeled zoom/pan/nav; SVG parts have accessible `<title>`s
- [x] Loading (RSC — none needed) / empty (never nested) / error (`FAILED` reason + inline section error)
      states
- [x] Tests — unit + component + page + e2e per `Test Requirements`
- [x] Docs updated — this file, per-R plan docs, architecture-design §1 (shared serializer) / §3 (read
      path) if drift

### Architecture gates

- [x] No business logic in UI; the SVG geometry (path serialize, placement transform, layout join) is
      **pure** and server-side; the client shell owns only viewport state
- [x] Read-only — no packing, no metrics recompute, no DB write; data via `NestingService` (ADR-012), DB
      only behind Prisma
- [x] Ownership via the service; the immutable `NestingJob` is read, never mutated; geometry never shipped
      raw to the client

---

## Out of Scope (MVP non-goals)

Editing/dragging placements (the layout is a read-only view of an immutable job); **job history** (browsing
older jobs — only the latest is shown; `listJobs` exists for a later history list); a standalone results
route/page (the viewer lives on project detail for the MVP); exporting the SVG/PNG from the UI (the PDF is
FT-080); measurement/annotation tools; per-part hover metrics beyond a `<title>`; the **PDF report**
(→ FT-080); the `ACCURATE`/polygon layout (FAST bbox packing only — the polygon is still drawn true-shape,
but placement is bbox-derived, FT-060).

## Future (intentional extension points)

**The `LayoutView` view model is renderer-agnostic.** `toSheetLayout` produces absolute-sheet-space
geometry + dims + metrics that describe the layout without committing to an output format — the **same
view model can target SVG (FT-070), PDF (FT-080), or PNG** later. So FT-080 does not "re-derive" anything:
it feeds the identical `LayoutView` into a PDF renderer, reusing the shared `transformPlacement` +
`polygonToSvgPath` (or a PDF path emitter). A job-history list is additive over `listJobs`; a standalone
`/results` route can wrap the same viewer; the shared `rotatePolygon` already carries arbitrary-angle
rotation for a future `ACCURATE`/`FREE` layout.

---

## Open Decisions (resolved 2026-07-12, via AskUserQuestion)

- **Render location** — **server-render the SVG + a thin client pan/zoom/nav shell.** Geometry stays
  server-side (only rendered paths cross the wire); the pure serialize/transform/join is RSC, not
  duplicated in the client bundle. Chosen over a full client render (more bytes, geometry leak, duplicated
  serializer). ✅
- **Pan/zoom** — **custom, no dependency** (~50 lines: wheel-zoom-around-cursor + pointer-drag-pan +
  reset/fit). Full dark-mode/keyboard/`aria` control, zero bundle cost. Chosen over a pan/zoom library
  (a new client dependency for a contained need). ✅
- **Scope** — FT-070 **adds the SVG layout + viewer only**; the metrics summary shipped in FT-060 · R5 is
  reused, not rebuilt. The latest `DONE` job is visualized; job history is deferred. ✅
- **Read path** — one lean `getLatestJob(userId, projectId)` (owned; returns the job + sheets aggregate)
  feeds both the summary and the viewer, replacing `listJobs`+head. Named to parallel `getJob` and avoid
  the `Result<T,E>` name clash. No new table, route, or client projection. ✅

### Review round (2026-07-12, user 10-point review — applied)

- **Decouple FT-070 from persistence** — the renderer's contract is the **job view model** (sheets +
  placements + immutable geometry + parameters), never `RunSnapshot`. Survives a persistence rename. ✅
- **Geometry transforms → `shared/utils/geometry`** — `rotatePolygon`/`translatePolygon`/
  `transformPlacement` are geometry, not nesting; shared so FT-080 reuses them. ✅
- **Placement Contract promoted** to its own section (the most important nesting contract; renderer steps
  spelled out). ✅
- **`getLatestResult` → `getLatestJob`** — `Result` is the overloaded core type; _job_ is the domain
  concept, parallels `getJob`. ✅
- **Viewer takes `renderedSheets`, not `children`** — a list of pre-rendered sheet SVGs; self-documenting. ✅
- **`DONE` with zero sheets → inline error** (invalid persisted data; fail loud). ✅
- **Presentation attributes only** — no geometry in CSS; transforms stay data-driven (stops CSS-transform
  drift vs the PDF path). ✅
- **`LayoutView` is renderer-agnostic** — same view model targets SVG / PDF / PNG; FT-080 reuses the
  pipeline, no re-derivation. ✅
- **Golden fixture test** — `simple-job` view model → SVG snapshot; visual-regression safety net beyond
  the 90° unit case. ✅
- **Wording** — "geometry _processing_ stays server-side" (the SVG path encodes the shape; what stays
  server is the raw model + the math). ✅

---

## Related

- `docs/features/main.md` — FT-070; FT-060 (the job it visualizes), FT-080 (reports on it)
- `docs/features/06-nesting-engine/06-nesting-engine.md` — `NestingJob`/`Sheet`/`RunSnapshot`/`Placement`,
  the placement contract (`x,y` = placed bbox min corner), metrics
- `docs/features/04-dxf-parsing/04-dxf-parsing.md` — the `Polygon`/`BoundingBox` contract + `PartPreview`
  SVG precedent
- `docs/architecture-design.md` §1 (shared geometry), §3 (`NestingService`)
- ADR-012 (data-access / module boundaries)

</invoke>
