# FT-080 · R4 — Tests + wrap-up (e2e auth + acceptance sweep)

**Parent:** [08-pdf-reports.md](08-pdf-reports.md) → Requirement R4
**Depends on:** R1–R3 (the whole feature). Unit / handler / service / page matrices shipped **with** their
rounds (R1–R3), so R4 is the **e2e auth leg + the acceptance/DoD sweep**, plus any gap the sweep finds —
mirrors FT-060 · R6 / FT-070 · R4.
**Goal:** close FT-080 — add `reports-auth.spec.ts`, walk the parent Acceptance Criteria, flip Status →
COMPLETE.

> **Branch:** `feat/ft-080-r4-tests-and-wrapup` — off `feat/ft-080-pdf-reports` (two-level flow). Merged
> **locally** when done. After R4, **one feature PR `feat/ft-080-pdf-reports → develop`** closes FT-080.
>
> **Commit messages:**
> C1 `test(reports): add reports-auth e2e spec` ·
> C2 `docs(reports): FT-080 acceptance sweep + mark feature complete`

---

## Design

### What is already covered (shipped R1–R3)

| Layer                    | Where (shipped)                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Report view-model        | `reports/report-model.test.ts` (R1) — sections, unpriced, null material, multi-sheet                          |
| PDF render (determinism) | `reports/render-report.test.ts` (R1) — `%PDF-`, byte-stable, degenerate/unpriced                              |
| Service (workflow)       | `reports/report.service.test.ts` (R2) — ownership, `NOT_READY`, stateless (no write), render-throw → INTERNAL |
| Handler (route)          | `app/api/reports/[id]/route.test.ts` (R2) — 401/400/404/409 + 200 `application/pdf`                           |
| Error map / validator    | `reports/map-report-error.test.ts`, `jobId` validator (R2)                                                    |
| Page wiring (trigger)    | `[projectId]/page.test.tsx` (R3) — download link present for `DONE`, absent otherwise                         |

The one layer left is the **e2e auth boundary** — the production-build check that the report route rejects
an unauthenticated request with a **JSON 401, not a redirect** (the FT-060/050/040 `*-auth.spec.ts`
precedent).

### C1 — `tests/e2e/reports-auth.spec.ts`

Mirrors `nesting-auth.spec.ts` — the **unauthenticated API leg only**, via the `request` fixture:

```ts
test("unauthenticated GET /api/reports/[id] is a JSON 401 (never a redirect)", async ({
  request,
}) => {
  const res = await request.get(`/api/reports/${A_CUID}`)
  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json") // JSON, not a PDF or HTML redirect
  expect(res.headers()["location"]).toBeUndefined()
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})
```

- Scope note in the doc comment: the **UI leg** (the download link on `/dashboard/projects/[projectId]`)
  is behind the `(dashboard)` guard, covered by `projects-auth.spec.ts` — not duplicated. The
  **authenticated** generate/stream path is proven at the service/handler/page layers. Real-Postgres
  integration stays **deferred** (no harness — the house precedent).
- The 401 short-circuits before any service/DB/render call, so no seeded data is needed.

### C2 — acceptance sweep + close

1. Walk the parent **Acceptance-criteria → evidence** map (below); run the dev server and manually verify:
   nest a project → **Download report** → the PDF opens with the project summary, one vector layout per
   sheet **matching the on-screen layout** (spot-check a rotated part), material + cost (+ an unpriced run
   showing "cost not computed") + utilization; re-download → identical PDF, no error, and the
   project status is unchanged (stateless generation).
2. `08-pdf-reports.md` — check Acceptance Criteria + Definition of Done; flip **Status → COMPLETE** with a
   shipped-summary + any recorded deviations (e.g. a pdfkit fallback if R1 hit a React 19 incompat).
3. Confirm no `architecture-design.md` drift (reports module + read path).

No code in C2 unless the sweep finds a gap (fill it in C1's spirit + note it).

### Acceptance-criteria → evidence map

| Acceptance criterion (parent)                                                 | Evidence                                                                   |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `DONE` job → PDF with summary / sheets / material / cost / utilization        | `report-model.test.ts` + render smoke; manual download                     |
| PDF layout matches on-screen (same geometry, 90° part)                        | shared `toSheetLayout` + `polygonToSvgPath` + Y-flip; manual spot-check    |
| On-demand stream, not stored; regeneration identical                          | route `application/pdf`; `render-report.test.ts` byte-stability            |
| Ownership (foreign/missing → 404); non-`DONE` not reportable (409)            | service + route tests; **`reports-auth.spec.ts`** (C1)                     |
| Stateless generation — download changes no project state; renderer abstracted | `report.service.test.ts` (no write called); engine only in `render-report` |
| Responsive/dark-mode trigger; i18n en/fr; no `cause` leak                     | page test + i18n keys (R3); error-map test (R2)                            |
| No DXF reprocessing / no algorithm rerun                                      | read-only by construction (reads the job; no parser/strategy import)       |
| All FT-000 gates pass                                                         | the R4 full-gate run (below)                                               |

---

## Edge Cases (sweep focus)

- **Manual unpriced run** — cost shows "cost not computed", weight still present.
- **Manual multi-sheet** — every sheet has its own page/block + utilization caption.
- **Manual re-download** — identical file; project status unchanged (stateless).
- **Manual rotated part** — a 90° part sits in the PDF exactly where the viewer shows it.

---

## Test Requirements

### Unit / Handler / Service / Page

- _Already shipped R1–R3_ (see the coverage table). R4 adds none unless the sweep finds a gap.

### E2E

- `tests/e2e/reports-auth.spec.ts`: unauth `GET /api/reports/[id]` → JSON 401, no redirect. **(C1)**

### Integration

- _Deferred_ (no real-PG harness — the FT-040/050/060/070 precedent).

---

## Definition of Done for R4

- [x] `reports-auth.spec.ts` — unauth `GET` → JSON 401 (no redirect); green against the prod build.
- [x] Acceptance-criteria → evidence map walked; a manual dev-server run confirms the download, the
      layout match, the unpriced path, and that download changes no project state.
- [x] `08-pdf-reports.md` Status → COMPLETE (boxes checked, shipped-summary + deviations); no arch drift.
- [x] Full gate — `pnpm typecheck`, `lint`, `format:check`, `test`, `pnpm e2e`, `build` — all green.
- [x] Feature ready for the single PR `feat/ft-080-pdf-reports → develop`.

**Status: COMPLETE (2026-07-12).** `reports-auth.spec.ts` (unauth GET→JSON 401, no redirect/PDF). Acceptance sweep walked; full gate green: typecheck / lint / format:check / test / e2e / build.
