# FT-060 · R5 — Trigger UI + latest-job summary (project detail)

**Parent:** [06-nesting-engine.md](06-nesting-engine.md) → Requirement R5
**Depends on:** R4 (`runNestingAction` — the dashboard mutation), R3 (`nestingService.listJobs` — the
newest-first job read + `NestingJobView` + `nestingErrorPresentation`), FT-020 · R6 (the project-detail
page this extends + `ProjectStatus`), FT-050 · R4 (the `NestingParametersForm` client-island +
actions-as-props precedent this mirrors).
**Goal:** the **user-facing trigger** on the project detail page — a **Nest** control (gated: enabled
only once the project is nesting-ready) with a run-pending state, plus a **latest-job metrics summary**
(status, sheets, utilization, waste, weight, cost, or the `FAILED` reason) and an empty state. Fully
i18n (`en`/`fr`), dark-mode, responsive, actions-as-props (ADR-012). **The full sheet-layout SVG
visualization is FT-070 — R5 is the trigger + metrics summary only.**

> **Branch:** `feat/ft-060-r5-trigger-ui` — off the **feature branch** `feat/ft-060-nesting-engine`
> (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged **locally** into the feature branch
> when done (no per-R PR). Each section is **one commit**.
>
> **Commit messages:**
> C1 `feat(nesting): add Nest trigger control + job-summary UI + i18n` ·
> C2 `feat(nesting): wire nesting run + latest-job summary into project detail`

---

## Design

### The FT-050 R4 shape, applied to the run trigger

The `NestingParametersForm` precedent: **module-owned client islands** that take the Server Action as a
**prop** (`action`) so `modules/nesting` never imports the app layer or `@/server/di` (ADR-012); the page
(the composition root) passes the real `runNestingAction`. One `useTranslations("nesting")` per island;
every string is a `nesting`-namespace key. The page (a Server Component) resolves the latest job
server-side and feeds a **lean projection** to the display island — the full `NestingJobView.snapshot`
(which carries part geometry) is **never shipped to the client**.

### C1 — the lean projection + the two islands

**`NestingJobSummaryView` + `toJobSummary` (`src/modules/nesting/nesting-job-summary.ts`).** A projection
of `NestingJobView` down to exactly what the summary renders — deliberately **dropping `snapshot`** (the
geometry) and `createdByUserId` so the client payload stays small and no geometry leaks (the "select only
required fields" rule, the `toUploadedFileView` precedent):

```ts
export interface NestingJobSummaryView {
  readonly id: string
  readonly status: NestingJobStatus // MVP: DONE | FAILED
  readonly utilization: number | null // 0–1
  readonly wastePercent: number | null
  readonly sheetsRequired: number | null
  readonly estimatedWeight: number | null // kg
  readonly estimatedCost: number | null // null → "not computed"
  readonly error: string | null // a NestingError code token (FAILED only)
  readonly createdAt: Date
}
export const toJobSummary = (job: NestingJobView): NestingJobSummaryView => ({ …drops snapshot… })
```

**`canNest(status)` (`src/modules/nesting/domain/nesting-status.ts`).** A pure gate — nesting is allowed
once the project has confirmed parts, i.e. status is at or past `PARTS_READY` (so a **re-nest** on
`NESTED`/`REPORT_READY` is allowed — immutable history, the parent's no-dedup rule). `DRAFT`/
`FILES_UPLOADED` → disabled.

```ts
const NESTABLE: readonly ProjectStatus[] = ["PARTS_READY", "NESTED", "REPORT_READY"]
export const canNest = (status: ProjectStatus): boolean => NESTABLE.includes(status)
```

**`NestControl` (`components/nest-control.tsx`, client).** The button + pending + inline error:

```ts
"use client"
export type NestRunResult = { readonly ok: true } | { readonly ok: false; readonly error: string }

export function NestControl({
  projectId,
  action, // (input: { projectId }) => Promise<NestRunResult> — runNestingAction conforms structurally
  disabled, // the page computes the gate (canNest && project active)
}: {
  projectId: string
  action: (input: { projectId: string }) => Promise<NestRunResult>
  disabled: boolean
}) { … }
```

- `useTransition` for the run-pending state: the button shows a `Loader2` spinner + `aria-busy` and is
  disabled while pending.
- On click, inside the transition: `const res = await action({ projectId })`; store `res.error` (a
  `nesting` i18n key) in `useState` on `!ok`, clear it on a new attempt; then **`router.refresh()`** so
  the summary always reflects the newest committed job — including a freshly-persisted `FAILED` job on
  `PART_TOO_LARGE` (the action only `revalidatePath`s on success, so the client refresh covers the
  error-with-persisted-job case without coupling R4's action to the error semantics).
- When `disabled`, render a muted hint (`run.disabledHint`) instead of an error — "confirm at least one
  part first".

**`NestingJobSummary` (`components/nesting-job-summary.tsx`, client).** Display-only, takes
`job: NestingJobSummaryView | null`:

- `null` → the **empty state** (`run.empty` — "not nested yet").
- `DONE` → a metrics grid (the `<dl>` shape the page already uses): sheets, utilization (percent), waste
  (percent), weight (kg), cost (formatted number, or `run.summary.costNotComputed` when null), created.
  `useFormatter()` for numbers/percent/date (the page's `getFormatter` client twin).
- `FAILED` → the status + a localized **reason** (`job.error` → `nestingErrorPresentation[code].key`,
  fallback `errors.generic`); no metrics.
- A small status label (`run.status.done`/`run.status.failed`) — a plain badge, not the project
  `ProjectStatusBadge` (a nesting-job status is a different enum).

_(Both islands are unit-tested with RTL + `NextIntlClientProvider`, the `nesting-parameters-form.test.tsx`
precedent.)_

### C1 — i18n (`nesting` namespace, `en` + `fr`)

Extend the existing `nesting` namespace (which already has `validation`/`errors`/`form`):

- **`errors`** — add the R3/R4 codes the transports emit: `notReady`, `partTooLarge`, `tooComplex`
  (`notFound` + `generic` already exist). These back both the control's inline error and the `FAILED`
  reason.
- **`run`** — the new UI strings: `title`, `description`, `button`, `running`, `disabledHint`, `empty`;
  `summary.{title,sheets,utilization,waste,weight,cost,created,costNotComputed}`;
  `status.{done,failed}`; `failed.reasonLabel`; `units.kg`.

Every user-facing string is a key (the i18n rule); `en` + `fr` both land in C1 so nothing ships
half-translated.

### C2 — wire into the project detail page

`app/(dashboard)/dashboard/projects/[projectId]/page.tsx` — add a **Nesting run** section after the
parameters form (a Server Component addition, mirroring the uploads + parameters sections):

1. **Read the latest job** server-side: `nestingService.listJobs(user.id, project.id)` → newest-first;
   `latest = result.value[0] ?? null` → `toJobSummary(latest)`. A `listJobs` fault renders an inline
   section error (`nestingErrorPresentation[code].key`), never a page 404 — the parts/params precedent.
2. **Compute the gate** in the page: `disabled = !canNest(project.status) || !isActive(project)` (an
   archived project can't run a new job).
3. **Render** `<NestControl projectId action={runNestingAction} disabled />` + `<NestingJobSummary
job={summary} />` under an `h2` + description, styled like the sibling sections.
4. Import `runNestingAction` from `./nesting-actions` (R4).

> **Latest-job read — MVP note.** `listJobs` loads every job row (incl. its `snapshot`) to take `[0]`.
> For the small job counts of the MVP this is fine; if re-nesting history grows, a `findLatestByProject`
> repo method (or a `select` that omits `snapshot`) is the additive optimization. Recorded so the
> full-row read is a known, bounded choice — not an oversight.

### Module layout (after R5)

```text
src/modules/nesting/nesting-job-summary.ts               # C1 — NestingJobSummaryView + toJobSummary
src/modules/nesting/domain/nesting-status.ts             # C1 — canNest
src/modules/nesting/components/nest-control.tsx          # C1 — NestControl (+ .test.tsx)
src/modules/nesting/components/nesting-job-summary.tsx   # C1 — NestingJobSummary (+ .test.tsx)
messages/en.json, messages/fr.json                       # C1 — nesting.errors.* additions + nesting.run.*
src/app/(dashboard)/dashboard/projects/[projectId]/page.tsx   # C2 — the Nesting run section (+ page.test.tsx)
```

No change to `modules/nesting` services/repos/validators — R5 is UI + i18n only.

---

## Commit 1 — the control + summary components + i18n

**Time:** 1 day · **Complexity:** 3/5

**Steps**

1. `nesting-job-summary.ts` — `NestingJobSummaryView` + `toJobSummary` (drop `snapshot`/`createdByUserId`).
2. `domain/nesting-status.ts` — `canNest` (pure; unit-tested for each status).
3. `components/nest-control.tsx` — `NestControl` (own `NestRunResult` type; `useTransition`; inline error;
   `router.refresh()`; disabled hint).
4. `components/nesting-job-summary.tsx` — `NestingJobSummary` (empty / `DONE` grid / `FAILED` reason;
   `useFormatter`).
5. Barrel (`index.ts`) — export `canNest`, `NestingJobSummaryView`, `toJobSummary` (the components are
   imported by path, the `nesting-parameters-form` precedent).
6. `messages/en.json` + `messages/fr.json` — `nesting.errors.{notReady,partTooLarge,tooComplex}` +
   `nesting.run.*`.

**Verify** (unit — RTL + `NextIntlClientProvider`, the `nesting-parameters-form.test.tsx` precedent)

- `canNest`: `true` for `PARTS_READY`/`NESTED`/`REPORT_READY`; `false` for `DRAFT`/`FILES_UPLOADED`.
- `toJobSummary`: maps the metrics fields; **omits `snapshot`** (assert the key is absent).
- `NestControl`: disabled → the hint, the action is not called; enabled → click calls
  `action({ projectId })`, shows the spinner (`aria-busy`) while pending; `!ok` renders the localized
  error; `router.refresh()` is called after the attempt.
- `NestingJobSummary`: `null` → empty state; `DONE` → sheets/utilization/waste/weight + cost (and
  `costNotComputed` when `estimatedCost` null); `FAILED` → the localized reason, no metrics.
- i18n: `en` + `fr` both resolve every new key (a missing-key check if the suite has one).

**Commit** `feat(nesting): add Nest trigger control + job-summary UI + i18n`

---

## Commit 2 — wire the run section into the project detail

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `page.tsx` — after the parameters section, add the **Nesting run** section: read
   `nestingService.listJobs`, `toJobSummary(latest)`, compute `disabled` (`canNest && isActive`), render
   `NestControl` + `NestingJobSummary` (or an inline error on a `listJobs` fault). Import
   `runNestingAction`.

**Verify** (page — `page.test.tsx` additions)

- A `PARTS_READY` project renders the section with the control **enabled** and the empty summary (no jobs
  yet).
- A `FILES_UPLOADED` project renders the control **disabled** with the hint.
- A project with a latest `DONE` job renders its metrics; a latest `FAILED` job renders its reason.
- A `listJobs` `INTERNAL` renders the inline section error (not a page 404).
- `pnpm typecheck`, `lint`, `format:check`, `test`, `build` pass; dark mode + responsive verified
  (Tailwind classes mirror the sibling sections — no hardcoded colors).

**Commit** `feat(nesting): wire nesting run + latest-job summary into project detail`

---

## Edge Cases

- **Not nesting-ready** (`DRAFT`/`FILES_UPLOADED`) → control disabled + hint; no summary (empty state).
- **Archived project** → control disabled (`!isActive`) even at `PARTS_READY` — a nesting run is a
  mutation; the lifecycle guard applies.
- **Never nested** → empty summary (`run.empty`), control enabled if ready.
- **`PART_TOO_LARGE`** → the action returns the error → inline control error **and** `router.refresh()`
  surfaces the newly-persisted `FAILED` job in the summary (reason shown).
- **`NOT_READY`/`TOO_COMPLEX`** → inline error only (no job written; the refresh is a cheap no-op
  re-render).
- **Cost unset** (`pricePerSheet` null) → `run.summary.costNotComputed`; weight still shown.
- **`listJobs` fault** → inline section error, never a page 404 (the project already resolved).
- **Re-nest** → a new run creates a new job; the summary refreshes to the newest — the old job stays in
  history (not shown in the MVP; FT-070/history views later).
- **Concurrent clicks** → `useTransition` disables the button while pending; a fast double-click can't
  fire two overlapping runs from the same control.

---

## Test Requirements

### Unit

- `domain/nesting-status` (`canNest` per status); `nesting-job-summary` (`toJobSummary` maps + drops
  `snapshot`). **(C1)**
- `components/nest-control` (disabled hint / enabled click / pending / inline error / `router.refresh`);
  `components/nesting-job-summary` (empty / `DONE` / `FAILED` / cost-not-computed). **(C1)**

### Integration

- _None._ The islands take the action + data as props; the page composes already-tested services.

### E2E

- _Deferred to R6_ — the FT-060 e2e (`nesting-auth.spec.ts`) covers the API auth boundary; a UI-flow
  e2e is out of scope for the MVP (the parts/uploads precedent — component + page tests carry the UI).

---

## Definition of Done for R5

- [x] `NestingJobSummaryView` + `toJobSummary` (drops `snapshot` — no geometry to the client); `canNest`
      gate. _(C1)_
- [x] `NestControl` (actions-as-props, `useTransition` pending, inline error, `router.refresh`, disabled
      hint) + `NestingJobSummary` (empty / `DONE` metrics / `FAILED` reason / cost-not-computed). _(C1)_
- [x] i18n `nesting.errors.{notReady,partTooLarge,tooComplex}` + `nesting.run.*` in **`en` + `fr`**; no
      hardcoded strings. _(C1)_
- [x] Project-detail **Nesting run** section: latest-job read + gate + control + summary + inline-error
      fallback. _(C2)_
- [x] Dark mode + responsive (Tailwind, no hardcoded colors); loading (pending) / empty (never nested) /
      error (`FAILED` reason + inline) states. _(C1/C2)_
- [x] No app-layer / `@/server/di` import inside `modules/nesting` components (actions-as-props); SVG
      layout viz **not** here (FT-070). _(architecture gates)_
- [x] `pnpm typecheck`, `lint`, `format:check`, `test`, `build` pass.

**Status: R5 COMPLETE (2026-07-12).** C1: `toJobSummary`/`NestingJobSummaryView` (drops `snapshot`),
`canNest`, `NestControl` (`useTransition` + `router.refresh` on every attempt + inline error + disabled
hint), `NestingJobSummary` (empty / `DONE` metrics grid / `FAILED` reason), i18n `en`+`fr`
(`nesting.errors.{notReady,partTooLarge,tooComplex}` + `nesting.run.*`). C2: project-detail **Nesting
run** section — `nestingService.listJobs` head → `toJobSummary`, `disabled = !canNest(status) ||
!isActive(project)`, `NestControl` + `NestingJobSummary`, inline-error fallback on a `listJobs` fault.
Full gate green: typecheck / lint / format:check / test (**683**, +19) / build. Commit msgs: C1
`feat(nesting): add Nest trigger control + job-summary UI + i18n` · C2 `feat(nesting): wire nesting run +
latest-job summary into project detail`.

> **Implementation notes:** (1) `router.refresh()` fires on **every** run attempt (ok & !ok) so a
> `PART_TOO_LARGE` FAILED job surfaces in the summary without touching R4's success-only `revalidatePath`.
> (2) the summary island gets the **lean projection** — no `snapshot`/geometry crosses to the client.
> (3) the gate combines `canNest` with `isActive` (an archived project can't run). (4) latest job via
> `listJobs[0]` — the full-row read is the recorded, bounded MVP choice (`findLatestByProject` deferred).

> **Next:** R6 — tests + wrap-up: unit (strategy/metrics/service already shipped per-round — fill any
> gaps), handler matrices (shipped in R4), **`nesting-auth.spec.ts`** (unauth `POST`/`GET` → JSON 401),
> and the acceptance-criteria / Definition-of-Done sweep for FT-060.
