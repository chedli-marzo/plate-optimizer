# FT-080 · R1 — Report view-model + PDF document (`modules/reports`)

**Parent:** [08-pdf-reports.md](08-pdf-reports.md) → Requirement R1
**Depends on:** FT-070 (`toSheetLayout` / `LayoutView`, shared `polygonToSvgPath`), FT-060
(`NestingResult` = job + sheets + snapshot), FT-020 (`ProjectView` — name/status/createdAt).
**Goal:** the **pure, engine-focused** core FT-080 renders from — a `ReportModel` view-model
(`toReportModel`) that reuses the FT-070 geometry, and a `@react-pdf/renderer` `ReportDocument` +
`renderReportPdf(model)` that turns it into PDF bytes. **No I/O, no ownership, no route** (that is R2).

> **Branch:** `feat/ft-080-r1-report-model-and-pdf` — off the feature branch `feat/ft-080-pdf-reports`
> (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged **locally** when done.
>
> **Commit messages:**
> C1 `chore(reports): add @react-pdf/renderer + verify React 19 render` ·
> C2 `feat(reports): pure toReportModel view-model` ·
> C3 `feat(reports): ReportDocument + renderReportPdf (vector, deterministic)`

---

## Design

### C1 — add the engine + a compat gate

- `pnpm add @react-pdf/renderer`. **Verify it renders under React 19** (the repo's version) with a throwaway
  smoke: `renderToBuffer(<Document><Page/></Document>)` → assert the buffer starts with `%PDF-`. Keep this
  as the R1 render smoke test (below).
- **If incompatible:** fall back to `pdfkit` + a small SVG-path drawer behind the **same
  `renderReportPdf(model)` contract** — record the swap here; the model + contract don't change. Do not
  spend effort forcing an incompatible version.

### C2 — `toReportModel(result, project)` (pure)

`src/modules/reports/report-model.ts`. The single adapter from persistence → the document's input.

```ts
export interface ReportSummary {
  readonly projectName: string
  readonly status: ProjectStatus
  readonly runAt: Date // job.createdAt — when nesting ran (NOT "now"; keeps the PDF deterministic)
  readonly mode: string // snapshot.strategy
  readonly algorithmVersion: string // snapshot.algorithmVersion
}
export interface ReportMetrics {
  readonly utilization: number // 0–1
  readonly wastePercent: number
  readonly sheetsRequired: number
}
export interface ReportMaterial {
  readonly material: string | null // null → "—"
  readonly sheetWidth: number
  readonly sheetHeight: number
  readonly sheetThickness: number
  readonly materialDensity: number
  readonly estimatedWeight: number // kg
}
export interface ReportCost {
  readonly pricePerSheet: number | null // null → "not computed"
  readonly sheetsRequired: number
  readonly estimatedCost: number | null // null → "not computed"
}
export interface ReportModel {
  readonly summary: ReportSummary
  readonly metrics: ReportMetrics
  readonly material: ReportMaterial
  readonly cost: ReportCost
  readonly layout: LayoutView // reused from FT-070 (toSheetLayout) — the vector sheet geometry
}

export function toReportModel(
  result: NestingResult,
  project: { name: string; status: ProjectStatus },
): ReportModel
```

- Reads `result.job` metrics + `result.job.snapshot.parameters` + `toSheetLayout(result)` for `layout`.
- **Pure/total/deterministic:** no clock, no RNG, no I/O. `runAt` is `job.createdAt` — never `new Date()`.
- **Precondition:** the caller (R2 service) only builds a model for a `DONE` job (metrics non-null); the
  types here assume that (numbers, not `number | null`, for metrics). R2 enforces it.
- Contains **no formatting** (percent/currency/units) — that is the document's / i18n's job. The model is
  raw numbers + the geometry.

### C3 — `ReportDocument` + `renderReportPdf` (react-pdf)

`src/modules/reports/report-document.tsx` + `src/modules/reports/render-report.ts`.

- **`ReportDocument({ model, labels })`** — a `<Document>`:
  1. **Summary page** — project name, status, run date (formatted by the caller-supplied `labels`/values —
     keep the leaf translation-free by passing already-formatted strings, or a `labels` object), + the
     metrics block (utilization %, waste %, sheets).
  2. **Sheet pages** — one block/page per `model.layout.sheets[]`: a react-pdf `<Svg viewBox=…>` with the
     sheet `<Rect>`, the edge-margin guide, and a `<Path d={polygonToSvgPath(part.polygon)}/>` per placed
     part — the **shared serializer + the same Y-flip policy as the FT-070 `SheetLayout`** (factor the flip
     so both agree). Caption: per-sheet utilization.
  3. **Material + cost tables** — from `model.material` / `model.cost`; unpriced → "not computed"; null
     material → "—".
- **`renderReportPdf(model, labels): Promise<Buffer>`** (or a Node `Readable` via `renderToStream`) — the
  engine call. Deterministic: a pure function of `(model, labels)`; no clock/RNG/network.
- **Styling** — react-pdf `StyleSheet`; presentation only; a neutral print palette (PDFs aren't
  theme-aware — a light, print-friendly style, not the app's dark mode). No hardcoded user-facing strings:
  labels come from R2/R3 (server `getTranslations`) as props.
- **Shared drawing theme** — `src/shared/reporting/theme.ts` holds the drawing constants used by **both**
  renderers: sheet-outline stroke width, part stroke width, margin dash pattern, and the viewBox pad
  ratio (numbers), plus a `PDF_COLORS` print palette (sheet/part/margin/text/heading). The PDF imports
  these; the FT-070 `SheetLayout` is lightly refactored to import the **same stroke/dash/pad constants**
  (it keeps its semantic Tailwind color classes for dark mode — only the numeric constants are shared).
  One source of truth keeps the SVG and PDF visually aligned as either evolves.

**Y-flip factoring:** extract the viewBox/flip math the FT-070 `SheetLayout` uses into a tiny shared helper
(or replicate exactly + test equality against a fixture) so the PDF and SVG frame each sheet identically —
this is what makes "matches on-screen" true, not just approximately.

---

## Edge Cases

- **Unpriced** (`pricePerSheet`/`estimatedCost` null) → cost section renders "not computed".
- **Null material** → "—" placeholder.
- **Degenerate part** (`polygonToSvgPath` → "") → skipped in the sheet `<Svg>`, no broken page.
- **Single vs many sheets** → 1..N sheet blocks; layout is bounded by the run's part cap.
- **React 19 incompat** (C1 gate) → pdfkit fallback behind the same contract.

---

## Test Requirements

### Unit

- `report-model.test.ts` — `toReportModel`: summary from job/project; metrics; material (incl. null →
  passthrough); cost (priced + unpriced → nulls preserved); `layout` delegated to `toSheetLayout`
  (single + multi-sheet); `runAt === job.createdAt` (no `Date.now`). Grep-clean of Prisma/di/env/
  `Date.now`/`Math.random`.
- `render-report.test.ts` — **render smoke:** `renderReportPdf(model)` returns a Buffer starting with
  `%PDF-`, non-empty. A degenerate/unpriced model still renders. (If react-pdf embeds a creation date and
  breaks byte-equality, assert `%PDF-` + size-stable rather than byte-identical, and rely on the golden
  geometry snapshot below for coordinate stability.)
- **Golden geometry snapshot** (`report-geometry.test.ts`) — a fixture `LayoutView` (rect + a 90°-rotated
  L-shape, the FT-070 fixture) → the **path `d` strings + viewBox** the document will draw → `toMatchSnapshot`.
  This is the deterministic guard that catches flipped axes / wrong rotations / coordinate drift / scaling
  bugs **without** depending on PDF binary stability. Snapshot the drawing commands, not the bytes.

### Integration

- _Deferred_ (no real-PG harness — the house precedent).

### E2E

- _None in R1_ (the route + auth e2e are R2/R4).

---

## Definition of Done for R1

- [x] `@react-pdf/renderer` added; renders under React 19 (smoke `%PDF-`) — or pdfkit fallback recorded.
- [x] `toReportModel` pure/total/deterministic (no clock; `runAt = job.createdAt`), unit-tested incl.
      unpriced + null-material + multi-sheet.
- [x] `ReportDocument` + `renderReportPdf` deterministic; sheets drawn from the shared `polygonToSvgPath` + the shared Y-flip (frames each sheet identically to FT-070); render smoke green.
- [x] Public barrel (`modules/reports/index.ts`) exports `toReportModel`, `renderReportPdf`, and the
      `ReportModel` types (server-consumed in R2).
- [x] Gate green: `pnpm typecheck`, `lint`, `format:check`, `test`.

**Status: COMPLETE (2026-07-12).** @react-pdf/renderer 4.5.1 verified under React 19 (`%PDF-` smoke incl. Svg/Path); `toSheetLayout`+`LayoutView` moved to `shared/reporting` (structural input; FT-070 unchanged) + `shared/reporting/theme`; pure `toReportModel`; `ReportDocument`+`renderReportPdf` (baked Y-flip, golden geometry snapshot). Gate green.
