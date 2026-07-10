# FT-050 · R2 — Repository + Service + Validators + Defaults + DI

**Parent:** [05-sheet-constraints.md](05-sheet-constraints.md) → Requirement R2
**Depends on:** R1 (the `NestingParameters` table + `RotationMode` enum + `server/db` barrel types),
FT-020 · R2 (`ProjectService` as the ownership port), FT-040 · R4 (the repository/service/DI patterns
this mirrors — curried repos, factory services, local structural `ProjectAccessPort`, non-enumerating
error presentation).
**Goal:** the data-access + business layer for nesting parameters — a `NestingParametersRepository`
(`findByProject` / `upsert`), the `NestingParametersService` (`getForProject` returns
**saved-or-defaults**, `saveForProject` validates + upserts), the Zod field validators, the `DEFAULT_NESTING_PARAMETERS` constant, with `NestingParameters` as the persisted source of truth.
FT-060 snapshots the current parameters into `NestingJob.params` when a nesting job starts., and the DI wiring. No transport (R3), no UI (R4). Pure module
logic + one DI call site.

> **Branch:** `feat/ft-050-r2-repository-service-validators` — branched off the **feature branch**
> `feat/ft-050-sheet-constraints` (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged
> **locally** into the feature branch when done (no per-R PR). Each section is **one commit** —
> self-contained, leaves the repo working.
>
> **Commit messages:** C1 `feat(nesting): add nesting-parameters validators + DEFAULT_NESTING_PARAMETERS` ·
> C2 `feat(nesting): add NestingParametersRepository (findByProject, upsert)` ·
> C3 `feat(nesting): add NestingParametersService + error presentation + DI wiring`

---

## Design

### The module is deliberately thin — a config CRUD, not a workflow

Unlike FT-040's `ParseService` (a multi-step workflow: storage → parser → detection → atomic persist
→ status), FT-050 is a **two-operation config service** over a single table. So the R2 shape is much
smaller than FT-040 · R4, and it reuses the same discipline without the transaction machinery:

- **No transaction** — `upsert` is a single statement on a single row; there is no cross-table write
  to make atomic (contrast FT-040's delete+insert+status in one tx).
- **No parse lock / concurrency guard** — a config form is **last-write-wins** (no `409`,
  no `ALREADY_PARSING` analogue). Two concurrent saves simply resolve to whichever commits last;
  acceptable for user-owned config (unlike a parse, which mutates a shared detected set).
- **No status change** — saving parameters never advances `Project.status` (parent invariant), so the
  service needs only the **ownership** slice of `ProjectService`, not `advanceStatus`.
- **No `Json` re-typing** — every column is a scalar, so the repository view is a near-identity map
  (contrast the parts repos' `polygon`/`boundingBox` casts).

### Ownership is transitive through the project (the FT-040 pattern, slimmer)

`modules/nesting` imports **no other feature module** (ADR-012). It reaches `Project` only through a
**local structural `ProjectAccessPort`** — the same technique as `modules/parts`, but reduced to the
single method this feature needs:

```ts
export interface ProjectAccessPort {
  // Resolve the parent project owner-scoped. The real ProjectService.get returns
  // Result<Project, ProjectError>, which structurally satisfies this; a missing/foreign
  // project collapses to the service's own NOT_FOUND (non-enumerating).
  get(userId: string, id: string): Promise<Result<{ id: string }, { code: string }>>
}
```

Every `getForProject` / `saveForProject` resolves the project first; a foreign/missing `projectId`
becomes `NestingParamsError` `NOT_FOUND`. `NestingParameters` has **no owner column** — ownership is
never re-derived from the row; it is always resolved through the project (identical to the parts
repos being project-scoped with ownership resolved in the service).

### `getForProject` returns **values**, never a bare `NOT_FOUND` for a missing row

The service exposes the **editable field values** (the form's shape), not the DB row — the UI never
needs `id`/`createdAt`/`updatedAt`. A project with no saved row is **not an error**; it returns
`DEFAULT_NESTING_PARAMETERS` so the form is always populated. Only a **foreign/missing project** is
`NOT_FOUND`:

```ts
// The 10 editable fields — the form's shape and the service's public contract.
export interface NestingParametersValues {
  readonly sheetWidth: number
  readonly sheetHeight: number
  readonly sheetThickness: number
  readonly material: string | null // null = unspecified
  readonly pricePerSheet: number | null // null = cost not computed (FT-070)
  readonly materialDensity: number
  readonly kerf: number
  readonly minSpacing: number
  readonly edgeMargin: number
  readonly rotationMode: RotationMode
}
```

- `getForProject` → `Result<NestingParametersValues, NestingParamsError>` — the saved row's values,
  or `DEFAULT_NESTING_PARAMETERS` when none.
- `saveForProject` → `Result<NestingParametersValues, NestingParamsError>` — the upserted values
  (symmetric shape, so the transport + form re-populate identically after a save).

The repository still returns the **full** row view (`NestingParametersView`, with `id`/timestamps) —
faithful to the row, mirroring the parts repos — and the service projects it down to
`NestingParametersValues` (a small `toValues` helper; `DEFAULT_NESTING_PARAMETERS` is already in that
shape). Whether the values are saved-vs-default is not surfaced in the MVP (YAGNI — a `source` flag is
a cheap future add if the UI wants a "using defaults" hint).

### Defaults are one constant (single source of truth)

`DEFAULT_NESTING_PARAMETERS: NestingParametersValues` in `modules/nesting/constants/` — sensible
fabrication defaults, the **only** place empty-form defaults live (R1 deliberately put **no**
`@default` on the DB config columns to avoid a second source that could drift):

```ts
export const DEFAULT_NESTING_PARAMETERS: NestingParametersValues = {
  sheetWidth: 3000, // mm
  sheetHeight: 1500, // mm
  sheetThickness: 3, // mm
  material: null,
  pricePerSheet: null,
  materialDensity: 7850, // kg/m³ (steel). FT-070 converts part volume from mm³ → m³ before weight calculation.
  kerf: 0.2, // mm
  minSpacing: 5, // mm
  edgeMargin: 10, // mm
  rotationMode: "STEP_90",
}
```

### Validators — the single field-schema, reused by service + transport (R3) + form (R4)

`nestingParametersSchema` (Zod) is the one source of _are these fields well-formed?_, mirroring
FT-040's `confirmPartFieldsSchema`:

- `sheetWidth` / `sheetHeight` / `sheetThickness` — `z.coerce.number().gt(0)` + finite guard
  (`.gt(0)` alone admits `Infinity`, per the FT-040 gotcha).
- `kerf` / `minSpacing` / `edgeMargin` — `z.coerce.number().min(0)` + finite guard.
- `pricePerSheet` — optional; `z.coerce.number().min(0)` + finite; absent/empty → `null`.
- `materialDensity` — `z.coerce.number().gt(0)` + finite (kg/m³, weight is always computable).
- `material` — optional; `z.string().trim().min(1).max(64)`; absent/empty → `null` (length rule
  reuses `MAX_MATERIAL_LENGTH` semantics; no allowlist — no catalog until FT-080).
- `rotationMode` — `z.enum(["NONE", "STEP_90", "FREE"])`.
- Messages are i18n **keys** under the `nesting` namespace (`validation.*`), resolved by the form
  (R4). `.strip()` drops any extra client field (a `userId`, a `projectId`, an `id`) so it is never
  forwarded. **`z.coerce`** so the R4 form's string inputs parse to numbers (FT-040 R6 precedent).

```ts
export const validateNestingParameters = (
  input: unknown,
): Result<NestingParametersValues, "INVALID_FIELDS"> => {
  const parsed = nestingParametersSchema.safeParse(input)
  return parsed.success ? ok(parsed.data) : err("INVALID_FIELDS")
}
```

> **`projectId` validation (cuid) is R3's concern**, not R2 — the transport schemas (GET query / PUT
> body ids) live with the route/action, exactly as FT-040 put `parseRequestSchema` in R5, not R4.
> Note: FT-050 ids are only ever `projectId` (Prisma `@default(cuid())` = cuid v1), so `z.cuid()`
> validates them correctly — there is **no** cuid2 file-id in this feature (that FT-040 gotcha does
> not apply here).

### `NestingParamsError` — three codes, one non-enumerating presentation map

```ts
export type NestingParamsErrorCode = "NOT_FOUND" | "INVALID_FIELDS" | "INTERNAL"
```

- `NOT_FOUND` → `404` (foreign/missing project; non-enumerating).
- `INVALID_FIELDS` → `400` (Zod range failure).
- `INTERNAL` → `500` (unexpected `DbError`).

No `409` (last-write-wins upsert), no parse-family codes. `nestingParamsErrorPresentation`
`satisfies Record<NestingParamsErrorCode, { status: number; key: string }>` (keys under the `nesting`
namespace), in `modules/nesting/map-nesting-params-error.ts` — the single source both transports read
in R3, exactly like `partErrorPresentation`.

### Module layout (`src/modules/nesting/`)

```text
constants/default-nesting-parameters.ts   DEFAULT_NESTING_PARAMETERS (+ NestingParametersValues type)
validators/nesting-parameters-validators.ts   nestingParametersSchema + validateNestingParameters
validators/index.ts                        re-exports
repositories/nesting-parameters.repository.ts  findByProject / upsert + NestingParametersView
services/nesting-parameters.service.ts     createNestingParametersService + NestingParamsError + ports
map-nesting-params-error.ts                nestingParamsErrorPresentation
index.ts                                   barrel (service factory + types + DEFAULT + validators + presentation)
```

---

## Commit 1 — validators + `DEFAULT_NESTING_PARAMETERS`

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/modules/nesting/constants/default-nesting-parameters.ts` — the `NestingParametersValues`
   interface + `DEFAULT_NESTING_PARAMETERS` constant (values above). `RotationMode` type imported
   from `@/server/db` (the barrel seam, ADR-012).
2. `src/modules/nesting/validators/nesting-parameters-validators.ts` — `nestingParametersSchema`
   (per Design; `z.coerce` + finite guards + i18n keys) + `validateNestingParameters` (`Result<…,
"INVALID_FIELDS">`). Export `NestingParametersFields = z.infer<…>` (structurally = the non-null
   parse of `NestingParametersValues`).
3. `src/modules/nesting/validators/index.ts` — re-exports.

**Verify**

- `pnpm typecheck`, `pnpm lint` pass; unit tests for the schema (each boundary: zero/negative
  dimension → fail; `Infinity` → fail; missing `material`/`pricePerSheet` → `null`; bad
  `rotationMode` → fail; a full valid payload → the coerced values). `DEFAULT_NESTING_PARAMETERS`
  type-checks as `NestingParametersValues`.

**Commit**

```
feat(nesting): add nesting-parameters validators + DEFAULT_NESTING_PARAMETERS
```

---

## Commit 2 — `NestingParametersRepository`

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/modules/nesting/repositories/nesting-parameters.repository.ts` — curried on `Db`, `Result`,
   never throws, **never starts its own transaction** (standing invariant); `fromPrismaError`
   mapping. Mirrors `confirmed-part.repository.ts`:
   - `NestingParametersView` (full row: `id`, `projectId`, the 10 fields, `createdAt`, `updatedAt`;
     `material: string | null`, `pricePerSheet: number | null`). `toView` is a near-identity map (no
     `Json` cast).
   - `findByProject({ projectId }) → Result<NestingParametersView | null, DbError>` —
     `db.nestingParameters.findUnique({ where: { projectId } })` (the `@@unique(projectId)` from R1).
   - `upsert({ projectId, data }) → Result<NestingParametersView, DbError>` —
     `db.nestingParameters.upsert({ where: { projectId }, create: { projectId, ...data }, update: data })`,
     where `data` is `NestingParametersValues`. One statement; atomic by definition.
   - `NestingParametersRepository` port + `bindNestingParametersRepository(db)`.

**Verify**

- `pnpm typecheck`, `pnpm lint` pass; **mock-`Db` unit tests** (matching the FT-040 R4 precedent — no
  real-PG harness): `findByProject` returns `null` when absent / the view when present; `upsert`
  passes `create` vs `update` payloads correctly and returns the view; `DbError` propagates. (Real-PG
  integration — unique-constraint upsert, cascade — is deferred to R5, consistent with FT-040 R7.)

**Commit**

```
feat(nesting): add NestingParametersRepository (findByProject, upsert)
```

---

## Commit 3 — `NestingParametersService` + error presentation + DI

**Time:** half-day · **Complexity:** 3/5

**Steps**

1. `src/modules/nesting/services/nesting-parameters.service.ts` — `createNestingParametersService`
   factory (injects `repo` + `projects: ProjectAccessPort`), `NestingParamsError` (`code` + optional
   `cause` for server-side logging only), the local `ProjectAccessPort`, and:
   - `getForProject(userId, projectId)`: `projects.get` → `err → NOT_FOUND`; `repo.findByProject` →
     `DbError → INTERNAL`; `null → ok(DEFAULT_NESTING_PARAMETERS)`, else `ok(toValues(view))`.
   - `saveForProject(userId, projectId, fields)`: `projects.get` → `NOT_FOUND`;
     `validateNestingParameters(fields)` → `INVALID_FIELDS`; `repo.upsert({ projectId, data })` →
     `DbError → INTERNAL`; `ok(toValues(view))`. **No tx, no status change.**
   - `toValues(view) → NestingParametersValues` (drop `id`/`projectId`/timestamps).
   - Re-export `NestingParametersValues` through the service (the sanctioned transport import,
     ADR-012 — routes/actions never import the repo/constants directly for the type).
2. `src/modules/nesting/map-nesting-params-error.ts` — `nestingParamsErrorPresentation`
   (`satisfies Record<NestingParamsErrorCode, …>`; `nesting`-namespace keys).
3. `src/modules/nesting/index.ts` — barrel: `createNestingParametersService`, `NestingParametersService`
   - `NestingParamsError(Code)` + `NestingParametersValues` types, `DEFAULT_NESTING_PARAMETERS`,
     `nestingParametersSchema` + `validateNestingParameters`, `nestingParamsErrorPresentation`.
4. `src/server/di.ts` — wire `nestingParametersService = createNestingParametersService({ repo:
bindNestingParametersRepository(prisma), projects: projectService })` (reuse the existing
   `projectService` singleton — it structurally satisfies `ProjectAccessPort`).

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` pass; service unit tests (mock `repo` +
  `projects`): foreign project → `NOT_FOUND` (both ops); missing row → `getForProject` returns
  `DEFAULT_NESTING_PARAMETERS` (not `NOT_FOUND`); `saveForProject` invalid fields → `INVALID_FIELDS`
  (no upsert call); valid save → `upsert` called with coerced values, returns values; `DbError` →
  `INTERNAL`; **no status write** (assert `projects.advanceStatus` is never referenced — the port
  doesn't even expose it). `nestingParamsErrorPresentation` covers every code.

**Commit**

```
feat(nesting): add NestingParametersService + error presentation + DI wiring
```

---

## Edge Cases

- **No saved row** → `getForProject` returns `DEFAULT_NESTING_PARAMETERS`; the first `saveForProject`
  creates the row (upsert `create` branch).
- **Foreign / missing project** → `NOT_FOUND` (both ops); no distinction (non-enumerating).
- **Invalid fields** (zero/negative dimension, negative kerf, `Infinity`, density ≤ 0, bad
  `rotationMode`, over-long material) → `INVALID_FIELDS`; no upsert.
- **Optional fields omitted** (`material`, `pricePerSheet`) → stored `null`; round-trip as `null`.
- **Weight calculation** is out of scope for FT-050. `materialDensity` is only persisted here; FT-070 converts mm³ → m³ and computes weight.- **Concurrent saves** → last-write-wins (single-row upsert; no lock).
- **`DbError` on read/write** → `INTERNAL` (cause logged, never returned).
- **Extra client fields** → `.strip()`ped by the schema before the service sees them.

---

## Test Requirements

Per the R-doc convention (Unit/Integration/E2E; heavy suites finalize in R5).

### Unit

- **Validators (C1):** every field boundary (see C1 Verify); `DEFAULT_NESTING_PARAMETERS` conforms.
- **Repository (C2):** mock-`Db` — `findByProject` null-vs-view; `upsert` create/update payloads +
  view; `DbError` propagation.
- **Service (C3):** ownership → `NOT_FOUND`; missing row → defaults (not error); `INVALID_FIELDS`
  short-circuits upsert; valid save round-trips coerced values; `INTERNAL` on `DbError`; no status
  write. Presentation map exhaustive.

### Integration

- **Deferred to R5 / where a migrated DB is available** (consistent with FT-040 R7): real-PG
  `upsert` honoring `@@unique(projectId)` (second save updates, never duplicates); cascade on project
  delete. No PG harness exists yet; C2/C3 are mock-`Db` unit-proven, and the unique constraint was
  live-verified at R1 · C2.

### E2E

- _None at R2_ (no transport yet) — arrives R3 (auth) / R5.

---

## Definition of Done for R2

- [ ] `DEFAULT_NESTING_PARAMETERS` + `NestingParametersValues` (constants). _(C1)_
- [ ] `nestingParametersSchema` + `validateNestingParameters` (`z.coerce`, finite guards, i18n keys,
      `.strip()`). _(C1)_
- [ ] `NestingParametersRepository` (`findByProject` / `upsert`, `NestingParametersView`, curried,
      `Result`, no own tx). _(C2)_
- [ ] `NestingParametersService` (`getForProject` saved-or-defaults, `saveForProject` validate+upsert,
      local `ProjectAccessPort`, no tx, no status change, `NestingParametersValues` re-exported). _(C3)_
- [ ] `nestingParamsErrorPresentation` (non-enumerating, `satisfies`). _(C3)_
- [ ] `nestingParametersService` wired in `server/di.ts` (reuses `projectService`). _(C3)_
- [ ] `modules/nesting/index.ts` barrel exposes the service + types + defaults + validators +
      presentation. _(C3)_
- [ ] Unit tests per `Test Requirements`; `modules/nesting` imports no other feature module
      (ADR-012 boundaries lint clean). _(all)_
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass.

**Status: R2 COMPLETE (2026-07-10).** C1 validators + `DEFAULT_NESTING_PARAMETERS` (26 tests) · C2
`NestingParametersRepository` (findByProject/upsert, 5 tests) · C3 `NestingParametersService`
(getForProject saved-or-defaults, saveForProject validate+upsert, local `ProjectAccessPort`, no tx /
no status) + `nestingParamsErrorPresentation` + barrel + DI (reuses `projectService`, 6 tests). Full
suite 551 tests green; typecheck / lint / build / format pass. User owns git (each commit per the
messages above; branch `feat/ft-050-r2-repository-service-validators` merges locally into
`feat/ft-050-sheet-constraints`).

> **Next:** R3 — `GET`/`PUT /api/nesting-parameters` + `saveNestingParametersAction` (thin adapters over the service). Parameters persist in `NestingParameters`; FT-060 snapshots them into `NestingJob.params` at nest time.
