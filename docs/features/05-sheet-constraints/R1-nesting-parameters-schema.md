# FT-050 · R1 — `NestingParameters` Schema + Migration + Architecture Sync

**Parent:** [05-sheet-constraints.md](05-sheet-constraints.md) → Requirement R1
**Depends on:** FT-020 · R1 (the `Project` aggregate root + `cuid` id convention), FT-040 · R1 (the
`DIRECT_URL` migration wiring **and the CI auto-migrate job** — both done once there, reused here for
free), FT-000 (multi-file Prisma schema, `server/db` barrel, ADR-012 boundaries).
**Goal:** the single nesting-config table — `NestingParameters` (one row per `Project`, cascade-child,
the mutable source of truth for sheet + cutting constraints) — plus the `RotationMode` enum, the
generated client + `server/db` barrel updated, the migration applied to Neon, **and
`architecture-design.md` reconciled** so `NestingParameters` is the source of truth and
`NestingJob.params` is documented as an immutable **snapshot** taken at nest time. Pure data-layer +
one doc reconciliation; no repository/service/API/UI yet (those are R2–R5).

> **Branch:** `feat/ft-050-r1-nesting-parameters-schema` — branched off the **feature branch**
> `feat/ft-050-sheet-constraints` (two-level flow, `CONTRIBUTING.md`), **not** off `develop`.
> Merged **locally** into the feature branch when done (no per-R PR). Each section is **one commit**
> — self-contained, leaves the repo working.
>
> **Commit messages:** C1 `feat(nesting): add NestingParameters model and RotationMode enum` ·
> C2 `feat(nesting): apply add_nesting_parameters migration and reconcile architecture docs`

> This is the project's **seventh** migration (`init_auth`, `add_rate_limit`, `add_projects`,
> `add_uploaded_files`, `add_parts`, `detected_part_handle_collation`, now
> `add_nesting_parameters`) and **FT-050's first**. It reuses the migration wiring unchanged —
> pooled `DATABASE_URL` at runtime, unpooled `DIRECT_URL` for the CLI — and the CI `migrate` job
> (FT-040 · R1 · C4) auto-applies it on merge to `main`. **No new dependency, no CI change** this
> round.

---

## Design

### One flat table maps the parent doc's invariants onto the schema

The [parent § Domain Model](05-sheet-constraints.md) locked **one flat entity, one row per project**
precisely so the "single live parameter set" invariant is a schema guarantee, not discipline:

- **`NestingParameters` is a cascade-child of `Project`** (`onDelete: Cascade`) with a **`@@unique`
  on `projectId`**. The uniqueness is the load-bearing constraint: it makes "one parameter set per
  project" impossible to violate at the DB level, and it doubles as the lookup index for
  `findByProject` (R2) — no separate `@@index` needed. Deleting the project removes its parameters.
- **Mutable config, not a snapshot.** Unlike FT-040's `ConfirmedPart` (a frozen geometry snapshot),
  this row is edited in place (upsert, R2). The **snapshot boundary lives at FT-060**: a `NestingJob`
  copies these values at nest time, so editing parameters later never mutates a past job. This R1
  reconciles the architecture doc to state exactly that (Commit 2).
- **Scalar machine/material settings only** — no `Json`, no geometry. Every column is a primitive
  (`Float` / `String` / enum / `DateTime`), so unlike the parts tables there is **no repository
  re-typing of opaque `Json`** (R2's cast is trivial: Prisma row → the view is nearly identity, only
  `Date → ISO` at the transport).

### Numeric + enum columns follow the locked contract

- **Numeric types single-typed end-to-end** (the FT-040 rule, reused): every measurement is `Float`
  → JS `number`. No `Decimal`, no storage-vs-API split. Lengths (`sheetWidth/Height/Thickness`,
  `kerf`, `minSpacing`, `edgeMargin`) are **mm**; `materialDensity` is **kg/m³**; `pricePerSheet` is a
  plain amount. **These are engineering measurements — binary float precision is acceptable** (same
  justification as `thickness` in FT-040); no financial/exact-decimal requirement even for
  `pricePerSheet` in the MVP (cost is a derived estimate, FT-070).
- **Range invariants are enforced by Zod in the service (R2), not DB `CHECK`s** — identical position
  to FT-040: Prisma doesn't model `CHECK` portably, the service validates every field before write,
  and "no `CHECK`" is a deliberate MVP stance (additive DB hardening remains a future option, not a
  correctness gap).
- **`material` is `String?` / `TEXT`, optional** — not an enum (identical reasoning to
  `ConfirmedPart.material`): it doesn't block a future material catalog and needs **no migration**
  when FT-080 introduces `Material` (the column becomes an FK then). Optional because a user may
  define a sheet without naming its material; length (`1..64`) is validated in the service when
  present.
- **`pricePerSheet` is `Float?` (optional)** — a sheet may be priced or not; a null price means
  "cost not computed" downstream (FT-070). `materialDensity` is **required** (weight is always
  computable) with the app-layer default supplying steel `7850` for a fresh form.
- **`rotationMode` is an enum `RotationMode`** (`NONE | STEP_90 | FREE`). A small fixed set of
  nesting policies — the one place an enum is right (a fixed closed set), exactly as
  `DetectedEntityType` was in FT-040 and `material` was not. Adding a mode later is additive; renames
  are breaking (hence stable names now).

### Defaults live in the app layer, not the DB (single source of truth)

**No `@default` on the config columns.** The parent doc's `DEFAULT_NESTING_PARAMETERS` (an app
constant, introduced in R2) is the **single source of truth** for the empty-form defaults; a row is
only ever inserted (upsert) with a full set of user-validated values, so DB column defaults would
never fire — and having them risks silent drift from the app constant. Keeping defaults in one place
(the constant) is deliberate. `id`/`createdAt`/`updatedAt` keep their standard generators
(`@default(cuid())`, `@default(now())`, `@updatedAt`) — those are identity/audit, not config.

### Placement, barrel, migration path — unchanged conventions

- **New file `prisma/schema/nesting.prisma`** (multi-file schema) holds the model + the enum. The
  only edit to an existing schema file is the back-relation on `Project`:
  `nestingParameters NestingParameters?` (one-to-one optional — a project may have none yet).
- **`server/db` barrel re-exports (ADR-012)** — type-only, so `modules/nesting` imports
  `NestingParameters` / `RotationMode` from `@/server/db`, never from `@/generated/prisma` directly
  (mirrors `DetectedPart` / `DetectedEntityType`).
- **Migration path — deterministic**, identical to FT-040 · R1 · C3: generate the SQL with
  `prisma migrate diff` against the live DB (no shadow DB — the Prisma 7 `--from-config-datasource`
  read-only diff, per the FT-040 gotcha), commit it for review, apply with `pnpm db:deploy`
  (`migrate deploy` via `DIRECT_URL`). Confirm queryability with a live `findMany({ take: 1 })`. CI
  will re-apply idempotently on merge to `main`.

---

## Commit 1 — `NestingParameters` model + `RotationMode` enum + client + barrel

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Create `prisma/schema/nesting.prisma`:

   ```prisma
   // ─── Nesting parameters (FT-050 · R1) ────────────────────────────────────────
   // ONE row per Project (see docs/features/05-sheet-constraints/05-sheet-constraints.md
   // § Domain Model). The MUTABLE source of truth for the sheet definition + cutting
   // constraints. FT-060 SNAPSHOTS these values into an immutable NestingJob at nest
   // time — editing here never mutates a past job. Cascade-child of Project; the
   // @@unique(projectId) makes "one set per project" a schema guarantee and doubles
   // as the findByProject lookup index. Scalar-only (no Json/geometry). Ranges are
   // validated by Zod in the service (R2), NEVER here — this schema is validation- and
   // authorization-ignorant. Config defaults live in the app constant
   // DEFAULT_NESTING_PARAMETERS (R2), NOT as DB @defaults (single source of truth).

   enum RotationMode {
     NONE // part keeps its imported orientation
     STEP_90 // 0 / 90 / 180 / 270 allowed
     FREE // nester may rotate to any angle
   }

   model NestingParameters {
     id              String       @id @default(cuid())
     projectId       String       @unique
     project         Project      @relation(fields: [projectId], references: [id], onDelete: Cascade)
     sheetWidth      Float // mm, > 0 (validated in the service)
     sheetHeight     Float // mm, > 0
     sheetThickness  Float // mm, > 0
     material        String? // TEXT, optional, length 1..64 when present; FK at FT-080 (no enum)
     pricePerSheet   Float? // optional, >= 0 (P3: cost = sheets × pricePerSheet, FT-070)
     materialDensity Float // kg/m³, > 0 (P3b: weight = area × thickness × density, FT-070)
     kerf            Float // mm, >= 0
     minSpacing      Float // mm, >= 0
     edgeMargin      Float // mm, >= 0
     rotationMode    RotationMode // nesting policy consumed by FT-060
     createdAt       DateTime     @default(now())
     updatedAt       DateTime     @updatedAt
   }
   ```

2. `prisma/schema/project.prisma` — add the back-relation on `Project`:
   `nestingParameters NestingParameters?` (the only edit; one-to-one optional).
3. `src/server/db/index.ts` — add the type-only re-exports (ADR-012):

   ```ts
   export type { RotationMode } from "@/generated/prisma/enums"
   export type { NestingParameters } from "@/generated/prisma/client"
   ```

4. `pnpm db:generate` so `@/generated/prisma` (and the barrel) expose the model + the enum.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass; **Prisma client generation succeeds and exposes**
  `NestingParameters` + `RotationMode`, re-exported from `@/server/db`. No runtime code references the
  model yet, so the missing table breaks nothing.

**Commit**

```
feat(nesting): add NestingParameters model and RotationMode enum
```

---

## Commit 2 — `add_nesting_parameters` migration against Neon + architecture-design reconciliation

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Generate the migration for the new model (no shadow DB — read-only diff against the live DB):
   `prisma migrate diff --from-config-datasource --to-schema ./prisma/schema --script` → write
   `prisma/migrations/<timestamp>_add_nesting_parameters/migration.sql` (creates the `RotationMode`
   type, the table, the FK to `Project` with `ON DELETE CASCADE`, and the `UNIQUE(projectId)`
   constraint). Commit the generated `prisma/migrations/**`.
2. Apply to Neon: `pnpm db:deploy` (`migrate deploy` via `DIRECT_URL`). Confirm
   `prisma migrate status` → up to date and the table **exists and is queryable** —
   `prisma.nestingParameters.findMany({ take: 1 })` succeeds (assert queryability, not row count);
   the live drift diff = no difference.
3. **Reconcile `docs/architecture-design.md`** — the load-bearing part of this R1 (the doc currently
   conflicts with the domain model, which R1 must fix, not paper over):
   - **§2 — add a `NestingParameters` entity** (after `ConfirmedPart`, before `NestingJob`): the
     table above (cuid ids, cascade parent, `@@unique(projectId)`, scalar fields, `RotationMode`,
     `pricePerSheet?`/`materialDensity`/`material?`, single-typed numerics, Zod-not-`CHECK`,
     app-layer defaults), with the one-line statement that **`NestingParameters` is the source of
     truth** for sheet + cutting constraints.
   - **§2 — amend the `NestingJob.params` note** from `"sheet w/h, kerf, spacing, margin, rotation
rules"` to make it explicit that **`params` is an immutable snapshot copied from
     `NestingParameters` at nest time** (FT-060), so a `NestingResult` stays reproducible even if the
     project's parameters change afterward. This aligns the architecture with the domain model
     (`ConfirmedPart → NestingParameters → NestingJob`) and removes the conflicting documentation.
   - **§2 — Relations line** — add `Project 1—1 NestingParameters` and note the cascade on project
     delete.
   - **§2 — distinguish `NestingParameters` from `Settings`** (a one-liner near the `Settings`
     entry): `NestingParameters` is **per-project** nesting config (this feature); `Settings` is
     **per-user** defaults (FT-090) that will _seed_ a fresh form later — different scope, no coupling.
   - **§3 — add a `NestingParametersService` row** (module `nesting`): "get-or-defaults + validated
     upsert of the per-project sheet/constraints config; ownership via `ProjectService`; the mutable
     source of truth FT-060 snapshots." (Keep docs in sync — CLAUDE.md.)

> **⚠️ Same-DB reminder:** the runtime pooled `DATABASE_URL` and the migration `DIRECT_URL` must be
> the **same** Neon database, or the migration applies to one DB while the app reads another. Verify
> before/after applying.

**Verify**

- Migration applies cleanly on Neon; `migrate status` up to date; the table reachable (live
  `findMany({ take: 1 })`); no drift. `/api/health` still `200`.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat(nesting): apply add_nesting_parameters migration and reconcile architecture docs
```

> **Apply-to-Neon is a live-DB action — the migration file is committed first for review; the manual
> `db:deploy` runs with the user's go-ahead (standing rule).** CI re-applies it idempotently on merge
> to `main` (FT-040 · R1 · C4 — nothing to add here).

---

## Edge Cases (schema-level)

- **Project deleted while parameters exist** → `onDelete: Cascade` removes the row (no orphan).
- **Second parameter set attempted for a project** → the `@@unique(projectId)` rejects it at the DB;
  R2's `upsert` never attempts an insert on an existing project, so the constraint is a backstop, not
  a hot path.
- **Row absent** → not a schema concern; R2's `getForProject` returns `DEFAULT_NESTING_PARAMETERS`
  (the app constant), never `NOT_FOUND`, so the form is always populated.
- **Numeric out-of-range / bad enum / over-long material** → not enforced by the DB (no portable
  Prisma `CHECK`); guaranteed by the Zod validators before every write (R2).
- **Enum drift** → `RotationMode`'s three values are fixed here; adding a mode later is additive,
  renames are breaking (hence stable names now).
- **FT-090 (per-user Settings) later** → seeds a fresh form's defaults on top of the app constant;
  it does **not** touch this table's shape — no migration coupling.

---

## Test Requirements

Per the R-doc convention (Unit/Integration/E2E; heavy suites finalize in R5).

### Unit

- _None specific to R1_ — the schema has no runtime logic and nothing imports the model yet.
  Validators + service (R2) are where unit tests land.

### Integration

- Generated client exposes `NestingParameters` + `RotationMode` (compiles, re-exported from
  `@/server/db`). A minimal `create`→`findUnique` round-trip runs against a **real migrated database**
  (`NestingParameters` needs a `Project` first). Integration tests that require a migrated DB run
  **only** where one is available; **unit tests / Prisma mocks do not substitute for schema
  verification** (a mock can't prove a migration ran). Consistent with FT-040's deferral — no PG
  harness exists yet; unit-proven with a mock `Db` at R2, live-verified queryability at C2.
- The `@@unique(projectId)` rejects a second row for the same project (constraint present).
- FK cascade: deleting a `Project` removes its `NestingParameters` row.

### E2E

- _None at R1_ (no user-facing surface yet) — arrives R3–R5.

---

## Definition of Done for R1

- [ ] `prisma/schema/nesting.prisma` adds `NestingParameters` (cascade-child of `Project`,
      `@@unique(projectId)`, scalar sheet + constraint fields, `material?`/`pricePerSheet?` optional,
      `materialDensity` required, `rotationMode`, timestamps) + `RotationMode` enum
      (`NONE | STEP_90 | FREE`); **no DB `@default` on config columns** (app constant owns defaults).
      _(Commit 1)_
- [ ] `Project.nestingParameters` back-relation (one-to-one optional) added. _(Commit 1)_
- [ ] `server/db` barrel re-exports the model + enum (type-only, ADR-012). _(Commit 1)_
- [ ] `pnpm db:generate` run; generated client exports the new model + enum. _(Commit 1)_
- [ ] `add_nesting_parameters` migration generated + **applied to Neon** via `db:deploy`;
      `migrate status` up to date; table queryable (live `findMany({ take: 1 })`); live diff = no
      drift. _(Commit 2)_
- [ ] architecture-design §2 (new `NestingParameters` entity as source of truth; `NestingJob.params`
      re-documented as an **immutable snapshot** taken at nest time; Relations line; `Settings` vs
      `NestingParameters` distinction) + §3 (`NestingParametersService` row) reconciled. _(Commit 2)_
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass.

**Status: R1 COMPLETE (2026-07-10).** C1 committed (`ffd1e40`); C2 implemented — `add_nesting_parameters`
migration applied to Neon (`migrate status` up to date, drift empty, table + `RotationMode` enum
queryable), architecture-design §2/§3 reconciled (`NestingParameters` = source of truth,
`NestingJob.params` = immutable snapshot, Relations line, `Settings` distinction, service row).
Gates: typecheck / lint / build / test (511) / format (code + arch doc) pass. C2 staged, awaiting
user commit + local merge into `feat/ft-050-sheet-constraints`.

> **Next:** R2 — `NestingParametersRepository` (`findByProject` / `upsert`) +
> `NestingParametersService` (`getForProject` returns saved-or-defaults, `saveForProject` upsert) +
> `nestingParametersSchema` validators + `DEFAULT_NESTING_PARAMETERS` constant + DI wiring.
