# FT-070 · R2 — SVG rendering (server) + pan/zoom/nav viewer (client)

**Parent:** [07-results-visualization.md](07-results-visualization.md) → Requirement R2
**Depends on:** R1 (`toSheetLayout`/`LayoutView`/`SheetLayoutView`, `toAbsolutePolygon`, the shared
`polygonToSvgPath`). FT-040 `PartPreview` is the RSC SVG-leaf precedent this mirrors.
**Goal:** the two visual pieces — a **pure RSC `SheetLayout`** that turns one `SheetLayoutView` into an
`<svg>` (sheet outline + placed parts), and a **client `SheetLayoutViewer`** shell that owns only viewport
state (zoom / pan / active sheet). No data fetching, no business logic, no geometry math (that is R1).

> **Branch:** `feat/ft-070-r2-svg-rendering-and-viewer` — off `feat/ft-070-results-visualization`
> (two-level flow). Merged **locally** into the feature branch when done.
>
> **Commit messages:**
> C1 `feat(nesting): SheetLayout RSC leaf (sheet + placed parts SVG)` ·
> C2 `feat(nesting): SheetLayoutViewer client shell (zoom/pan/sheet-nav)`

---

## Design

### C1 — `SheetLayout` (RSC pure leaf)

`src/modules/nesting/components/sheet-layout.tsx` — **no `"use client"`, no hooks, no state**: a
`SheetLayoutView` + sheet dims in, an `<svg>` out (the `PartPreview` isomorphic-leaf pattern).

```tsx
export function SheetLayout({
  sheet, sheetWidth, sheetHeight, edgeMargin, label,
}: {
  sheet: SheetLayoutView
  sheetWidth: number
  sheetHeight: number
  edgeMargin: number
  label: string // accessible name, already-translated (leaf stays translation-free)
}) { … }
```

- **viewBox** = the full sheet in mm with a small pad: `${-pad} ${-sheetHeight - pad} ${sheetWidth + 2pad}
${sheetHeight + 2pad}`, then a `<g transform="scale(1,-1)">` Y-flip (geometry Y-up, SVG Y-down — the
  `polygonToSvgPath` contract + `PartPreview` precedent). `preserveAspectRatio="xMidYMid meet"`.
- **Sheet rect** — a `<rect>` at `0,0 … W×H` (stroke = sheet border) + an **edge-margin inset** guide
  (a dashed `<rect>` inset by `edgeMargin`), semantic tokens (`stroke-border`/`stroke-muted-foreground`),
  never a hex.
- **Placed parts** — one `<path d={polygonToSvgPath(part.polygon)} />` per `sheet.parts[]` (polygon is
  already absolute sheet-space from R1). Fill = a semantic, dark-mode-safe part fill
  (e.g. `fill-primary/20 stroke-primary`), `vectorEffect="non-scaling-stroke"` so the outline keeps
  screen-space width at any zoom. Each part carries a `<title>` (part id / index) for a11y + hover.
- **Presentation attributes only — no geometry in CSS.** Fill/stroke/width are presentation
  attributes/classes; **position and rotation are already baked into the path coordinates** by the R1
  geometry transform. No `<path transform=…>`, no CSS `transform` on parts. This keeps the SVG a faithful,
  data-driven picture of the layout and stops any future drift between the SVG and the FT-080 PDF (which
  reuses the same coordinates).
- **Guards** — non-finite/zero sheet dims → a neutral placeholder (never a broken `viewBox`); an empty
  `parts` array renders just the sheet rect. A degenerate part polygon (`d === ""`) is skipped (the
  `PartPreview` degenerate guard).
- **`role="img"` + `aria-label={label}`** on the `<svg>`.

### C2 — `SheetLayoutViewer` (client shell)

`src/modules/nesting/components/sheet-layout-viewer.tsx` — `"use client"`. Owns **only** viewport state;
receives the RSC `SheetLayout`s via a **named `renderedSheets` prop** (a list of pre-rendered sheet SVG
documents — not arbitrary React `children`, so the API says what it is) so geometry never crosses as data.

```tsx
export function SheetLayoutViewer({
  sheets, // { index; label }[] — nav metadata only (NOT geometry)
  renderedSheets, // ReactNode[] — the RSC <SheetLayout> per sheet, index-aligned with `sheets`
  labels, // { zoomIn; zoomOut; reset; sheetTablist } — already-translated (shell stays translation-free)
}: {
  sheets: readonly { index: number; label: string }[]
  renderedSheets: readonly React.ReactNode[]
  labels: { zoomIn: string; zoomOut: string; reset: string; sheetTablist: string }
}) { … }
```

State (all `useState`): `activeSheet` (index), `zoom` (k), `pan` (`{tx,ty}`), `isDragging`.

- **Viewport** — an `overflow-hidden` container; an inner `<div style={{ transform: `translate(${tx}px,
  ${ty}px) scale(${k})`, transformOrigin: "center" }}>` wraps the active child. Pan/zoom is purely visual
  — no viewBox recompute, no geometry touch.
- **Zoom** — `onWheel` (preventDefault) adjusts `k` **around the cursor** (translate compensation so the
  point under the cursor stays fixed); clamped `[MIN_ZOOM, MAX_ZOOM]` (e.g. `0.2 … 8`). Buttons: `+` / `−`
  / **reset (fit)** → `k=1, pan=0, transformOrigin=center`.
- **Pan** — `onPointerDown`→`onPointerMove`→`onPointerUp` (pointer-capture) drags `pan`; cursor `grab`/
  `grabbing`. Keyboard: arrow keys pan, `+`/`−` zoom, `0` resets (focusable viewport, `tabIndex=0`,
  `role="group"` `aria-label`).
- **Sheet navigation** — rendered only when `renderedSheets.length > 1`: a tablist (`role="tablist"`,
  arrow-key roving) of sheet buttons; switching sets `activeSheet` (and resets the viewport). All sheets
  already in `renderedSheets` → **no refetch**; the shell just shows the active one (others `hidden`).
- **Controls** — a small toolbar (zoom label as %, buttons); labels come from the **`labels` prop**
  (already-translated by R3, so the shell stays translation-free). Dark-mode + responsive (toolbar wraps
  on narrow screens; viewport has a sensible min-height).

**Determinism note:** no `Date.now`/`Math.random`; wheel/pointer math is pure of clocks.

---

## Edge Cases

- **Single sheet** → no tablist (nav chrome hidden); viewer still zoom/pans.
- **Zoom clamp** → `k` never leaves `[MIN,MAX]`; **reset/fit** always restores a framed view (pan can't
  strand the sheet off-screen permanently).
- **Wheel over the page** → `onWheel` is scoped to the viewport + `preventDefault` only inside it, so it
  never hijacks page scroll elsewhere.
- **Empty sheet** (a sheet with zero placements — shouldn't occur, but total) → renders the sheet rect
  only.
- **Reduced motion / touch** — pointer events cover touch-drag; no animation that fights `prefers-reduced-
motion` (transform is direct, not animated by default).

---

## Test Requirements

### Unit / Component (Vitest + Testing Library)

- `sheet-layout.test.tsx` — renders one `<path>` per placed part + the sheet `<rect>`; `viewBox` derives
  from sheet dims; parts carry **no** `transform` (position baked into the path — presentation-attrs-only);
  degenerate part skipped; zero-dim sheet → placeholder; `role="img"`/`aria-label`.
- **Golden fixture** — `__fixtures__/simple-job.ts` (a small `LayoutView`: one sheet, a rect + an
  L-shape, one 90°-rotated) → `SheetLayout` → **SVG snapshot** (`toMatchInlineSnapshot`/`__snapshots__`).
  Pins the whole pipeline (transform → path → markup) so any geometry/render regression is a visible diff.
- `sheet-layout-viewer.test.tsx` — zoom-in button raises the transform scale; reset restores `scale(1)` +
  zero pan; wheel changes zoom; drag updates pan; **multi-sheet** (`renderedSheets.length > 1`): tablist
  present, clicking sheet 2 shows the second entry (first `hidden`), resets viewport; single-sheet: no
  tablist; keyboard (`+`/`−`/`0`, arrows) works; `role`/`aria` present.

### Integration

- _Deferred_ (no real-PG harness).

### E2E

- _None in R2_ (the viewer-visible e2e is R4, after R3 wires it into the page).

---

## Definition of Done for R2

- [x] `SheetLayout` is a pure RSC leaf (no `"use client"`, no hooks): sheet rect + margin guide + a path
      per placed part, Y-flipped, **presentation attributes only** (no per-part transform), semantic
      dark-mode-safe tokens, `<title>` per part, degenerate/zero-dim guards, `role="img"`.
- [x] `SheetLayoutViewer` is a client shell owning only viewport state: wheel/button zoom (cursor-anchored,
      clamped), drag + keyboard pan, reset/fit, multi-sheet tablist (all sheets via `renderedSheets`,
      no refetch), `aria`-labeled + keyboard-operable, dark-mode + responsive.
- [x] No geometry/data fetching in either component; the shell takes a `labels` prop (no hardcoded text);
      no `any`.
- [x] Component tests + the golden SVG snapshot green; gate green: `pnpm typecheck`, `lint`,
      `format:check`, `test`.

**Status: COMPLETE (2026-07-12).** `SheetLayout` RSC leaf (presentation-attrs-only, Y-flip, guards) + `SheetLayoutViewer` client shell (cursor-anchored clamped zoom, drag/keyboard pan, reset, multi-sheet tablist via `renderedSheets`). Golden `simple-job` SVG snapshot committed. 14 component tests green.
