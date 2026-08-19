# FT-070 · R4 — Tests + wrap-up (e2e + acceptance sweep)

**Parent:** [07-results-visualization.md](07-results-visualization.md) → Requirement R4
**Depends on:** R1–R3 (the whole feature). Unit + component + page matrices shipped **with** their rounds
(R1–R3), so R4 is the **e2e leg + the acceptance/DoD sweep**, plus any gap the sweep finds.
**Goal:** close FT-070 — confirm the viewer is reachable + correct end-to-end, walk the parent Acceptance
Criteria, flip Status → COMPLETE.

> **Branch:** `feat/ft-070-r4-tests-and-wrapup` — off `feat/ft-070-results-visualization` (two-level
> flow). Merged **locally** into the feature branch when done. After R4, **one feature PR
> `feat/ft-070-results-visualization → develop`** closes FT-070.
>
> **Commit messages:**
> C1 `test(nesting): e2e — sheet-layout viewer on a nested project` ·
> C2 `docs(nesting): FT-070 acceptance sweep + mark feature complete`

---

## Design

### What is already covered (shipped R1–R3)

| Layer                        | Where (shipped)                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Geometry transforms (shared) | `shared/utils/geometry/{rotate,translate}-polygon.test.ts`, `transform-placement.test.ts` (R1) — 0°/90°, bbox-min→`x,y`, direction fixture |
| Layout view-model            | `nesting/domain/sheet-layout.test.ts` (R1) — join, multi-sheet, dims from run params, missing-partId skip                                  |
| Path serializer              | `shared/utils/geometry/polygon-to-svg-path.test.ts` (R1, moved)                                                                            |
| Service read                 | `services/nesting.service.test.ts` (R1) — `getLatestJob` owned / null / NOT_FOUND / INTERNAL                                               |
| RSC leaf + golden SVG        | `components/sheet-layout.test.tsx` (R2) — paths, viewBox, no per-part transform, degenerate, a11y + `simple-job` SVG snapshot              |
| Client shell                 | `components/sheet-layout-viewer.test.tsx` (R2) — zoom/pan/reset, tab switch, keyboard/aria                                                 |
| Page wiring                  | `[projectId]/page.test.tsx` (R3) — DONE viewer, multi-sheet tabs, empty, `DONE`-0-sheets error, FAILED, error                              |

### C1 — e2e

- **Auth is already covered** — `/api/nesting` auth is FT-060 · R6 (`nesting-auth.spec.ts`); FT-070 adds
  **no API route**, so there is no new auth leg.
- **Viewer-visible e2e:** if the e2e harness can reach an **authenticated project-detail with a nested
  job** (a seeded/fixtured `DONE` job — check the `projects`/existing dashboard e2e setup), add a focused
  spec asserting the layout `<svg>` (`role="img"`) + a zoom control are present, and (multi-sheet) the
  sheet tablist. **If no authenticated-with-nested-job fixture exists** (the FT-040/050/060 e2e are
  auth-boundary only, no seeded DB), **do not fabricate a DB harness** — record that the authed viewer is
  proven at the **page/component layers** (R2/R3) and keep the e2e to what the harness supports. Note the
  decision in the spec/DoD (honest coverage, the house precedent).

### C2 — acceptance sweep + close

1. Walk the parent **Acceptance-criteria → evidence** map (below); run the dev server and manually verify:
   nest a project (rectangle + circle DXF → `PARTS_READY` → Nest) → the viewer shows the sheet with the
   parts placed; zoom/pan/reset work; a multi-sheet job exposes tabs; a never-nested project shows empty;
   a `FAILED` (too-large part) shows the reason and no layout.
2. `07-results-visualization.md` — check Acceptance Criteria + DoD boxes; flip **Status → COMPLETE** with
   the shipped-summary + any recorded deviations.
3. Confirm no `architecture-design.md` drift (R1 moved the serializer to §1's shared geometry; §3 read
   path unchanged — note if a sync is needed).

No code in C2 (unless the sweep finds a genuine gap → fill it in C1's spirit + note it).

### Acceptance-criteria → evidence map

| Acceptance criterion (parent)                                           | Evidence                                                                      |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `DONE` job → SVG layout (sheet + placed parts) below the summary        | `sheet-layout.test.tsx`; `page.test.tsx` DONE; manual run                     |
| Zoom / pan / reset-fit; multi-sheet navigation                          | `sheet-layout-viewer.test.tsx`; `page.test.tsx` multi-sheet                   |
| Metrics from the persisted job; algorithm never rerun                   | R5 summary reused; FT-070 is read-only (no packing/write in code)             |
| Never-nested empty; `FAILED` reason; `DONE`-0-sheets invalid-data error | `page.test.tsx` null / FAILED / 0-sheets                                      |
| Geometry _processing_ server-side; ownership enforced                   | server-rendered `SheetLayout` via `renderedSheets`; `getLatestJob` owned test |
| Placed parts match the packer (90° swap, bbox-min at `x,y`)             | `transform-placement.test.ts` + golden `simple-job` SVG snapshot              |
| Responsive / dark-mode / keyboard + aria; i18n en/fr                    | component tests (aria/keyboard); i18n keys present (R3)                       |
| All FT-000 gates pass                                                   | the R4 full-gate run (below)                                                  |

---

## Edge Cases (sweep focus)

- **Manual multi-sheet** — force overflow (small sheet or high quantity) to confirm real tab navigation,
  not just the unit fixture.
- **Manual degenerate** — a zero-area confirmed part renders without breaking the sheet SVG.
- **Manual zoom extremes** — reset/fit always recovers a framed view.

---

## Test Requirements

### Unit / Component / Page

- _Already shipped R1–R3_ (see the coverage table). R4 adds none unless the sweep finds a gap.

### E2E

- `tests/e2e/…` — viewer-visible on an authenticated nested project **iff** the harness supports a seeded
  `DONE` job; otherwise recorded as page/component-covered (no fabricated DB harness — the FT-040/050/060
  precedent). **(C1)**

### Integration

- _Deferred_ (no real-PG harness).

---

## Definition of Done for R4

- [x] E2E: viewer-visible spec added **or** the coverage decision recorded (harness limit), green against
      the prod build alongside the existing e2e suite. _(C1)_
- [x] Acceptance-criteria → evidence map walked; a manual dev-server run confirms layout + zoom/pan/nav +
      empty + `FAILED`. _(C2)_
- [x] `07-results-visualization.md` Status → COMPLETE (boxes checked, shipped-summary + deviations); no
      arch drift (or synced). _(C2)_
- [x] Full gate — `pnpm typecheck`, `lint`, `format:check`, `test`, `pnpm e2e`, `build` — all green.
- [x] Feature ready for the single PR `feat/ft-070-results-visualization → develop`.

**Status: COMPLETE (2026-07-12).** Unit/component/page matrices shipped R1-R3 (see coverage table). E2E: no new API route -> no new auth leg; authed viewer proven at page/component layers (no DB-seed harness, the FT-040/050/060 precedent). Acceptance sweep walked; full gate green: typecheck / lint / format:check / test 769 / build / e2e.
