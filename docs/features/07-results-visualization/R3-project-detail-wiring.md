# FT-070 · R3 — Wire the viewer into project detail + i18n

**Parent:** [07-results-visualization.md](07-results-visualization.md) → Requirement R3
**Depends on:** R1 (`getLatestResult`, `toSheetLayout`), R2 (`SheetLayout` RSC leaf, `SheetLayoutViewer`
client shell). FT-060 · R5 owns the current Imbrication section (`NestControl` + `NestingJobSummary`).
**Goal:** render the layout viewer on `/dashboard/projects/[projectId]` under the existing metrics
summary — fed by RSC `SheetLayout` children built from the latest owned `DONE` job — and add the i18n
keys. Switch the R5 data path to the single `getLatestResult`.

> **Branch:** `feat/ft-070-r3-project-detail-wiring` — off `feat/ft-070-results-visualization`
> (two-level flow). Merged **locally** into the feature branch when done.
>
> **Commit messages:**
> C1 `feat(nesting): render sheet-layout viewer on project detail` ·
> C2 `chore(i18n): nesting layout viewer keys (en/fr)`

---

## Design

### C1 — page wiring (`[projectId]/page.tsx`, Server Component)

- **Replace** the R5 `nestingService.listJobs(...)` + `value[0]` with **`getLatestJob(user.id,
project.id)`** → `Result<NestingResult | null, NestingError>`.
  - `ok(null)` → never nested → empty state (the R5 summary already renders `null` as its empty island;
    keep it) + **no** viewer.
  - `ok(job)` → derive the summary from `job.job` via `toJobSummary` (unchanged summary island), **and**
    when `job.job.status === "DONE"` build the layout.
  - `!ok` → the inline section error (never a page 404 — the project resolved).
- **Build the layout (server):** `const layout = toSheetLayout(job)` (R1). Render:

  ```tsx
  {job.job.status === "DONE" && (
    layout.sheets.length > 0 ? (
      <SheetLayoutViewer
        sheets={layout.sheets.map((s) => ({ index: s.index, label: tNesting("viewer.sheetLabel", { n: s.index + 1 }) }))}
        labels={{ zoomIn: …, zoomOut: …, reset: …, sheetTablist: … }} // already-translated server → client
        renderedSheets={layout.sheets.map((s) => (
          <SheetLayout
            key={s.index}
            sheet={s}
            sheetWidth={layout.sheetWidth}
            sheetHeight={layout.sheetHeight}
            edgeMargin={layout.edgeMargin}
            label={tNesting("viewer.sheetLabel", { n: s.index + 1 })}
          />
        ))}
      />
    ) : (
      // DONE with zero sheets = invalid persisted data (FT-060: DONE ⇒ ≥1 sheet). Fail loud, don't blank.
      <p role="alert" className="text-sm text-destructive">{tNesting("viewer.invalidData")}</p>
    )
  )}
  ```

  The `SheetLayout`s are **RSC-rendered on the server** and passed into the client `SheetLayoutViewer` via
  the **`renderedSheets` prop** — geometry never ships as data (the locked render model). All translated
  strings are resolved server-side (`getTranslations("nesting")`) and passed as the `labels` prop / the
  per-sheet `label`, so R2's components stay translation-free.

- **Placement:** inside the existing **Imbrication** `<section>`, **below** `NestingJobSummary`. No new
  section; the viewer is the visual companion to the summary. Preserve the section order (Fichiers → Tôle
  → Pièces → Imbrication).
- **`FAILED` job** → `toJobSummary` already renders the reason; `layout.sheets` is empty and the branch
  above is gated on `DONE`, so no viewer and no false "invalid data". Nothing extra to add.

### C2 — i18n (`messages/en.json` + `messages/fr.json`)

Add under `nesting`:

```jsonc
"viewer": {
  "title": "Aperçu de la découpe",           // en: "Cutting layout"
  "sheetLabel": "Tôle {n}",                    // en: "Sheet {n}"
  "zoomIn": "Zoom avant",
  "zoomOut": "Zoom arrière",
  "reset": "Réinitialiser la vue",
  "sheetTablist": "Sélection de la tôle",
  "invalidData": "Données de découpe invalides.",  // en: "Invalid cutting data." (DONE + 0 sheets)
  "empty": "…"                                 // if a viewer-specific empty differs from the summary's
}
```

- Both locales, **complete** (no missing keys — the FT-000 i18n gate). Reuse existing `nesting.run.*`
  where it already says the right thing (don't duplicate). `{n}` uses next-intl interpolation.

---

## Edge Cases

- **Never nested** (`ok(null)`) → summary empty island + no viewer (unchanged R5 empty behavior).
- **`DONE` with zero sheets** (invalid persisted data — FT-060 guarantees `DONE ⇒ ≥1 sheet`) → the
  `viewer.invalidData` **inline error** (fail loud), summary still shows metrics.
- **`FAILED`** → reason via the summary; no viewer.
- **Section read fault** (`!ok`) → inline `role="alert"` i18n error, page still renders (project resolved).
- **Archived/inactive project** → viewer still shows history (read-only); nesting _trigger_ stays gated by
  R5's `nestingDisabled` (unchanged) — visualization of a past job is not gated on active status.

---

## Test Requirements

### Unit / Component

- Covered by R1/R2 for the pieces. R3 adds no new component.

### Page (extend `page.test.tsx`)

- `getLatestJob` mocked: `ok(job[DONE, 1 sheet])` → the viewer renders (assert a `SheetLayout`
  `role="img"` / the viewer group is present) below the summary.
- `ok(job[DONE, 2 sheets])` → sheet tablist present.
- `ok(null)` (never nested) → summary empty, **no** viewer.
- `ok(job[DONE, 0 sheets])` → `viewer.invalidData` inline error, no viewer.
- `ok(job[FAILED])` → reason shown, no viewer.
- `err(INTERNAL)` → inline section error, page still renders.
- Reconcile the existing R5 mocks (`listJobs` → `getLatestJob`) so the suite stays green.

### Integration

- _Deferred_.

### E2E

- Deferred to R4 (viewer-visible on an authenticated nested project).

---

## Definition of Done for R3

- [x] Page uses `getLatestJob` for both the summary and the viewer (one owned call; `listJobs` no
      longer called from the page).
- [x] `SheetLayoutViewer` renders under `NestingJobSummary` in the Imbrication section for a `DONE` job
      with sheets; RSC `SheetLayout`s built server-side + passed via `renderedSheets` (geometry not
      shipped as data).
- [x] Empty (never nested) / `FAILED` (reason, no viewer) / `DONE`-zero-sheets (`invalidData` inline
      error) / section-read-fault (inline error) states correct; section order preserved.
- [x] i18n `en`/`fr` complete for `nesting.viewer.*`; no hardcoded strings; dark mode + responsive.
- [x] `page.test.tsx` extended + green; gate green: `pnpm typecheck`, `lint`, `format:check`, `test`.

**Status: COMPLETE (2026-07-12).** Project detail reads `getLatestJob` (one owned call -> summary + viewer); `SheetLayoutViewer` renders under the summary for a `DONE` job; `DONE`-zero-sheets -> inline invalid-data error. `nesting.viewer.*` i18n (en/fr). `page.test` extended to 19 cases.
