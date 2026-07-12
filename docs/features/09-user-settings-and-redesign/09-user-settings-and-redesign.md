# FT-090 — User Settings + Dashboard/Project Redesign

Status: 🎉 **COMPLETE 2026-07-12** — all 8 chunks on `feat/ft-090-prefs-and-redesign` (off `develop`),
NOT pushed. Full gate green: typecheck / lint / format / test **808** / build / e2e **18**.

**Scope decisions that landed as-built (differ from / refine the target design):**

- **Parameters "3 cards"** → 3 grouped `<fieldset>`s (Sheet / Material / Cutting) _inside the one
  validated client form_, not 3 separate cards — re-architecting the tested form into 3 cards was
  out of proportion to the MVP value.
- **MetricCards** → the existing `NestingJobSummary` metrics grid (kept; page tests pin it) plus a
  quick-metrics strip in the hero. No duplicate metric component.
- **Report download** = the hero's single primary action (exactly one `download` link on the page).
- **Reports nav item** shown disabled ("soon") — reports are per-project, no index route (no routing
  invented).
- **Viewer** kept as-is (its own controls); surrounded by a Results `SectionCard` rather than a new
  toolbar intercepting the client viewer.
- Shell lives in **`src/app/(dashboard)/_shell/`** (app layer), not `shared` — it imports module route
  constants + is a client tree, which `shared` (a leaf) may not do (ADR-012 boundaries). Generic
  presentational pieces (`SectionCard`, `EmptyState`) DO live in `shared`.
- Collapsibles use native `<details>`/`<summary>` (Server-Component, zero client JS) — inputs collapse
  once the project has a DONE job; Results stays open.

Original plan (below) preserved for reference.

---

Three bundled deliverables, one branch, committed per logical chunk (no push — user reviews then
pushes/PRs). This doc is the source of truth for scope + locked decisions; mirrors the R-split style of
[FT-070] / [FT-080] but collapses to one branch per the user's "all in one branch" instruction.

---

## Part A — Report opens in a new tab

The PDF report currently downloads as an attachment. Change `GET /api/reports/[jobId]` to
`Content-Disposition: inline` (filename retained) and the project-detail link to `target="_blank"
rel="noopener noreferrer"`, so the browser opens the report in a new tab.

## Part B — FT-090 User Settings (preferences)

As a user, I want my preferences remembered across sessions.

**Locked decisions (AskUserQuestion, 2026-07-12):**

1. **Persistence model — DB only for the new stuff.** Theme + Language already persist per-browser today
   (theme = `next-themes` localStorage; language = `LOCALE` cookie) and keep those mechanisms. The Settings
   page simply surfaces the existing `ThemeToggle` + `LocaleSwitcher`. The **new** `UserPreferences` table
   stores only what has no home today: `defaultKerf`, `defaultMinSpacing`, `defaultEdgeMargin`, `units`.
2. **Preferred units = stored preference only.** `MM | IN` is saved and displayed in Settings; millimeters
   remain the canonical internal unit everywhere. No conversion layer yet (honest MVP — the field exists
   for future work and does not silently reinterpret existing projects).
3. **Defaults prefill new/unsaved projects only.** `NestingParametersForm` seeds kerf/spacing/margin from
   the user's saved defaults (falling back to `DEFAULT_NESTING_PARAMETERS`) when a project has no saved
   params. Projects with saved params are untouched.

**Model** (`prisma/schema/auth.prisma`, new `UserPreferences`, 1-1 with `User`, no DB `@default`s — mirrors
`NestingParameters`; app-layer defaults own the values):

```
model UserPreferences {
  id             String @id @default(cuid())
  userId         String @unique
  user           User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  defaultKerf        Float
  defaultMinSpacing  Float
  defaultEdgeMargin  Float
  units          PreferredUnits
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt
}
enum PreferredUnits { MM IN }
```

**Module** `src/modules/preferences/`: repository (upsert/get), `PreferencesService`
(`get(userId)` → `Result`, `update(userId, input)` → `Result`), Zod validators (positive finite kerf/
spacing/margin, `units` enum), barrel, DI wiring. Server action from the Settings page.

## Part C — Dashboard + Project-detail redesign (UX/UI only)

No business-logic / API / data-model / routing / server-component / workflow changes. Introduce an app
shell and rebuild the project-detail hierarchy into cards. Deliverables (reusable):
`DashboardLayout`, `Sidebar`, `Header`, `Breadcrumb`, `ProjectHero`, `ProgressStepper` (restyle existing
`StatusStepper`), `MetricCards`, `ParameterCards` (3: Sheet / Material / Cutting), `ResultsSection`,
`ViewerToolbar` (surround existing viewer — viewer impl unchanged), `EmptyState`, `SectionCard`,
collapsible sections (Files/Parameters/Parts collapsed once nested; Results stays open). Mount the built-
but-unmounted `ThemeToggle` + `LocaleSwitcher` in the header. Dark-mode-first, semantic colors, keyboard

- ARIA. New shadcn primitives as needed (Tabs, Collapsible, Separator, Avatar). Server Components by
  default; hydrate only interactive leaves.

---

## Chunks (commit per chunk)

1. docs + branch.
2. Part A — report opens in new tab (+ tests).
3. Part B backend — schema + migration + repository + service + validators + DI.
4. Part B wiring — prefill `NestingParametersForm` from user defaults (new/unsaved only).
5. Part B UI — Settings page appearance + language + nesting-defaults sections + `settings` i18n.
6. Part C — app shell (layout / sidebar / header / breadcrumb / user menu / mount switchers + primitives).
7. Part C — project-detail redesign (hero / stepper / metric cards / param cards / results / toolbar /
   empty states / collapsible section cards).
8. Tests + full gate (typecheck / lint / format / test / build / e2e) + memory.

## Test Requirements

- **Unit:** preferences validators (reject non-positive / non-finite / bad units); `PreferencesService`
  get/update `Result` shapes; the defaults-prefill selection (saved params win over user defaults win over
  `DEFAULT_NESTING_PARAMETERS`); `toReportModel`/route unaffected (existing suites stay green).
- **Integration:** Settings save action returns validation errors on bad input and persists on valid;
  report route emits `Content-Disposition: inline`.
- **E2E:** existing `*-auth.spec.ts` guards still pass; the redesign must not break the project-detail
  render assertions (`page.test.tsx`) — updated where markup moved, never weakened.

Non-negotiables: architecture boundaries (services/repositories/components/validators/shared), strict TS
(no `any`), Zod on every external input, i18n keys for every new string, dark mode + responsive, no new
runtime dependency without justification.
