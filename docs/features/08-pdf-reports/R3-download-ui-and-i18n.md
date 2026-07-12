# FT-080 · R3 — Download trigger + i18n (project detail)

**Parent:** [08-pdf-reports.md](08-pdf-reports.md) → Requirement R3
**Depends on:** R2 (`GET /api/reports/[jobId]`), FT-070 (the Imbrication section on `[projectId]` + the
`getLatestJob` data the page already loads).
**Goal:** let the user download the report — a **"Download report"** control on project detail, shown only
for a latest **`DONE`** job, linking to the R2 route. Plus the `reports` i18n namespace.

> **Branch:** `feat/ft-080-r3-download-ui-and-i18n` — off `feat/ft-080-pdf-reports` (two-level flow).
> Merged **locally** when done.
>
> **Commit messages:**
> C1 `feat(reports): download-report control on project detail` ·
> C2 `chore(i18n): reports namespace (en/fr)`

---

## Design

### C1 — the download control

The page already loads the latest job (`getLatestJob` → `latestJob`, FT-070 · R3). Add the control in the
**Imbrication** section, next to / below the layout viewer, gated on a `DONE` job.

**Same-origin `<a download>` — no client JS.** Auth is cookie-based and same-origin, so a plain anchor to
the route streams the PDF and the browser downloads it via `Content-Disposition`. No `useState`, no fetch,
no blob juggling.

```tsx
{
  latestJob?.job.status === "DONE" ? (
    <a
      href={`/api/reports/${latestJob.job.id}`}
      className={buttonVariants({ variant: "outline", size: "sm" })}
      // a real navigation/download, not a client route change
    >
      <FileDown aria-hidden />
      {tNesting(/* or tReports */ "download")}
    </a>
  ) : null
}
```

- Rendered by the server component; **no new client component** (the anchor is inert markup). If a
  pending/disabled affordance is wanted later, that's a small client wrapper — not needed for the MVP.
- Placed with the viewer so "review, then download" reads naturally. Shown **only** for `DONE` (no trigger
  for never-nested / `FAILED` — matches R2's `NOT_READY`).
- Icon from `lucide-react` (`FileDown` / `Download`); `buttonVariants` for the button look without making
  it a `<button>` (it's a link). Dark-mode + responsive via the shared variants.

**Decision — namespace:** put the label under a **new `reports` namespace** (`reports.download`,
`reports.title`, …) rather than overloading `nesting.*`, since the route/service errors also need
`reports.errors.*` (used by R2's presentation map). Keeps the feature's strings together.

### C2 — i18n (`messages/en.json` + `messages/fr.json`)

Add a `reports` namespace:

```jsonc
"reports": {
  "download": "Download report",              // fr: "Télécharger le rapport"
  "errors": {
    "notFound": "Report not found.",          // fr: "Rapport introuvable."
    "notReady": "This project has no completed nesting to report.", // fr: "…"
    "generic": "Something went wrong generating the report."        // fr: "…"
  }
}
```

- Both locales, **complete** (the FT-000 i18n gate). The route (R2) resolves these server-side via
  `getTranslations("reports")` for the error JSON keys + the PDF label bundle.
- The **PDF-internal labels** (section headings: "Project", "Utilization", "Material", "Cost", "Sheet {n}",
  units) also live under `reports.pdf.*` and are passed into `renderReportPdf` by the route (the document
  stays translation-free — R1). Add those keys here too.

---

## Edge Cases

- **No `DONE` job** (never nested / `FAILED`) → no download control (the section shows only the viewer /
  summary / empty state).
- **Archived project** → the control can still download a past report (read-only history); it is not gated
  on `isActive` (only the nest trigger is).
- **Locale** → the request locale drives both the page label and the PDF's internal labels (per-request; no
  locale baked into a stored artifact — there is none).

---

## Test Requirements

### Page (extend `page.test.tsx`)

- Latest job `DONE` → a download link with `href="/api/reports/{id}"` is present.
- Latest job `FAILED` / `ok(null)` (never nested) → **no** download link.

### Component

- None new (the anchor is inline server markup). If a client wrapper is added, test its disabled/pending
  state.

### Integration

- _Deferred_.

### E2E

- Deferred to R4.

---

## Definition of Done for R3

- [x] "Download report" link on `[projectId]` for a latest `DONE` job → `/api/reports/{jobId}`; absent
      otherwise; server-rendered anchor (no client JS), dark-mode + responsive.
- [x] `reports` i18n namespace complete (`en`/`fr`): `download`, `errors.*`, and the `pdf.*` label bundle
      the route passes into `renderReportPdf`; no hardcoded strings.
- [x] `page.test.tsx` extended (link present for `DONE`, absent otherwise) + green.
- [x] Gate green: `pnpm typecheck`, `lint`, `format:check`, `test`.

**Status: COMPLETE (2026-07-12).** Server-rendered `<a download href=/api/reports/{id}>` on project detail, shown only for a latest DONE job (no client JS); `reports.download` i18n (en/fr). `page.test` asserts link present for DONE / absent for FAILED + never-nested.
