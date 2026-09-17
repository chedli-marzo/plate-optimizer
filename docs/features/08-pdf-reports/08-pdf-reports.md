# FT-080 — PDF Reports

**Status:** ✅ COMPLETE (2026-07-12) — R1–R4 shipped; all acceptance criteria + DoD met; full gate green. Net-new: on-demand vector PDF report (`@react-pdf/renderer`) drawn from the shared `toSheetLayout` geometry, streamed from `GET /api/reports/[jobId]`, downloaded from project detail. Stateless (no status change — REPORT_READY deferred). Closes the MVP happy path.
**Depends on:** FT-070 (`LayoutView` / `toSheetLayout` — the renderer-agnostic geometry view-model this
reuses; the `SheetLayout` SVG was its first consumer, the PDF is the second), FT-060 (the immutable
`NestingJob` + `Sheet` + `RunSnapshot` metrics/parameters — the only data a report reads;
`NestingService.getJob` for owned access), FT-050 (`NestingParameters` snapshotted on the job — sheet
size, material, thickness, price), FT-020 (project ownership + `name`/`createdAt`).
**Core modules:** `modules/reports` (report view-model + the react-pdf document), `shared/utils/geometry`
(reused, unchanged), `app/api/reports/[jobId]`, `app/(dashboard)/dashboard/projects/[projectId]` (the
download trigger).
**Feature branch:** `feat/ft-080-pdf-reports` (off `develop`). Each requirement branches off **this**
branch (e.g. `feat/ft-080-r1-report-model-and-pdf`) and merges back **locally** (no per-R PR); one PR —
feature → `develop` — closes the feature (two-level flow, `CONTRIBUTING.md`).
**Last Updated:** 2026-07-12

> Turns the immutable `NestingJob` into a **professional, downloadable PDF cutting report** — project
> summary, per-sheet vector layouts, material + cost summaries, and utilization — generated **on demand**
> and **streamed**, never stored. The PDF is drawn from the **same `LayoutView` geometry** that FT-070
> renders on screen (via `@react-pdf/renderer`'s vector `<Svg>`/`<Path>` primitives), so **the report
> matches the on-screen layout** by construction. **DXF files are never reprocessed and the nesting
> algorithm never reruns** — the report reads only the stored job.
> See `docs/features/main.md` FT-080, `docs/architecture-design.md` §1 (shared geometry), §3
> (`NestingService`).

---

## Pipeline

```text
NestingJob (immutable) ──▶ NestingService.getJob(userId, jobId)   ── owned aggregate: job + sheets + snapshot
                                        │
                                        ▼
                         toReportModel(result, project)           ── pure view-model (reuses toSheetLayout)
                                        │
                                        ▼
                         <ReportDocument model=…/>                ── @react-pdf/renderer (vector, server)
                                        │  renderReportPdf()
                                        ▼
                 GET /api/reports/[jobId] ──▶ application/pdf (stream, attachment)
```

Same geometry pipeline as FT-070 — one `toSheetLayout`, two renderers (SVG on screen, react-pdf `<Path>`
in the PDF). This is exactly the "renderer-agnostic `LayoutView`" extension point FT-070 recorded.

**Status change (amended 2026-09-17).** The report bytes are still not stored, but a successful render
advances the project `NESTED → REPORT_READY` (post-render, non-fatal, guarded so a re-download is a no-op)
so the final workflow step on the project page lights up. The original R2 decision left `REPORT_READY`
unused, which left the stepper permanently stuck at step 4.

---

## Invariants (load-bearing)

- **Read-only. No reprocessing, no rerun, no write.** A report reads a persisted `NestingJob` (metrics +
  snapshot geometry/parameters) + its project row. **No DXF parsing, no packing, no metrics recompute, and
  no DB write at all** — generation is a pure read→render→stream. (main.md: "DXF files are never
  reprocessed.")
- **FT-080 performs NO geometry.** It consumes the `ReportModel` built from `toSheetLayout`; all placement,
  rotation, bbox normalization, and coordinate transforms remain owned by the FT-070 / shared geometry
  pipeline (`transformPlacement`/`rotatePolygon`/`translatePolygon`/`boundsOf`/`toSheetLayout`). The PDF
  layer is **presentation-only** — it knows how to _draw_ geometry, never how it is _computed_.
- **The renderer is abstracted behind `renderReportPdf(model)`.** The service and the route **never import
  `@react-pdf/renderer`** — only `renderReportPdf` knows the engine. Swapping to `pdfkit` (or a PNG/HTML
  export later) changes that one module and nothing else. This is a load-bearing architecture boundary,
  not an implementation detail.
- **Deterministic — same job → same PDF.** The report is a pure function of the immutable job + project.
  **No `Date.now()` / no generation timestamp is baked into the document** (it would break determinism and
  the pure-layer clock ban). Any date shown is sourced from the **job** (`job.createdAt`, i.e. when nesting
  ran) or the project — never "now".
- **Matches the screen by construction.** The PDF sheet drawing consumes the **same** `LayoutView` (same
  `toSheetLayout`, same absolute polygons, same Placement Contract) as the FT-070 viewer — so it cannot
  drift from what the user reviewed. (Exit criterion: "Generated reports match on-screen layouts.")
- **On-demand, not persisted.** The PDF is generated per request and streamed; nothing is stored. Because
  the job is immutable, regeneration yields identical bytes — storage would add infra (upload, cleanup,
  staleness) for no MVP benefit. (Persist later only if reports get large/expensive — recorded in Future.)
- **Ownership is transitive through the project.** Every request resolves the job through
  `NestingService.getJob` (owner-scoped → `NOT_FOUND` on foreign/missing). No report renders for a job the
  caller doesn't own; the client supplies only a validated `jobId`.
- **The report is for a specific job (`jobId`)**, not "the latest" — a stable permalink. The UI links the
  latest `DONE` job's id; the route works for any owned job id.

---

## Report contents (scope → data source)

Every value comes from the owned `NestingResult` (`job` + `sheets`) and the project — nothing recomputed.

| Section (scope)      | Content                                                                                                | Source                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| **Project summary**  | project name, status, run date, mode (`FAST`) + `algorithmVersion`                                     | `project.name`/`status`; `job.createdAt`; `job.snapshot.strategy`/`algorithmVersion`                            |
| **Utilization**      | utilization %, waste %, sheets required                                                                | `job.utilization`, `job.wastePercent`, `job.sheetsRequired`                                                     |
| **Sheet layouts**    | one vector layout per sheet (sheet outline + edge-margin guide + placed parts) + per-sheet utilization | `toSheetLayout(result)` → `LayoutView.sheets[]` (reused FT-070), `sheet.utilization`                            |
| **Material summary** | material name, sheet W×H×thickness (mm), density (kg/m³), estimated weight (kg)                        | `job.snapshot.parameters` (`material`, `sheetWidth/Height/Thickness`, `materialDensity`); `job.estimatedWeight` |
| **Cost summary**     | price per sheet, sheets required, total estimated cost — or "cost not computed"                        | `job.snapshot.parameters.pricePerSheet`; `job.sheetsRequired`; `job.estimatedCost` (null → not computed)        |

`FAILED` jobs have no sheets/metrics → **not reportable** (the UI only offers download for a `DONE` job;
the route returns a typed error for a non-`DONE` job).

---

## Rendering model (locked)

**Vector PDF via `@react-pdf/renderer`, server-side, streamed.** No headless browser.

- The `ReportDocument` is a react-pdf `<Document>` of `<Page>`s built from the pure `ReportModel`. Sheet
  layouts use react-pdf's **`<Svg>`/`<G>`/`<Rect>`/`<Path>`** primitives; the `d` strings come from the
  **shared `polygonToSvgPath`** applied to the same absolute polygons `toSheetLayout` produced — the PDF
  and the on-screen SVG share the serializer + coordinates.
- **Y-axis:** geometry is Y-up; PDF (like SVG) is Y-down. The document applies the **same Y-flip policy**
  the FT-070 `SheetLayout` uses (a `<G transform>` / viewBox flip), factored so both renderers agree.
- **Pure + deterministic:** `renderReportPdf(model)` is a function of the model only — no clock, no RNG,
  no network. `renderToStream`/`renderToBuffer` (Node) yields the bytes the route streams.
- **Node runtime:** the route is `runtime = "nodejs"` (react-pdf needs Node, not edge).

**React 19 compatibility is an R1 gate.** `@react-pdf/renderer` must render under the repo's React 19.
R1 verifies with a smoke render (a real `%PDF` buffer); if it is incompatible, the **fallback is `pdfkit`

- a small SVG-path drawer** (same `LayoutView` input, same output contract) — recorded so the seam is
  known. The `ReportModel` + `renderReportPdf` contract is engine-agnostic either way.

---

## Security & policy

Same posture as FT-060/070, applied to a streamed read.

- **Ownership via `NestingService.getJob`** — foreign/missing `jobId` → `NOT_FOUND` (404), no existence
  leak, no bytes.
- **Validated input only** — `jobId` is a cuid (Zod); nothing else comes from the client. No geometry, no
  parameters, no filenames from the client.
- **No internal-detail leak** — `ReportError` maps to a status + safe token via a single presentation map
  (the house pattern); 5xx `cause` is logged, never returned. A stream that fails mid-flight is logged.
- **Content headers** — `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="…"`
  (a slugified project name + short job id; no PII beyond the user's own project name), `Cache-Control:
private`. `runtime = "nodejs"`, `dynamic = "force-dynamic"`.
- **Bounded work** — the sheet/part count is already capped at run time (`MAX_NESTING_PARTS`, FT-060), so
  the PDF's node count is bounded by construction; no new guard needed.
- **Rate limiting deferred but flagged** — report generation is CPU-bound; a candidate for the shared
  limiter alongside `/api/nesting`.

---

## Requirements

### R1 — Report view-model + PDF document (`modules/reports`)

- Add **`@react-pdf/renderer`** (justify: server-side vector PDF, no Chromium, reuses the geometry
  pipeline; verify React 19 compat with a smoke render — fallback `pdfkit` recorded).
- **`toReportModel(result, project)`** — pure view-model: project summary fields + metrics + material +
  cost + the reused `toSheetLayout(result)` `LayoutView`. No I/O, no clock (dates come from the job).
- **`ReportDocument` + `renderReportPdf(model)`** — the react-pdf `<Document>` (project/metrics page →
  per-sheet vector layout pages → material/cost tables), drawn from `ReportModel`; sheets via `<Svg><Path>`
  with the shared `polygonToSvgPath` + the shared Y-flip. Deterministic. Unit tests (model) + a render
  smoke (non-empty `%PDF-`; stable across two renders of the same model).

### R2 — `ReportService` + route + DI

- **`ReportService.generate(userId, jobId)`** — owner-check + load via a `NestingJobPort` (satisfied by
  `NestingService.getJob`); reject a non-`DONE` job (`NOT_READY`); read the project **name** via a
  `ProjectAccessPort`; build the model; render the bytes. Returns `{ body, filename }` or a typed
  `ReportError`. **No status write** — stateless read (the report doesn't change project state).
- **`GET /api/reports/[jobId]`** (`runtime = "nodejs"`, `force-dynamic`) — auth → validate `jobId` (cuid)
  → `reportService.generate` → `200 application/pdf` (attachment) or the mapped error (JSON). `ReportError`
  - presentation map (`NOT_FOUND` 404, `NOT_READY` 409, `INTERNAL` 500). DI wiring (inject the nesting +
    project ports + the renderer).

### R3 — Download trigger + i18n (project detail)

- On `[projectId]`: a **"Download report"** control in the Imbrication section, shown only for a latest
  **`DONE`** job, linking to `/api/reports/{job.id}` (a same-origin `<a download>` — cookie auth, no client
  JS needed). Disabled/absent otherwise. i18n `en`/`fr`, dark mode, responsive.

### R4 — Tests + wrap-up

- **Unit:** `toReportModel` (all sections; unpriced → "not computed"; multi-sheet), render smoke.
  **Handler:** route (auth 401, bad id 400, foreign → 404, non-`DONE` → 409, `DONE` → 200 `application/pdf`
  - `Content-Disposition`). **Service:** ownership, `NOT_READY`, stateless (no write). **E2E:** `reports-auth.spec.ts`
    (unauth `GET /api/reports/[id]` → JSON 401, no redirect). Acceptance + DoD sweep; flip Status → COMPLETE.

---

## Acceptance Criteria

- [x] A `DONE` job produces a downloadable PDF containing: project summary, one vector layout per sheet,
      material summary, cost summary (or "cost not computed"), and utilization/waste — all from the stored
      job, no DXF reprocessing, no algorithm rerun.
- [x] The PDF sheet layouts **match the on-screen FT-070 layout** (same `toSheetLayout` geometry + Placement
      Contract) — a part rendered 90° on screen is 90° in the PDF, in the same position.
- [x] Report is **generated on demand and streamed** (`application/pdf`, `attachment`); nothing is stored;
      regenerating the same job yields an identical document.
- [x] Ownership enforced (foreign/missing `jobId` → 404, no leak); a non-`DONE` job is not reportable.
- [x] Generation persists no report bytes; its only write is the guarded `NESTED → REPORT_READY` advance
      (amended 2026-09-17 — originally "no status change at all").
- [x] The service + route never import the PDF engine — only `renderReportPdf` does (swappable to pdfkit);
      FT-080 performs no geometry (consumes the `ReportModel`).
- [x] Responsive, dark-mode-safe trigger; i18n `en`/`fr`, no hardcoded strings; meaningful non-enumerating
      errors, no `cause` leak.
- [x] All FT-000 gates pass (typecheck, lint, format, test, e2e, build).

---

## Edge Cases

- **`FAILED` / never-nested project** → no download offered; the route returns `NOT_READY` (409) for a
  non-`DONE` job id and `NOT_FOUND` (404) for an unknown/foreign id.
- **`pricePerSheet` unset** → cost section shows "cost not computed"; the rest of the report renders.
- **Missing `material`** → material section shows a neutral placeholder (e.g. "—"), never a crash.
- **Degenerate / zero-area part** → skipped in the sheet drawing (the `toSheetLayout`/`polygonToSvgPath`
  degenerate guards), never a broken page.
- **Many sheets** → one layout block/page per sheet; bounded by the run's part cap.
- **Repeated downloads** → each generates the same bytes; no state changes, no dedup, no error — the job
  is immutable, so regeneration is deterministic and idempotent.
- **Render failure** → logged; the client gets a failed download / mapped error (no partial-success masking).

---

## Build Order

1. R1 — `modules/reports`: `toReportModel` + `ReportDocument`/`renderReportPdf` (+ `@react-pdf/renderer`).
2. R2 — `ReportService` + `GET /api/reports/[jobId]` + DI + status advance.
3. R3 — download trigger on project detail + i18n.
4. R4 — tests (unit/handler/service/e2e auth) + acceptance/DoD sweep.

---

## Exit Criteria

A user with a nested project downloads a professional PDF — project summary, every sheet drawn as vector
geometry identical to the on-screen layout, material + cost + utilization — generated on demand from the
immutable job, with the project advanced to `REPORT_READY`, ownership-enforced and deterministic. **This
closes the MVP happy path: upload → parse → confirm → configure → nest → review → report.**

---

## Definition of Done

Follows `docs/definition-of-done.md`:

- [x] TypeScript strict (no `any`); ESLint incl. layer boundaries (`modules/reports` reaches other modules
      only via injected ports; DB only behind Prisma) + no raw `process.env`/`console`
- [x] Responsive, dark-mode-safe download trigger; i18n `en`/`fr`, no hardcoded strings
- [x] Meaningful, non-enumerating errors; user-safe token; no `cause` leak
- [x] Loading / empty (no `DONE` job → no trigger) / error states
- [x] Tests — unit + handler + service + e2e per `Test Requirements`
- [x] Docs updated — this file, per-R plan docs, architecture-design if drift

### Architecture gates

- [x] No business logic in the route; report model + document are **pure**/deterministic; the service owns
      only ownership + assembly; geometry reused from `shared` (not re-derived); PDF engine only behind
      `renderReportPdf`
- [x] Data access only via `NestingService`/`ProjectService` ports (ADR-012); DB only behind Prisma
- [x] Fully read-only — no DB write, no status change; the `NestingJob` is never mutated; no DXF reprocessing

---

## Out of Scope (MVP non-goals)

Persisting/caching the PDF (on-demand only — storage is a Future note); emailing/scheduling reports;
multi-language _content_ inside one PDF (the document renders in the request locale; a locale switch is
per-request, not embedded); custom branding/templates/themes; report history or diffing; CSV/XLSX export;
selecting which sheets/sections to include; headless-browser HTML-to-PDF (rejected — vector react-pdf is
the engine); per-plan report quotas (→ FT-100).

## Future (intentional extension points)

Persist to object storage (the `ReportService` seam) if reports get large/expensive; a `reports` table for
history/permalinks; branded templates behind the `ReportDocument` component; the same `ReportModel` can
target other formats (PNG/print HTML) — it is engine-agnostic, exactly as `LayoutView` is renderer-agnostic.

---

## Open Decisions (resolved 2026-07-12, via AskUserQuestion)

- **PDF engine** — **`@react-pdf/renderer`** (server-side vector PDF). Reuses the `toSheetLayout` geometry
  via react-pdf `<Svg>`/`<Path>`; one geometry pipeline, deterministic, no Chromium/Playwright/Puppeteer,
  serverless-friendly, streams directly. Vector output is a better fit for an engineering report than a
  browser screenshot. Chosen over headless Chromium (heavy/fragile on Vercel). Fallback `pdfkit` if a
  React 19 incompat surfaces (R1 gate). ✅
- **Delivery** — **on-demand stream** from `GET /api/reports/[jobId]`; **no storage**. The `NestingJob` is
  immutable ⇒ same job → same bytes, so persistence adds infra (S3/R2, cleanup, staleness) for no MVP
  benefit. Chosen over generate-and-persist (revisit only if reports get large). ✅
- **Report scope + status** — a report targets a **specific `jobId`** (stable permalink); the UI links the
  latest `DONE` job. **Generation changes no state** — nothing is persisted, so the project status is not
  advanced; `REPORT_READY` is deferred until reports are stored (per review 2026-07-12). ✅
- **Renderer abstraction** — the engine lives only behind `renderReportPdf(model)`; the service/route never
  import it. A `pdfkit`/PNG/HTML swap touches one module. Locked as an invariant. ✅
- **Shared drawing theme** — sheet/part stroke widths, margin dash, and pad live in `shared/reporting`
  (consumed by both the FT-070 SVG and the PDF) so the two stay visually aligned; colors stay per-renderer
  (SVG = semantic dark-mode classes; PDF = a fixed print palette). ✅
- **Determinism** — **no baked generation timestamp**; dates shown come from the job/project, so the PDF is
  a pure function of the immutable job (matches + reproducible). ✅

---

## Related

- `docs/features/main.md` — FT-080; FT-070 (the on-screen layout it mirrors), FT-060 (the job it reports on)
- `docs/features/07-results-visualization/07-results-visualization.md` — `LayoutView`/`toSheetLayout`,
  Placement Contract, the renderer-agnostic view model this reuses
- `docs/features/06-nesting-engine/06-nesting-engine.md` — `NestingJob`/`Sheet`/`RunSnapshot`, metrics
- `docs/features/02-projects/02-projects.md` — ownership, `advanceStatus`, `NESTED → REPORT_READY`
- ADR-012 (data-access / module boundaries)
