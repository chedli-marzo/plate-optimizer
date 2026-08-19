# FT-050 — Sheet & Cutting Constraints

**Status:** COMPLETE — R1–R5 done (schema+migration, repo+service+validators+DI, route+action, settings
UI, tests+wrap-up). One item consciously deferred: real-Postgres integration tests for the
upsert/cascade (no PG test harness — see R5; `@@unique` live-verified at R1·C2). Uncommitted per-R until
the user commits + opens the single feature PR `feat/ft-050-sheet-constraints → develop`.
**Depends on:** FT-020 (a `Project` owns its data; `ProjectService` ownership + status machine),
FT-000 (env, DI, i18n, gates). Independent of FT-040 — parameters can be configured before parts are
confirmed; only **FT-060 nesting** requires both confirmed parts **and** saved parameters.
**Core modules:** `modules/nesting` (owns `NestingParameters`), `server/db`,
`app/(dashboard)/dashboard/projects/[projectId]`
**Feature branch:** `feat/ft-050-sheet-constraints` (off `develop`). Each requirement branches off
**this** branch (e.g. `feat/ft-050-r1-nesting-parameters-schema`) and merges back **locally** (no
per-R PR); one PR — feature → `develop` — closes the feature (two-level flow, `CONTRIBUTING.md`).
**Last Updated:** 2026-07-10

> Lets the user define **the raw sheet** (width, height, thickness, optional material + price, density)
> and the **cutting constraints** (kerf, minimum spacing, edge margin, rotation policy) for a project,
> validated on the server, and persists them as **one `NestingParameters` row per project** (upsert).
> This is the second nesting input alongside FT-040's `ConfirmedPart`s: FT-060 reads **both** —
> confirmed parts + saved parameters — and **snapshots** the parameters into the immutable
> `NestingJob` at nest time. Configuring parameters does **not** change `Project.status`; nesting does.
> See `docs/features/main.md` FT-050, `docs/PRD.md` (Sheet Definition, Cutting Constraints),
> `docs/architecture-design.md` §2 (entities) + §3 (services).

---

## Pipeline & Invariants

```text
ConfirmedPart[] ─┐
                 ├─▶ FT-060 Nesting ─▶ NestingJob (immutable snapshot of params) ─▶ Sheets
NestingParameters ┘   (reads both)
   (this feature — one per project, editable)
```

- **One `NestingParameters` per project.** A `@@unique` on `projectId`; saving is an **upsert**
  (create on first save, update thereafter). There is never more than one live parameter set — the
  form always edits the same row. (Multiple named parameter sets = a deliberate non-goal, see below.)
- **Parameters are live and editable; the nesting job is the immutable snapshot.** `NestingParameters`
  is mutable configuration a user tweaks freely. When FT-060 runs a job it **copies** the current
  parameter values into the `NestingJob` (architecture: `NestingResult` is immutable). Editing
  parameters afterward never mutates a past job — a new job re-snapshots. FT-050 owns the mutable
  config; FT-060 owns the snapshot boundary.
- **Configuring parameters does NOT advance `Project.status`.** The status machine
  (`DRAFT → FILES_UPLOADED → PARTS_READY → NESTED → REPORT_READY`, FT-020) is advanced by parts
  (`PARTS_READY`, FT-040) and by nesting (`NESTED`, FT-060). Saving a sheet/constraints config is
  orthogonal — it can happen at any status on an owned project.
- **Parameters are geometry inputs, not geometry.** Unlike FT-040 (which detects polygons),
  FT-050 stores scalar machine/material settings only. No polygon, no bounding box, no SVG.
- **Units are millimetres**, consistent with FT-040's geometry contract. Every length field
  (sheet width/height/thickness, kerf, spacing, margin) is **mm**. `materialDensity` is **kg/m³**
  (SI; FT-070 converts mm³→m³ when computing weight). `pricePerSheet` is a plain currency amount
  (no currency modelling in the MVP).
- **A missing row is not an error — it is defaults.** Reading parameters for a project that has
  never saved returns a **defaults object**, not `NOT_FOUND`, so the form is always populated. Only a
  **foreign / missing project** is `NOT_FOUND`.

---

## Security Model & Policies

Same posture as FT-020/030/040 — nothing new, applied consistently.

- **Ownership is transitive through the project.** Every read / save first resolves the parent
  project through `ProjectService` (owner-scoped → `NOT_FOUND` on foreign/missing). `NestingParameters`
  has no owner column; the repo is project-scoped.
- **Never trust client input.** `userId` from the session; `projectId` validated + ownership-checked;
  every numeric field validated server-side against its range (Zod, in the service — R2). The client
  cannot bypass validation via the REST route or the Server Action; both call the same service.
- **No internal detail leaks.** `NestingParamsError` maps to a status + i18n key via a single
  non-enumerating presentation map (the FT-020/030/040 pattern); `cause` is logged, never returned.
- **Rate limiting deferred but flagged** — a cheap CRUD endpoint; folds into the shared limiter when
  one lands (alongside `/api/uploads`, `/api/parts`).

---

## Domain Model

### `NestingParameters` — one flat, mutable row per project

`modules/nesting`, own schema file. Single flat entity (sheet definition **and** cutting constraints
together — one table, one form; splitting them buys nothing in the MVP).

| field             | type (Prisma)                                               | notes                                                          |
| ----------------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| `id`              | `String` `@default(cuid())`                                 |                                                                |
| `projectId`       | `String` FK → `Project`, `onDelete: Cascade`, **`@unique`** | one per project                                                |
| `sheetWidth`      | `Float`                                                     | mm, `> 0`                                                      |
| `sheetHeight`     | `Float`                                                     | mm, `> 0`                                                      |
| `sheetThickness`  | `Float`                                                     | mm, `> 0`                                                      |
| `material`        | `String?`                                                   | `TEXT`, optional, length `1..64` when present (FT-040 rule)    |
| `pricePerSheet`   | `Float?`                                                    | optional, `≥ 0` (P3: cost = sheets × pricePerSheet, FT-070)    |
| `materialDensity` | `Float`                                                     | kg/m³, `> 0`, **default `7850`** (steel) (P3b: weight, FT-070) |
| `kerf`            | `Float`                                                     | mm, `≥ 0`                                                      |
| `minSpacing`      | `Float`                                                     | mm, `≥ 0`                                                      |
| `edgeMargin`      | `Float`                                                     | mm, `≥ 0`                                                      |
| `rotationMode`    | enum `RotationMode`                                         | `NONE \| STEP_90 \| FREE` — default `STEP_90`                  |
| `createdAt`       | `DateTime` `@default(now())`                                |                                                                |
| `updatedAt`       | `DateTime` `@updatedAt`                                     |                                                                |

- **`RotationMode` enum** — `NONE` (part keeps its imported orientation), `STEP_90` (0/90/180/270
  allowed), `FREE` (nester may rotate to any angle). Consumed by FT-060; FT-050 only stores it.
  Chosen over a boolean (loses the common 90°-only case) or a free-form angle list (overkill for MVP,
  hard to validate + nest against).
- **Numeric types single-typed end-to-end** — Prisma `Int`/`Float` → JS `number`, no `Decimal`, no
  storage-vs-API split (identical to FT-040). Ranges enforced by **Zod in the service** (R2), not DB
  `CHECK`s — same as `ConfirmedPart`.
- **`material` is free `TEXT`** (length-validated), not an enum — becomes an FK when FT-080 adds a
  material catalog, no migration blocked (identical to `ConfirmedPart.material`). The MVP has a single
  editable `materialDensity` with a steel default; a **per-material density lookup** arrives with that
  catalog (FT-080) — P3b's "sensible per-material defaults" reduced to one default for the MVP.

### Defaults — hardcoded constants, not env, not user Settings

A `DEFAULT_NESTING_PARAMETERS` constant in `modules/nesting` (sensible fabrication defaults, e.g.
`sheetWidth 3000`, `sheetHeight 1500`, `sheetThickness 3`, `kerf 0.2`, `minSpacing 5`, `edgeMargin 10`,
`materialDensity 7850`, `rotationMode STEP_90`). Reading a project with no saved row returns this
object so the form is always populated. **Not** read from per-user Settings — FT-090 (per-user
defaults) layers on top later without coupling FT-050 to it (feature decoupling). **Not** env —
these are product defaults, not deployment config.

### `NestingParametersService` — thin config service

`modules/nesting`. Two operations, no algorithms (unlike FT-040's `ParseService`):

- `getForProject(userId, projectId) → Result<NestingParametersView, NestingParamsError>` —
  owner-check the project → return the saved row **or** `DEFAULT_NESTING_PARAMETERS` (never
  `NOT_FOUND` for a missing row on an owned project).
- `saveForProject(userId, projectId, fields) → Result<NestingParametersView, NestingParamsError>` —
  owner-check → validate fields (Zod, → `INVALID_FIELDS`) → **upsert** by `projectId`. Last write
  wins (single row, no concurrency lock — a config form, not a parse; no `409`).

No transaction (single table, single row). No status change. Returns a domain-typed view
(Prisma row → `number`/enum, `Date → ISO` at the transport, secret-free — there are no secrets here).

### `NestingParamsError`

`NOT_FOUND` (404 — foreign/missing project) · `INVALID_FIELDS` (400 — Zod range failure) ·
`INTERNAL` (500). Single presentation map (status + i18n key), non-enumerating (FT-020/030/040
pattern). No `409` (upsert, last-write-wins), no `TOO_COMPLEX`/parse-family codes (no parsing).

---

## Requirements

### R1 — Schema + migration (sixth migration)

- Add `NestingParameters` + `RotationMode` enum to `prisma/schema/` (own file, e.g. `nesting.prisma`):
  fields per Domain Model; `projectId` FK → `Project` `onDelete: Cascade` + **`@@unique`**; back-relation
  on `Project`. Type-only barrel re-exports (FT-040 pattern).
- Generate + run the migration against Neon (read-only diff → `db:deploy` with `DIRECT_URL`, standing
  Neon go-ahead rule); a live query returns; both `db:generate` + `migrate status` clean.
- Update `docs/architecture-design.md` §2 (add `NestingParameters` entity; note `NestingJob.params`
  is **snapshotted from** it at FT-060, resolving the "params live in NestingJob" wording) + §3
  (add `NestingParametersService`).

### R2 — Repository + service + validators + DI

- `NestingParametersRepository` (project-scoped, `Result`, no policy): `findByProject(projectId)`,
  `upsert(projectId, fields)`. Casts Prisma row → domain view. **Repositories never start their own
  transaction** (standing invariant, FT-040 R4).
- `NestingParametersService` (`getForProject` / `saveForProject`) per Domain Model — ownership via a
  local `ProjectAccessPort` (structural copy, `modules/nesting` imports no other feature module —
  ADR-012, FT-040 pattern).
- Validators (Zod) in `modules/nesting/validators`: `nestingParametersSchema` — `sheetWidth`/
  `sheetHeight`/`sheetThickness` `> 0` + finite; `kerf`/`minSpacing`/`edgeMargin`/`pricePerSheet`
  (optional) `≥ 0` + finite; `materialDensity` `> 0`; `material` optional trimmed `1..64`;
  `rotationMode` enum; `projectId` cuid. Reused by the route **and** the Server Action (R3).
- `DEFAULT_NESTING_PARAMETERS` constant.
- Wire into `server/di.ts` (`nestingParametersService` = repo + `ProjectService`).

### R3 — API route + Server Action

- REST canonical (FT-020/030/040 policy): `GET /api/nesting-parameters?projectId=` → the saved row or
  defaults; `PUT /api/nesting-parameters` (`{ projectId, ...fields }`) → upsert → the saved view.
  Auth → validate (Zod) → service → map `Result`. `runtime = "nodejs"`, `dynamic = "force-dynamic"`,
  `withRequestContext`. No business logic in the transport; `request.json()` throw handled as a
  separate 400 branch from schema failure (FT-040 R5 precedent).
- `saveNestingParametersAction({ projectId, ...fields })` — dashboard Server Action, thin adapter over
  `saveForProject`; validation-family split (action Zod failure → `validation.*` key; service error →
  `errors.*`/presentation map — FT-040 R5 Option B); `revalidatePath` the project detail on success.

### R4 — Settings UI (project detail)

- On `[projectId]`: a **Sheet & Constraints** section — one form (RHF + `zodResolver(nestingParametersSchema)`),
  pre-filled from `getForProject` (defaults when unsaved), grouped visually into **Sheet** (width,
  height, thickness, material, price) and **Cutting constraints** (kerf, min spacing, edge margin,
  rotation mode as a select). Save via the Server Action; success toast; inline field errors; loading
  (save pending) + saved states. i18n (`en`/`fr`), dark mode (semantic tokens), responsive.
  Actions passed as props (no `@/server/di` in components — ADR-012).
- View types imported from the **service** barrel, not the repository (ADR-012 boundaries lint —
  FT-040 R6 gotcha).

### R5 — Tests + wrap-up

- **Unit:** validators (each range boundary, optional-field handling, rotation enum, bad cuid);
  service (ownership → 404, missing-row → defaults not 404, upsert create-vs-update, `INVALID_FIELDS`,
  no status change).
- **Handler:** `route.test.ts` (GET defaults + saved, PUT upsert, 401, non-JSON 400 branch, schema
  400, error status matrix, `cause` never in body); `nesting-parameters-actions` (validation-family
  split, revalidate on success).
- **E2E:** `tests/e2e/nesting-parameters-auth.spec.ts` — unauth `GET`/`PUT` → JSON 401, never a
  redirect (mirrors `parts-auth`/`uploads-auth`).
- **Deferred (documented, consistent with FT-040 R7):** real-Postgres integration (unique-constraint
  upsert, cascade on project delete) — no PG test harness exists; unit-proven with a mock `Db`.
- Per-R docs each carry a `Test Requirements` section (Unit / Integration / E2E).

---

## Acceptance Criteria

- [ ] A user can set sheet width, height, thickness, optional material + price, density, and the
      cutting constraints (kerf, min spacing, edge margin, rotation mode) for an owned project.
- [ ] Parameters persist as **one row per project**; re-saving **updates** the same row (upsert),
      never creates a second.
- [ ] Reading parameters for a project with none saved returns **sensible defaults** (populated form),
      not an error.
- [ ] Every field is **validated server-side** (positive/non-negative ranges, rotation enum, material
      length); invalid input → `INVALID_FIELDS` (400), never persisted.
- [ ] Ownership is enforced through the project (foreign/missing `projectId` → 404, no leak).
- [ ] Saving parameters does **not** change `Project.status`.
- [ ] `prisma migrate` applies the schema against Neon; a live query returns; arch §2/§3 updated.
- [ ] All FT-000 gates pass: typecheck, lint, format, `pnpm test`, `pnpm e2e`, build.

---

## Edge Cases

- **No parameters saved yet** → `getForProject` returns `DEFAULT_NESTING_PARAMETERS`; the form renders
  populated; the first save creates the row.
- **Foreign / missing `projectId`** → `NOT_FOUND` (404), no distinction between "not yours" and "gone"
  (non-enumerating).
- **Out-of-range values** (zero/negative sheet dimension, negative kerf, density ≤ 0) → `INVALID_FIELDS`,
  nothing written.
- **Optional fields omitted** (`material`, `pricePerSheet`) → stored `null`; downstream (FT-070) treats
  a null price as "cost not computed" and null material as unspecified.
- **Cross-field sanity** (e.g. `2 × edgeMargin ≥ sheetHeight`, or a part larger than the usable sheet)
  → **out of scope for FT-050** as a hard error; the nester (FT-060) surfaces "part doesn't fit" at
  nest time. FT-050 validates each field's own range only. _(Flagged: a soft warning in the form is a
  cheap future add.)_
- **Concurrent saves** of the same project → last write wins (single-row upsert; no lock — acceptable
  for a config form, unlike FT-040's parse lock).
- **Project deleted** → cascade removes its `NestingParameters` row.
- **Rotation mode vs per-part rotation** (FT-040 `ConfirmedPart.rotation`) → distinct concepts:
  `rotationMode` is the **nesting policy** (what the nester may do); a part's `rotation` is a fixed
  per-part instruction. FT-060 reconciles them; FT-050 stores only the policy.

---

## Build Order

1. R1 — `NestingParameters` + `RotationMode` schema + migration (+ arch §2/§3).
2. R2 — repository + `NestingParametersService` + validators + defaults + DI.
3. R3 — `GET`/`PUT /api/nesting-parameters` + `saveNestingParametersAction`.
4. R4 — Sheet & Constraints form on the project detail page.
5. R5 — tests (unit / handler / e2e auth) + acceptance/DoD sweep.

---

## Exit Criteria

Users can configure and persist all required nesting parameters (sheet definition + cutting
constraints) for a project, server-validated, one set per project, surviving reload — **ready for
FT-060 to snapshot them alongside the confirmed parts and run a nesting job.**

---

## Definition of Done

Follows `docs/definition-of-done.md`:

- [ ] TypeScript strict (no `any`); ESLint incl. layer boundaries + no raw `process.env`/`console`
- [ ] Responsive form; dark mode (semantic tokens); i18n `en`/`fr`, no hardcoded strings
- [ ] Error handling — meaningful, non-enumerating; no internal detail/`cause` in responses
- [ ] Loading (save pending) / defaults (unsaved) / error (invalid fields) states
- [ ] Tests — unit + handler + e2e per `Test Requirements`
- [ ] Docs updated — this file, per-R plan docs, architecture-design §2/§3

### Architecture gates

- [ ] No business logic in UI or routes (service owns it); route + action both call the same service
- [ ] Data access only via the repository (ADR-012); `modules/nesting` imports no other feature module
      (structural `ProjectAccessPort` only)
- [ ] Ownership resolved through `ProjectService`; FT-050 never writes `Project.status`
- [ ] REST canonical, Server Action thin; single non-enumerating error presentation map

---

## Out of Scope (MVP non-goals)

Multiple named parameter sets per project (one-per-project only); reusable stock/sheet libraries
(PRD "future"); per-user default parameters (→ FT-090 Settings, layered on top later); a material
catalog with per-material density lookup (→ FT-080); currency modelling for `pricePerSheet`; the
nesting run itself (→ FT-060); cross-field feasibility checks / "part doesn't fit" (→ FT-060 at nest
time); CHECK constraints in the DB (ranges enforced in the service).

## Future (intentional extension points)

The flat `NestingParameters` row accepts new constraint fields additively. `material` becomes an FK
when FT-080 lands a catalog (density then looks up per material). FT-090 layers per-user defaults on
top of `DEFAULT_NESTING_PARAMETERS` without touching this feature. A named-parameter-sets feature
would relax the `@@unique(projectId)` to a `1—N` relation — a contained migration.

---

## Open Decisions (resolved 2026-07-10, via AskUserQuestion)

- **Data model** — a **dedicated `NestingParameters` table, one row per project** (`@@unique
projectId`, upsert). FT-060 snapshots it into the immutable `NestingJob`. Chosen over embedding
  params only in `NestingJob.params` (would persist nothing between sessions, contradicting the
  "Validated Nesting Parameters" deliverable) and over multiple named sets (YAGNI for MVP). ✅
- **Cost / weight fields** — **`pricePerSheet` (optional) + `materialDensity` (default steel) on
  `NestingParameters` now**; FT-070 reads them. One schema, no later migration (vs deferring both to
  FT-070). ✅
- **Rotation representation** — **enum `RotationMode` `NONE | STEP_90 | FREE`** (default `STEP_90`).
  Chosen over a boolean (loses 90°-only) and a free-form angle list (overkill). ✅
- **Scope / shape** — **standalone, single flat entity + one form**; hardcoded `DEFAULT_NESTING_
PARAMETERS`; **decoupled from FT-090** per-user Settings (layered later). Chosen over splitting
  Sheet vs Constraints into two entities and over coupling to Settings now. ✅
- **Units** — lengths in **mm** (consistent with FT-040); `materialDensity` in **kg/m³** (steel
  `7850` default), FT-070 handles mm³→m³ conversion for weight. ✅ _(default; push back if a different
  unit convention is preferred)_
- **Status** — configuring parameters **does not** advance `Project.status`; only parts (FT-040) and
  nesting (FT-060) do. ✅

---

## Related

- `docs/features/main.md` — FT-050, FT-060 (the consumer)
- `docs/features/04-dxf-parsing/04-dxf-parsing.md` — `ConfirmedPart` (the other nesting input),
  numeric-type + `material`-as-`TEXT` + ownership + error-presentation patterns reused here
- `docs/features/02-projects/02-projects.md` — ownership, `Project.status` machine (not advanced here)
- `docs/PRD.md` — Sheet Definition, Cutting Constraints, P3 (cost), P3b (density/weight)
- `docs/architecture-design.md` §2 (entities — `NestingJob.params` snapshotted from here), §3 (services)
- ADR-012 (data-access layer / module boundaries), ADR-005 (Neon), ADR-013 (logging)
