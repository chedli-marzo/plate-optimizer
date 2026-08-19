# FT-080 · R2 — ReportService + route + DI

**Parent:** [08-pdf-reports.md](08-pdf-reports.md) → Requirement R2
**Depends on:** R1 (`toReportModel`, `renderReportPdf`, `ReportModel`), FT-060 (`NestingService.getJob`),
FT-020 (`ProjectService.get` — project name). Mirrors the `NestingService` shape (structural ports,
`Result`, never throws).
**Goal:** the impure layer — an owner-checked `ReportService.generate(userId, jobId)` that loads the job,
builds + renders the PDF; and the `GET /api/reports/[jobId]` route that
streams it. **No UI** (that is R3).

> **Branch:** `feat/ft-080-r2-service-route-and-status` — off `feat/ft-080-pdf-reports` (two-level flow).
> Merged **locally** when done.
>
> **Commit messages:**
> C1 `feat(reports): ReportService (own → build → render, stateless)` ·
> C2 `feat(reports): GET /api/reports/[jobId] streaming route + error map` ·
> C3 `feat(reports): wire ReportService into DI`

---

## Design

### C1 — `ReportService` (`modules/reports/report.service.ts`)

The workflow owner. Reaches other modules only through **injected structural ports** (ADR-012 — `reports`
never imports `modules/nesting`/`modules/projects`).

```ts
export type ReportErrorCode = "NOT_FOUND" | "NOT_READY" | "INTERNAL"
export interface ReportError {
  readonly code: ReportErrorCode
  readonly cause?: unknown
}

export interface GeneratedReport {
  readonly body: Buffer // or a Node Readable stream (renderReportPdf's output)
  readonly filename: string // slugified project name + short job id
}

// Ports (the real NestingService / ProjectService satisfy them):
interface NestingJobPort {
  getJob(userId: string, jobId: string): Promise<Result<NestingResult, { code: string }>>
}
interface ProjectAccessPort {
  get(
    userId: string,
    id: string,
  ): Promise<Result<{ name: string; status: ProjectStatus }, { code: string }>>
}

export interface ReportService {
  generate(userId: string, jobId: string): Promise<Result<GeneratedReport, ReportError>>
}
```

**`generate` flow:**

1. `jobs.getJob(userId, jobId)` → foreign/missing collapses to `NOT_FOUND` (the port already owner-checks
   through the project); any other code → `INTERNAL`.
2. Guard: `job.status !== "DONE"` → `NOT_READY` (a `FAILED`/other job is not reportable).
3. `projects.get(userId, job.projectId)` for `name` + `status` (owned; `NOT_FOUND`/`INTERNAL`).
4. `toReportModel(result, project)` → `renderReportPdf(model, labels)` → `body`. Labels: the service is
   framework-independent, so it takes a **`labels` bundle** as an argument (the route supplies the
   localized strings from `getTranslations` — the `EmailService`/action precedent). A render throw →
   `INTERNAL` (logged, no cause leaked).
5. Return `{ body, filename }` where `filename = report-${slug(project.name)}-${jobId.slice(0,8)}.pdf`.

**No status write** — the service reads and renders; it never calls `advanceStatus`. Downloading a report
leaves the project exactly as it was (review decision 2026-07-12: report is stateless generation).

`ReportError` + **presentation map** (`map-report-error.ts`): `NOT_FOUND` 404, `NOT_READY` 409, `INTERNAL`
500 → status + i18n key. Non-enumerating (the FT-020/060 pattern).

### C2 — `GET /api/reports/[jobId]` (`src/app/api/reports/[jobId]/route.ts`)

- `runtime = "nodejs"` (react-pdf needs Node), `dynamic = "force-dynamic"`, `withRequestContext`.
- Flow: `getServerSession` → `unauthorized()` (JSON 401) if none → `jobIdSchema` (cuid) on `await
ctx.params` → `badRequest` on fail → resolve the request-locale labels (`getTranslations("reports")`) →
  `reportService.generate(user.id, jobId)`.
- **Success:** `new Response(body, { headers: { "Content-Type": "application/pdf", "Content-Disposition":
`attachment; filename="${filename}"`, "Cache-Control": "private, no-store" } })`.
- **Error:** map via `reportErrorPresentation` → JSON `{ error: CODE }` at the mapped status (log 5xx
  cause only, never returned). Reuse the FT-060 `http.ts` helpers (`unauthorized`/`badRequest`) — extract
  to a shared spot or mirror.
- Validator: reuse/`jobIdSchema` (cuid) — the FT-060 `nesting-run-validators` `jobIdSchema` or a local
  `reports` validator.

### C3 — DI (`src/server/di.ts`)

```ts
reportService = createReportService({
  jobs: nestingService, // satisfies NestingJobPort (getJob)
  projects: projectService, // satisfies ProjectAccessPort (get)
  renderReportPdf, // R1 pure renderer
})
```

No new env, no new table, no migration.

---

## Edge Cases

- **Foreign/unknown `jobId`** → `NOT_FOUND` 404 (non-enumerating; `getJob` owner-checks).
- **Non-`DONE` job** (`FAILED`/`PENDING`) → `NOT_READY` 409.
- **Render throw** → `INTERNAL` 500, cause logged, generic token returned.
- **Concurrent / repeated reports** → each generates independently and identically; no state, no lock,
  no dedup.

---

## Test Requirements

### Handler (route)

- `app/api/reports/[id]/route.test.ts` — unauth → 401 JSON; bad id → 400; foreign job (`generate` →
  `NOT_FOUND`) → 404; non-`DONE` (`NOT_READY`) → 409; success → 200, `Content-Type: application/pdf`,
  `Content-Disposition: attachment`, body starts `%PDF-`.

### Service (unit, ports faked)

- `report.service.test.ts` — owned `DONE` job → `{ body: %PDF, filename }`; foreign → `NOT_FOUND`;
  non-`DONE` → `NOT_READY`; render throw → `INTERNAL`; **no `advanceStatus`/write is ever called**
  (stateless). Deterministic (inject the R1 renderer or a fake).

### Integration

- _Deferred_.

### E2E

- Deferred to R4 (`reports-auth.spec.ts`).

---

## Definition of Done for R2

- [x] `ReportService.generate` — owned load, `NOT_READY` for non-`DONE`, build+render, returns
      `{ body, filename }`; **no status write**; never throws across its boundary; never imports the PDF engine.
- [x] `GET /api/reports/[jobId]` — `nodejs` runtime; 401/400/404/409 + 200 `application/pdf` attachment;
      no `cause` leak; validated `jobId`.
- [x] `ReportError` + presentation map; DI wired (nesting + project ports + renderer); no new env/table.
- [x] Handler + service tests green; gate green: `pnpm typecheck`, `lint`, `format:check`, `test`.

**Status: COMPLETE (2026-07-12).** `ReportService.generate` (own→NOT_READY-if-not-DONE→render, stateless, engine injected); `GET /api/reports/[jobId]` (nodejs, streams application/pdf attachment); `reportErrorPresentation`; `reports` i18n (pdf.* + errors.*); DI wired (reuses nesting+project services). Handler+service+error-map tests green.
