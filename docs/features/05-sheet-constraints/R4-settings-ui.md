# FT-050 · R4 — Sheet & Constraints Settings UI

**Parent:** [05-sheet-constraints.md](05-sheet-constraints.md) → Requirement R4
**Depends on:** R2 (`nestingParametersSchema`, `NestingParametersValues`, `DEFAULT_NESTING_PARAMETERS`,
`nestingParametersService.getForProject`), R3 (`saveNestingParametersAction`,
`nestingParamsErrorPresentation` keys), FT-020 · R6 (the `[projectId]` project page this extends),
FT-010 · R9 / FT-030 · R6 (the RHF + shadcn `Form` + action-as-prop client-island pattern this
mirrors).
**Goal:** the user-facing **Sheet & Cutting constraints** form on the project detail page — a client
island (RHF + `zodResolver(nestingParametersSchema)`), pre-filled from the RSC's `getForProject`
(defaults when unsaved), grouped into **Sheet** and **Cutting constraints**, saving through
`saveNestingParametersAction`; plus the `nesting` i18n namespace (`en`/`fr`). No new service/route
logic (R2/R3 own it).

> **Branch:** `feat/ft-050-r4-settings-ui` — branched off the **feature branch**
> `feat/ft-050-sheet-constraints` (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged
> **locally** into the feature branch when done (no per-R PR). Each section is **one commit** —
> self-contained, leaves the repo working.
>
> **Commit messages:** C1 `feat(nesting): add nesting i18n namespace (en/fr)` ·
> C2 `feat(nesting): add NestingParametersForm (sheet + cutting constraints)` ·
> C3 `feat(nesting): wire the sheet & constraints form into project detail`

---

## Design

### One client island, server-fed, action-driven (the FT-030 · R6 pattern)

`NestingParametersForm` is a `"use client"` component in `modules/nesting/components/`, mirroring the
upload/auth forms:

- **Server-fed defaults.** The `[projectId]` **Server Component** calls
  `nestingParametersService.getForProject(user.id, project.id)` and passes the resulting
  `NestingParametersValues` as the form's `defaultValues` (through `toFormValues`, see below). A
  never-saved project simply gets `DEFAULT_NESTING_PARAMETERS` — the form is always populated, never
  empty.
- **`NestingParametersValues` → form shape (`toFormValues`).** The service's
  `NestingParametersValues` uses `null` for the optional `material`/`pricePerSheet`, but a controlled
  `<input>` wants `""`. A small local `toFormValues(values)` helper maps `null → ""` for those two
  fields so `defaultValues` (and `form.reset`) match the RHF `NestingParametersFields` type. The R2
  `emptyToNull` preprocess maps them back to `null` on submit — the round-trip is closed.
- **Action-as-prop (ADR-012).** `saveNestingParametersAction` is passed **in as a prop**, so
  `modules/nesting/components` never imports `@/server/di` or the app layer (the same rule as
  `FileUpload`/`UpdateNameForm`). The page is the composition root.
- **RHF + `zodResolver(nestingParametersSchema)`** — the **same** R2 schema the service validates
  with, so client-side messages and server-side rules can never diverge. `handleSubmit` delivers the
  coerced `NestingParametersValues`; the action re-validates server-side (defense in depth).

### Form layout — two fieldsets, one submit

```text
┌ Sheet & cutting constraints ─────────────────────────────┐
│ [Sheet]                                                   │
│   Width (mm)   Height (mm)   Thickness (mm)               │
│   Material (optional)   Price per sheet (optional)        │
│   Density (kg/m³)                                         │
│ [Cutting constraints]                                     │
│   Kerf (mm)   Min spacing (mm)   Edge margin (mm)         │
│   Rotation policy  ▸ None | 90° steps | Free              │
│                                              [ Save ]     │
└───────────────────────────────────────────────────────────┘
```

- Built from the shared shadcn `Form` primitives (`@/components/ui/form`) + `Input` — no new shared
  field abstraction; a small **local** `NumberField` wrapper (label + `Input type="number"` +
  translated `FormMessage`) keeps the nine numeric fields DRY. The rotation field is a **single inline
  native `<select>`** — one control does not justify a `SelectField` abstraction.
- Grouped visually via `<fieldset>` + a legend per group (**Sheet** / **Cutting constraints**),
  matching the PRD's two headings while staying **one entity, one form** (parent decision).

### Rotation control — a native styled `<select>` (recommended)

`rotationMode` is three fixed options. **Recommendation: a single inline native `<select>`** styled
with the existing input tokens — **no `SelectField` abstraction** (one control does not earn one).
Rationale: zero new shared-UI surface, native keyboard/a11y, dark-mode via the same Tailwind tokens —
proportional to a 3-option dropdown. _(Alternative: add a shadcn `Select` over the already-present
`radix-ui` dep for design-system consistency — heavier boilerplate; adopt later if other multi-option
selects appear. Flagged, not chosen, to avoid a ~150-line component for one control.)_ The three
option **labels** are i18n keys (`rotation.none` / `rotation.step90` / `rotation.free`); the stored
**values** stay `NONE`/`STEP_90`/`FREE`.

### i18n — a single `nesting` namespace, one translator

All keys the form and the action results need live under one `nesting` namespace (`en`/`fr`), so the
form uses a **single** `useTranslations("nesting")` — simpler than FT-040 R6's mixed root/relative
translators, because here **every** key (validation, errors, labels) is relative to `nesting`:

- `validation.*` — the field-error keys the R2 schema emits (`sheetWidthPositive`,
  `sheetHeightPositive`, `sheetThicknessPositive`, `densityPositive`, `kerfNonNegative`,
  `minSpacingNonNegative`, `edgeMarginNonNegative`, `pricePositive`, `materialRequired`,
  `materialMax`, `rotationModeInvalid`, `idInvalid`).
- `errors.*` — the service keys via `nestingParamsErrorPresentation` (`notFound`, `invalidFields`,
  `generic`).
- `form.*` — section title/description, group legends, the nine field labels + unit hints
  (`mm`, `kgm3`), the optional-field hint, `rotation.*` option labels, `save`, `success`.

**Field errors are i18n keys, not text** — `zodResolver` puts the R2 message key on the field error, so
each `FormMessage` renders `t(fieldState.error.message)` (the FT-040 R6 pattern). Server-returned
error keys (`result.error`) are already `nesting`-relative, so `t(result.error)` renders them directly.

### `z.coerce` value cast (the FT-040 R6 gotcha, reused)

The schema uses `z.coerce.number()`, so RHF's `field.value` is typed `unknown`. The numeric `<Input>`
binds `value={field.value as string | number}` (a localized cast, **not** `any`); `handleSubmit` still
delivers the fully coerced `NestingParametersValues`. Optional `material`/`pricePerSheet` render `""`
for `null` and are coerced back to `null` by the R2 `emptyToNull` preprocess.

### Page wiring — a new section on `[projectId]`

The Server Component adds a **Sheet & cutting constraints** section (alongside the existing Files
section): call `getForProject`; on `ok` render `<NestingParametersForm defaultValues={values}
action={saveNestingParametersAction} projectId={project.id} />`; on `!ok` (an `INTERNAL` — the project
already resolved above, so `NOT_FOUND` won't occur here) render a localized inline `role="alert"`
(never the `cause`), **not** a page 404 — exactly how the Files section handles its list fault.

> **⚠️ Integration note (flagged, not blocking):** FT-040 R6 also modifies `[projectId]/page.tsx` on
> its feature branch by adding the Parts section. FT-050 adds a separate Sheet & Cutting Constraints
> section. Because both features compose independently (their own service call + `<section>`), the
> eventual merge into `develop` should be a straightforward page-composition merge with no shared
> business logic.
>
> **Implementation note:** This plan is grounded on the current branch (`FT-040 R5`).

---

## Commit 1 — `nesting` i18n namespace (`en`/`fr`)

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. `messages/en.json` + `messages/fr.json` — add a top-level `nesting` namespace with `validation.*`,
   `errors.*`, and `form.*` (per Design; section title/description, group legends, nine labels + unit
   hints, `rotation.*` options, `save`, `success`). **Full `en`/`fr` parity** (the project invariant).
2. Keep keys **exactly** as R2/R3 emit them (`validation.sheetWidthPositive`, `errors.notFound`, …)
   so nothing needs a code change — R2/R3 fixed the keys, R4 fills the strings.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass; `en`/`fr` key sets are identical (the i18n parity
  check, if present, is green); no hardcoded user-facing string will remain in C2/C3.

**Commit**

```
feat(nesting): add nesting i18n namespace (en/fr)
```

---

## Commit 2 — `NestingParametersForm` client component

**Time:** 1 day · **Complexity:** 3/5

**Steps**

1. `src/modules/nesting/components/nesting-parameters-form.tsx` (`"use client"`):
   - Props: `{ projectId: string; defaultValues: NestingParametersValues; action:
(input: { projectId: string } & NestingParametersFields) => Promise<SaveNestingParametersResult> }`.
     `SaveNestingParametersResult` imported as a **type** from the action module (the app layer owns
     the action; the component takes it structurally — no `@/server/di`).
   - A local `toFormValues(values: NestingParametersValues)` helper mapping `null → ""` for
     `material`/`pricePerSheet` (so `defaultValues`/`reset` match the `NestingParametersFields` type).
   - `useForm<NestingParametersFields>({ resolver: zodResolver(nestingParametersSchema),
defaultValues: toFormValues(defaultValues) })`.
   - `useTranslations("nesting")`; **`serverError` local state only** — no persistent `saved` boolean
     (it would go stale on the next edit). Success is shown right after a successful save and cleared
     as soon as the form is edited again (`form.formState.isDirty`).
   - `onSubmit`: `action({ projectId, ...values })` → `!ok` → `setServerError(t(result.error))`; `ok`
     → `form.reset(toFormValues(result.parameters))` (rebase to the persisted values; clears
     `isDirty`) → show the success line.
   - Two `<fieldset>`s (Sheet / Cutting constraints): the local `NumberField` for the nine numeric
     fields + an inline native `<select>` for rotation (no `SelectField`). Each `FormMessage` renders
     `t(fieldState.error.message)`. `value={field.value as string | number}` cast on numeric inputs.
   - Submit button disabled while `form.formState.isSubmitting`; `role="alert"` error line +
     `role="status"` success line (shown when the last save succeeded and `!isDirty`).
2. `nesting-parameters-form.test.tsx` — `next-intl` mocked (`() => (k) => k`); assert: renders all
   fields pre-filled from `defaultValues`; submit calls `action` with `{ projectId, ...values }`;
   an `{ ok: false, error }` renders the (keyed) alert; success shows the status line; a client-side
   invalid value (e.g. width `0`) blocks submit (`action` not called) and shows the field message key.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm test` pass; `modules/nesting/components` imports no other
  feature module and no `@/server/di` (ADR-012 boundaries lint clean); dark mode via semantic tokens;
  no hardcoded strings.

**Commit**

```
feat(nesting): add NestingParametersForm (sheet + cutting constraints)
```

---

## Commit 3 — wire the form into the project detail page

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/app/(dashboard)/dashboard/projects/[projectId]/page.tsx` — add a **Sheet & cutting
   constraints** `<section>` (after the Files section): `const paramsResult = await
nestingParametersService.getForProject(user.id, project.id)` — **reuse the already-resolved
   `project.id`; no additional ownership lookup in the page** (ownership stays enforced inside the
   service). `ok` → `<NestingParametersForm defaultValues={paramsResult.value}
action={saveNestingParametersAction} projectId={project.id} />`; `!ok` → localized inline
   `role="alert"` via `nestingParamsErrorPresentation` (not a 404). Import the action from
   `./nesting-parameters-actions`, the service from `@/server/di`, the component from the `nesting`
   module.
2. `loading.tsx` — add a form-shaped skeleton block for the new section (match the existing skeleton
   style).
3. Keep the section **self-contained** (its own service call + `<section>`) per the integration note.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass. The page renders the
  populated form for an owned project (defaults when unsaved); an `INTERNAL` shows an inline error, not
  a 404; save round-trips (revalidate refreshes the server-rendered defaults).

**Commit**

```
feat(nesting): wire the sheet & constraints form into project detail
```

---

## Edge Cases

- **Never-saved project** → form pre-filled with `DEFAULT_NESTING_PARAMETERS`; first save creates the
  row.
- **Client-side invalid field** → `zodResolver` blocks submit; the field's `FormMessage` shows the
  translated key; the action is never called.
- **Server rejects** (`INVALID_FIELDS` defense-in-depth, or `INTERNAL`) → `serverError` alert via
  `t(result.error)`; the form keeps the user's input.
- **Successful save** → the form resets to the returned values (via `toFormValues`) so `isDirty`
  clears and the UI reflects the persisted values; the success line shows until the next edit.
- **Optional fields blank** → rendered as `""`, coerced to `null` on submit; re-loaded as `""`.
- **Unauthenticated** → the action's `requireUser` redirects to `/login` (the page's `requireUser`
  already guards the RSC).
- **`getForProject` INTERNAL on load** → inline section error, page still renders (project resolved).
- **Rotation select** → only the three enum values are selectable; no free text.

---

## Test Requirements

Per the R-doc convention (Unit/Integration/E2E; heavy suites finalize in R5).

### Unit / Component

- `nesting-parameters-form.test.tsx` — prefill, submit payload, server-error alert, success state,
  client-side validation block (see C2 Verify). `next-intl` + the action mocked.

### Integration

- Covered by R3's `route.test` / `actions.test` (the form calls the action, already tested). The page
  render is a thin composition; no separate integration test beyond the build.

### E2E

- `tests/e2e/nesting-parameters-auth.spec.ts` (R5) — the unauth API leg. The UI leg (an authed user
  edits + saves) rides the existing dashboard e2e coverage; no new UI spec unless R5 adds one.

---

## Definition of Done for R4

- [ ] `nesting` i18n namespace added to `en`/`fr` with full parity (validation / errors / form). _(C1)_
- [ ] `NestingParametersForm` — RHF + `zodResolver(nestingParametersSchema)`, server-fed defaults,
      action-as-prop, grouped fieldsets, native rotation select, translated field errors, `z.coerce`
      value cast, submit/success/error states. _(C2)_
- [ ] `nesting-parameters-form.test.tsx`. _(C2)_
- [ ] `[projectId]/page.tsx` renders the section (RSC `getForProject`; inline error, not 404) +
      `loading.tsx` skeleton. _(C3)_
- [ ] Responsive; dark mode (semantic tokens); i18n `en`/`fr`, **no hardcoded strings**; actions as
      props (no `@/server/di` in components — ADR-012); `modules/nesting/components` imports no other
      feature module. _(all)_
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass.

**Status: R4 COMPLETE (2026-07-10).** C1 `nesting` i18n namespace (en/fr, 37 keys parity) · C2
`NestingParametersForm` (RHF `useForm<z.input, unknown, NestingParametersFields>`, `toFormValues`
null→"", local `NumberField` + inline native `<select>`, `savedOnce && !isDirty` success, 4 RTL
tests) · C3 wired into `[projectId]/page.tsx` (RSC `getForProject` → form / inline INTERNAL, not 404)

- loading skeleton + page.test mock updated. Full suite 575 tests green; typecheck / lint / build /
  format pass. User owns git — commits per the messages above; branch `feat/ft-050-r4-settings-ui`
  merges locally into `feat/ft-050-sheet-constraints`.

* **Typing gotcha:** zod `z.coerce` + RHF needs the 3-generic `useForm<z.input<schema>, unknown,
NestingParametersFields>` (input/context/output) — casting `field.value` alone left a
  resolver input≠output type error.
* **Page precision:** imported `nestingParamsErrorPresentation` from `map-nesting-params-error` (not
  the `@/modules/nesting` barrel) so the RSC/jsdom test doesn't pull the `server-only` service — the
  `map-upload-error` precedent.

> **Next:** R5 — tests + wrap-up: `tests/e2e/nesting-parameters-auth.spec.ts` (unauth `GET`/`PUT` →
> JSON 401), the acceptance/DoD sweep for FT-050, and the parent-doc status flip to COMPLETE.
> (Real-Postgres integration for the upsert/cascade stays deferred — no PG harness, the FT-040 R7
> precedent.)
