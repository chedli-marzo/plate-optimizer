# FT-040 · R1 — `DetectedPart` + `ConfirmedPart` Schema + Migration + DXF Library Pin

**Parent:** [04-dxf-parsing.md](04-dxf-parsing.md) → Requirement R1
**Depends on:** FT-030 · R1 (the `UploadedFile` table + `FileStatus` enum + `cuid` id
convention + the `DIRECT_URL` migration wiring), FT-020 · R1 (the `Project` aggregate root)
**Goal:** the two part tables — `DetectedPart` (parser-owned, regenerated on re-parse,
cascade-child of `UploadedFile`) and `ConfirmedPart` (user-owned geometry **snapshot**,
cascade-child of `Project`) — the generated client + `server/db` barrel updated, the migration
applied to Neon, **the DXF parser library evaluated + pinned** (introduced only behind the
`DxfParser` port in R2), **and the CI pipeline taught to auto-apply migrations on merge to `main`**
(a pipeline-wide capability, done once here). Pure data-layer + one dependency + one CI change; no
port/detection/service/API/UI yet (those are R2–R6).

> **Branch:** `feat/ft-040-r1-parts-schema` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> This is the project's **fifth** migration (`init_auth`, `add_rate_limit`, `add_projects`,
> `add_uploaded_files`, now `add_parts`) and **FT-040's first**. It reuses the migration wiring
> unchanged — pooled `DATABASE_URL` at runtime, unpooled `DIRECT_URL` for the CLI. The one new
> dependency is the DXF parser (pinned here, wired behind the port in R2).

---

## Design

### The two tables map the parent doc's invariants onto the schema

The [parent § Entities](04-dxf-parsing.md) locked **two tables** precisely so the invariants are
enforced by the schema, not by discipline:

- **`DetectedPart` is a cascade-child of `UploadedFile`** (`onDelete: Cascade`). It carries **no
  user-editable fields** — geometry + provenance only. Re-parse deletes-and-recreates the file's
  detected set (R4, one transaction); the FK cascade also means deleting the file removes its
  detected parts.
- **`ConfirmedPart` is a cascade-child of `Project`** (`onDelete: Cascade`), holding a **full
  geometry snapshot** (`polygon` + `boundingBox`) plus the user's manufacturing fields. Because it
  is a copy on a **different table under a different parent**, "parsing never modifies confirmed
  parts" and "confirmed parts survive re-parse / file delete" are **schema guarantees** — there is
  no shared row and no live FK to the regenerated table.
- **`originDetectedHandle` is a nullable plain string, deliberately NOT a foreign key.** It records
  which detected entity a confirmed part came from, for provenance / UI diff only. It must not be an
  FK: detected rows are wiped on every re-parse, so a hard FK would either block re-parse or cascade
  away confirmed parts — both wrong. Per the parent invariant, a handle is unique **within one
  drawing**, never a cross-parse stable key.
- **`sourceEntityHandle` has NO uniqueness constraint** (no `@@unique([uploadedFileId,
sourceEntityHandle])`) — deliberately. A DXF handle _should_ be unique within a drawing, but a
  malformed/hostile file could repeat one; that's a **parse-layer** concern (dedupe/warn in R3),
  **not** a persistence failure. A unique constraint would turn a bad input file into a DB error and
  a failed transaction, which is the wrong place to enforce it. The composite index below exists for
  ordering, not uniqueness.

### Numeric + geometry columns follow the locked contract

- **`polygon` and `boundingBox` are `Json`.** They store the [Geometry contract](04-dxf-parsing.md)
  value objects — `polygon` a normalized CCW point ring (mm, first vertex not repeated),
  `boundingBox` `{ minX, minY, maxX, maxY }` (mm, derived once at parse, never recomputed on read).
  Prisma exposes `Json` as `Prisma.JsonValue`, so the **typed** `Point[]` / `BoundingBox` shape is
  reasserted at the repository boundary (R4) — the DB column is structurally opaque; the repo is
  where it regains its type. Flagged so no one treats the `Json` column as already typed.
- **Coordinate precision: store the parser's precision verbatim — no rounding at persist.** A
  coordinate is written exactly as detection produced it (JS `number` / IEEE-754 double). We do
  **not** round to N decimals on the way to the DB. The only tolerance is the R3 duplicate-point
  collapse (adjacent points within ε are merged during normalization) — that removes redundant
  vertices, it does not quantize surviving ones. Nesting/preview consume full precision; any display
  rounding is a UI concern, never a stored one.
- **The `Json` geometry is a deliberately versionable seam.** For the MVP the value is the **raw
  contract shape** (`polygon` = `Point[]`, `boundingBox` = the four-key object) — no version
  envelope, to keep every consumer (`polygonToSvgPath`, nesting) trivial. If a richer representation
  ever lands (holes, arcs — FT-060+), the escape hatch is cheap **without a migration**: readers can
  branch on array-vs-object, or a `{ version, points }` envelope is introduced then. Chosen: raw
  array now, versioning deferred until a second representation actually exists (YAGNI). Recorded so
  the choice is explicit rather than accidental.
- **Numeric types are single-typed end-to-end** (locked): `quantity` `Int @default(1)`, `thickness`
  `Float`, `rotation` `Float @default(0)` — each maps straight to JS `number`. No `Decimal`; no
  storage-vs-API type split. **Thickness is treated as an engineering measurement — binary
  floating-point precision is acceptable for the MVP** (values are gauge steps like `0.8`, `1.5`,
  `3`, `6`, `12`; no financial/exact-decimal requirement), so `Float` is deliberate, not a shortcut.
  Column-level `CHECK`s (qty ≥ 1, thickness > 0, rotation ∈ [0,360)) are **not** added here — Prisma
  doesn't model them portably and the service validates every field with Zod (R5) before write; the
  DB defaults cover the unset-on-insert case. **Future database-specific `CHECK` constraints remain
  additive hardening and are not required for correctness** — "no CHECK" is a deliberate MVP
  position, not a missing feature.
- **`material` is `String` / `TEXT`** (locked) — **not** an enum. It doesn't block a future material
  catalog and needs **no migration** when FT-080 introduces `Material`: the column simply becomes an
  FK then. Length is validated in the service (R5), not the schema.
- **`sourceEntityType` is an enum `DetectedEntityType`** (`LWPOLYLINE | POLYLINE | CIRCLE`). The set
  of _closed_ entity kinds that can produce a part is small and fixed for the MVP, so an enum encodes
  the parent's `LWPOLYLINE | POLYLINE | CIRCLE` union at the DB level and maps to the same TS union
  the `DetectedPartCandidate` uses. Adding a kind later (e.g. a future stitched loop) is additive.
  This is the one place an enum is right where `material` was not — a fixed closed set vs an
  open-ended catalog.

### Indexes sized to the exact list queries (a refinement over the parent sketch)

The parent doc sketched `@@index([uploadedFileId])` / `@@index([projectId])`. I'm **refining** both
to composite indexes that match the actual ordered reads (same reasoning as FT-030 · R1's
`(projectId, createdAt DESC)`), and flagging the change rather than following the sketch blindly:

- **`DetectedPart`: `@@index([uploadedFileId, sourceEntityHandle])`** — `listDetected(fileId)`
  returns `WHERE uploadedFileId = ? ORDER BY sourceEntityHandle ASC` (R4, the locked stable order so
  the review grid never reshuffles after re-parse). The composite serves both the filter and the
  sort.
- **`ConfirmedPart`: `@@index([projectId, createdAt(sort: Desc)])`** — `listConfirmed(projectId)`
  is `WHERE projectId = ? ORDER BY createdAt DESC` (newest-first, matching the files list). One
  ordered composite; no keyset pagination (a project's part count is small and bounded).

More indexes only when a measured query justifies them (FT-030 discipline).

### Placement, barrel, migration path — unchanged conventions

- **New file `prisma/schema/parts.prisma`** (multi-file schema) holds both models + the enum. The
  only edits to existing schema files are the two back-relations: `detectedParts DetectedPart[]` on
  `UploadedFile`, `confirmedParts ConfirmedPart[]` on `Project`.
- **`server/db` barrel re-exports (ADR-012)** — type-only, so modules import `DetectedPart` /
  `ConfirmedPart` / `DetectedEntityType` from `@/server/db`, never from `@/generated/prisma`
  directly (mirrors `UploadedFile` / `FileStatus`).
- **Migration path — deterministic**, identical to FT-030 · R1: generate the SQL with
  `prisma migrate diff` (no shadow DB), commit it for review, apply with `pnpm db:deploy`
  (`migrate deploy` via `DIRECT_URL`). Confirm queryability with a live `findMany({ take: 1 })`.

---

## Commit 1 — `DetectedPart` + `ConfirmedPart` models + `DetectedEntityType` enum + client + barrel

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Create `prisma/schema/parts.prisma`:

   ```prisma
   // ─── Parts (FT-040 · R1) ─────────────────────────────────────────────────────
   // Two tables, by design (see docs/features/04-dxf-parsing/04-dxf-parsing.md § Entities):
   //   • DetectedPart  — PARSER-owned, read-only machine output, regenerated on every
   //                     re-parse. Cascade-child of UploadedFile. No user-editable fields.
   //   • ConfirmedPart — USER-owned. A geometry SNAPSHOT copied from a DetectedPart at
   //                     confirm time + manufacturing fields. Cascade-child of Project, so it
   //                     is independent of any later re-parse or file delete (a schema-level
   //                     guarantee that "parsing never modifies confirmed parts").
   // polygon/boundingBox are the Geometry contract value objects (mm), stored as Json and
   // re-typed at the repository boundary (R4). Ownership is transitive through Project and
   // enforced in ParseService (R4), NEVER here — these schemas are authorization-ignorant.

   enum DetectedEntityType {
     LWPOLYLINE
     POLYLINE
     CIRCLE
   }

   model DetectedPart {
     id                 String             @id @default(cuid())
     uploadedFileId     String
     uploadedFile       UploadedFile       @relation(fields: [uploadedFileId], references: [id], onDelete: Cascade)
     polygon            Json // normalized CCW point ring, mm (Geometry contract) — re-typed in the repo
     boundingBox        Json // { minX, minY, maxX, maxY }, mm — derived once at parse
     sourceEntityType   DetectedEntityType
     sourceEntityHandle String // DXF handle; provenance, UI diffing, and deterministic ordering only; unique WITHIN one drawing
     createdAt          DateTime           @default(now())

     @@index([uploadedFileId, sourceEntityHandle])
   }

   model ConfirmedPart {
     id                   String   @id @default(cuid())
     projectId            String
     project              Project  @relation(fields: [projectId], references: [id], onDelete: Cascade)
     originDetectedHandle String? // source entity handle — provenance ONLY, deliberately NOT an FK
     polygon              Json // geometry SNAPSHOT copied at confirm time, mm
     boundingBox          Json // snapshot, mm
     quantity             Int      @default(1) // ≥ 1 (validated in the service)
     thickness            Float // mm, > 0 (validated in the service)
     material             String // TEXT, length-validated; becomes an FK at FT-080 (no enum)
     rotation             Float    @default(0) // clockwise degrees vs original, [0,360) (validated)
     createdAt            DateTime @default(now())
     updatedAt            DateTime @updatedAt

     @@index([projectId, createdAt(sort: Desc)])
   }
   ```

2. `prisma/schema/uploaded-file.prisma` — add the back-relation on `UploadedFile`:
   `detectedParts DetectedPart[]` (the only edit).
3. `prisma/schema/project.prisma` — add the back-relation on `Project`:
   `confirmedParts ConfirmedPart[]` (the only edit).
4. `src/server/db/index.ts` — add the type-only re-exports (ADR-012):

   ```ts
   export type { DetectedEntityType } from "@/generated/prisma/enums"
   export type { DetectedPart, ConfirmedPart } from "@/generated/prisma/client"
   ```

5. `pnpm db:generate` so `@/generated/prisma` (and the barrel) expose the two models + the enum.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass; **Prisma client generation succeeds and
  exposes** `DetectedPart`, `ConfirmedPart`, `DetectedEntityType`, re-exported from `@/server/db`.
  No runtime code references the models yet, so the missing tables break nothing.

**Commit**

```
feat(parts): add DetectedPart and ConfirmedPart models and DetectedEntityType enum
```

---

## Commit 2 — Evaluate + pin the DXF parser library

**Time:** half-day · **Complexity:** 2/5

The parent doc requires pinning the DXF parser **after** an evaluation on **maintenance,
TypeScript support, entity coverage, and license** — not a blind pick. The library enters the repo
here (a pinned dependency) but is **wired behind the `DxfParser` port in R2** — nothing imports it
in R1.

### Evaluation (the four locked criteria)

| Criterion              | What FT-040 needs                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Entity coverage**    | Low-level access to `LWPOLYLINE`/`POLYLINE` vertices + closed flag, `CIRCLE` center/radius, and the `$INSUNITS` header var. We do **our own** detection — we need a faithful entity/header reader, **not** a renderer. **Explicitly verify the open/closed flag survives parsing for _both_ `LWPOLYLINE` and `POLYLINE`** — libraries often normalize the two differently (one via a group-70 bit, the other via a per-vertex/entity flag), and detection depends on that flag being faithful. |
| **TypeScript support** | Ships types or has stable `@types/*`; must compile under strict mode (no `any` leaking across the port).                                                                                                                                                                                                                                                                                                                                                                                       |
| **License**            | Permissive (MIT/BSD/Apache) — no copyleft.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Maintenance**        | Reasonably maintained, pure-JS, no native/WASM build step, small dependency footprint (it runs in the serverless parse path).                                                                                                                                                                                                                                                                                                                                                                  |

**Candidates**

- **`dxf-parser`** — pure-JS, MIT, parses DXF into structured entities (`LWPOLYLINE`/`POLYLINE`
  vertices + closed flag, `CIRCLE` center/radius) and header variables incl. `$INSUNITS`. Ships TS
  typings. Reader-only (no rendering baggage). **Best fit for "faithful entity reader + our
  detection".**
- **`dxf`** — pure-JS, MIT, but oriented toward **SVG rendering**; pulls in more than we need and
  its abstraction is render-shaped, not entity-shaped. Against "we do our own detection".
- **`three-dxf` / viewer libs** — rendering-first, drag in three.js. Rejected (heavy, wrong shape).

**Recommendation: pin `dxf-parser`.** It is the closest to a pure low-level reader, MIT, TS-typed,
and — critically — it sits behind the `DxfParser` port (R10 pattern), so the blast radius of a
wrong call is one adapter file. The port makes this a **reversible** decision: a later swap to a
WASM parser or another lib touches only R2's driver, never the service/detection/UI.

> **Decision is confirmed at install time, not asserted from memory.** Before pinning, verify on
> npm: current stable version, that types are bundled (or add `@types/dxf-parser`), the license
> field, and last-publish/repo activity. Record the resolved version + the check in this doc. If any
> criterion fails on inspection, fall back to `dxf` behind the same port (the port is why that
> fallback is cheap) and note why here.

**Steps**

1. Verify the four criteria on npm/repo (version, bundled types, license, activity) — record below.
2. `pnpm add dxf-parser@<pinned-version>` (exact pin, matching the repo's dependency discipline). If
   types aren't bundled, `pnpm add -D @types/dxf-parser@<version>`.
3. **Do not import it anywhere yet** — R2 introduces it solely inside the `DxfParser` adapter. Add a
   one-line note in the parent doc's parser-abstraction section recording the pinned choice +
   version + the eval outcome.
4. Confirm `pnpm install` is reproducible (lockfile updated) and `pnpm build` still passes with the
   new dependency present-but-unused.

**Verify**

- Lockfile pins the exact version; `pnpm typecheck`, `pnpm lint`, `pnpm build` pass; **no import**
  of the library exists in `src/**` yet (grep clean) — it's staged for R2.

**Commit**

```
build(parts): pin dxf-parser for the FT-040 DxfParser port (R2)
```

> **Adding a dependency is a deliberate action** — the pin lands only after the eval above is
> recorded; no import until R2.

---

## Commit 3 — `add_parts` migration against Neon + architecture-design §2/§3 sync

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Generate the migration for the two new models (no shadow DB needed): `prisma migrate diff` from
   the last migration to the schema → write
   `prisma/migrations/<timestamp>_add_parts/migration.sql` (creates the `DetectedEntityType` type,
   both tables, the two FKs to `UploadedFile`/`Project` with `ON DELETE CASCADE`, and the two
   composite indexes). Commit the generated `prisma/migrations/**`.
2. Apply to Neon: `pnpm db:deploy` (`migrate deploy` via `DIRECT_URL`). Confirm
   `prisma migrate status` → up to date and both tables **exist and are queryable** —
   `prisma.detectedPart.findMany({ take: 1 })` and `prisma.confirmedPart.findMany({ take: 1 })`
   succeed (assert queryability, not row count).
3. **Update `docs/architecture-design.md`**: §2 (part entities) — replace any placeholder
   `Part`/`uuid` shape with the two-table `DetectedPart` / `ConfirmedPart` design (cuid ids, cascade
   parents, `Json` geometry, snapshot semantics, `material` as TEXT, the enum); §3 (`ParseService`)
   — note the pure-`ParsedDrawing` boundary + workflow-owner/algorithm-delegating framing. (Keep
   docs in sync — CLAUDE.md.)

> **⚠️ Same-DB reminder:** the runtime pooled `DATABASE_URL` and the migration `DIRECT_URL` must be
> the **same** Neon database, or the migration applies to one DB while the app reads another. Verify
> before/after applying.

**Verify**

- Migration applies cleanly on Neon; `migrate status` up to date; both tables reachable (live
  `findMany({ take: 1 })`). `/api/health` still `200`.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat(parts): apply add_parts migration and sync schema docs
```

> **Apply-to-Neon is a live-DB action — do not run `db:deploy` without the user's go-ahead**
> (standing rule; the migration file is committed first for review). Commit 4 below **changes this
> rule going forward** by moving the apply into CI — read its policy note.

---

## Commit 4 — Auto-apply migrations in the GitHub Actions pipeline (pipeline-wide, done once here)

**Time:** half-day · **Complexity:** 3/5

**This is not parts-specific.** R1 adds a migration, which is the natural moment to give the pipeline
a **one-time** capability that serves **every future migration**: on a merge to the deploy branch, CI
runs `prisma migrate deploy` so the database schema is advanced automatically instead of by a manual
`db:deploy`. Written here; benefits FT-050+ for free.

### Policy note — this supersedes the manual-go-ahead rule (deliberately)

Until now the standing rule was **"never `db:deploy` without the user's go-ahead."** Auto-migrate
**moves that gate**: the **merge into `main` becomes the approval**. That is a legitimate, standard
CD pattern, but it's a real change, so it's gated conservatively rather than bolted on:

- **Only on `push` to `main`** — **never on pull requests** (a PR must never apply an unreviewed
  migration to the shared DB) and **not on `develop`** in the MVP (a second staging DB + environment
  can be added later). The migration SQL is still committed and PR-reviewed **before** it can reach
  `main` — human review happens at PR time; the merge triggers the apply.
- **Behind a GitHub Environment (`production`)** so an optional **required-reviewer** protection rule
  can re-introduce a human gate if desired — the env is where the `DIRECT_URL` secret lives, and the
  place to add approval without touching YAML.
- **Idempotent + safe to re-run:** `prisma migrate deploy` applies only _pending_ migrations, no-ops
  when there are none, and takes a Prisma **advisory lock**, so concurrent/duplicate runs can't
  interleave.
- **Additive-only assumption holds for the MVP** (every migration so far only _adds_). Auto-applying
  an additive migration **before** the app deploys is safe (old code ignores new columns/tables). A
  future **destructive** change (drop/rename) must follow expand→migrate→contract across two
  deploys; that discipline is a parent-doc/architecture concern, flagged here so no one auto-applies
  a breaking migration blindly.

**Steps**

1. Add a `migrate` job to `.github/workflows/ci.yml`, gated to production pushes and dependent on the
   `verify` job (don't migrate a build that doesn't pass):

   ```yaml
   migrate:
     needs: verify
     if: github.ref == 'refs/heads/main' && github.event_name == 'push'
     runs-on: ubuntu-latest
     environment: production # secrets + optional required-reviewer gate live here
     steps:
       - uses: actions/checkout@v4
       - uses: pnpm/action-setup@v4
       - uses: actions/setup-node@v4
         with:
           node-version-file: .nvmrc
           cache: pnpm
       - run: pnpm install --frozen-lockfile
       # migrate deploy uses the UNPOOLED direct connection (Neon), like local db:deploy.
       - run: pnpm db:deploy
         env:
           DIRECT_URL: ${{ secrets.DIRECT_URL }}
   ```

2. In the repo's GitHub settings, add the **`production` environment** with `DIRECT_URL` as an
   **environment secret** (the unpooled Neon URL), and — recommended — a required reviewer on that
   environment. (Documented as a setup step; not something the code can assert.)
3. Note the new pipeline behavior in `docs/architecture-design.md` (CI/CD / migrations) and in
   `CONTRIBUTING.md` if it documents the deploy flow, so the manual→automatic change is discoverable.

**Verify**

- `ci.yml` parses (Actions lint / a dry push to a branch shows the `migrate` job **skipped** on
  PRs and on non-`main` pushes — the `if` guard holds).
- On a merge to `main`, the `migrate` job runs **after** `verify`, applies only pending migrations,
  and no-ops when none are pending (a second run is green with nothing to do).
- `DIRECT_URL` is read **only** from the `production` environment secret — never hardcoded, never
  echoed in logs (Prisma doesn't print the URL; keep it out of any debug step).

**Commit**

```
ci(db): auto-apply Prisma migrations on merge to main via migrate deploy
```

> **This job performs a live-DB action on every merge to `main`.** The safeguards are: PR review of
> the migration SQL, the `main`-only + `push`-only guard, the `production` environment (optional
> required reviewer), and `migrate deploy`'s additive/idempotent/advisory-locked semantics. A
> destructive migration must not rely on this path — it needs the expand/contract flow.

---

## Edge Cases (schema-level)

- **File deleted while detected parts exist** → `DetectedPart.onDelete: Cascade` removes them (no
  orphans). **`ConfirmedPart`s survive** — they hang off `Project`, not the file (the parent
  invariant, now schema-enforced).
- **Project deleted** → cascade removes both its `UploadedFile`s (→ their `DetectedPart`s) and its
  `ConfirmedPart`s. No orphan rows. (Storage-object reconciliation remains a GC concern, flagged in
  the parent — not solved by the schema.)
- **Re-parse** → R4 deletes-and-recreates the file's `DetectedPart` rows in one transaction; the
  `(uploadedFileId, sourceEntityHandle)` index keeps the regenerated set ordered. `ConfirmedPart`s
  are on a different table/parent — untouched.
- **`originDetectedHandle` dangling after re-parse** → expected and harmless: it's a plain nullable
  string for provenance, not an FK, so a re-parse that no longer produces that handle leaves the
  confirmed part valid (just without a live source hint).
- **Enum drift** → `DetectedEntityType`'s three values are fixed here; adding a kind later is
  additive, renames are breaking (hence stable names now).
- **Bad geometry in a `Json` column** → the schema can't guard structure; the repository re-types
  and the service validates (R4/R5). The column is deliberately opaque at the DB level.
- **Numeric out-of-range** (qty < 1, thickness ≤ 0, rotation ∉ [0,360)) → not enforced by the DB
  (no portable Prisma `CHECK`); guaranteed by the Zod validators before every write (R5). Defaults
  cover the unset-on-insert path.

---

## Test Requirements

Per the R-doc convention (Unit/Integration/E2E; heavy suites finalize in R7).

### Unit

- _None specific to R1_ — the schema has no runtime logic, and the pinned library is unused until
  R2. Detection (R3), `ParseService` (R4), and validators (R5) are where unit tests land.

### Integration

- Generated client exposes `DetectedPart` + `ConfirmedPart` + `DetectedEntityType` (compiles,
  re-exported from `@/server/db`). Minimal `create`→`findUnique` round-trips run against a **real
  migrated database** (`DetectedPart` needs an `UploadedFile` + `Project` first; `ConfirmedPart`
  needs a `Project`). Integration tests that require a migrated DB run **only** where one is
  available; **unit tests / Prisma mocks do not substitute for schema verification** (a mock can't
  prove a migration ran).
- FK cascade both directions: deleting an `UploadedFile` removes its `DetectedPart`s; deleting a
  `Project` removes its `UploadedFile`s (→ detected) **and** its `ConfirmedPart`s — while a
  `ConfirmedPart` **survives** deletion of the file its geometry came from (proves the snapshot
  independence). Exercised properly in R7 with the service.
- `Json` round-trips a `Point[]` / `BoundingBox` faithfully (structure preserved on read).

### E2E

- _None at R1_ (no user-facing surface yet) — arrives R5–R7.

---

## Definition of Done for R1

- [ ] `prisma/schema/parts.prisma` adds `DetectedPart` (cascade-child of `UploadedFile`, `Json`
      `polygon`/`boundingBox`, `DetectedEntityType`, `sourceEntityHandle`, `createdAt`,
      `(uploadedFileId, sourceEntityHandle)` index) + `ConfirmedPart` (cascade-child of `Project`,
      nullable `originDetectedHandle` **non-FK**, `Json` snapshot, `quantity`/`thickness`/`material`/
      `rotation`, timestamps, `(projectId, createdAt DESC)` index) + `DetectedEntityType` enum.
      _(Commit 1)_
- [ ] `UploadedFile.detectedParts` + `Project.confirmedParts` back-relations added. _(Commit 1)_
- [ ] `server/db` barrel re-exports the two models + enum (type-only, ADR-012). _(Commit 1)_
- [ ] `pnpm db:generate` run; generated client exports the new models + enum. _(Commit 1)_
- [ ] DXF parser library **evaluated** (coverage / TS / license / maintenance) + **pinned exact**;
      types available; **no import in `src/**` yet** (staged for R2); choice + version recorded in
      the parent doc. _(Commit 2)_
- [ ] `add_parts` migration generated + **applied to Neon** via `db:deploy`; `migrate status` up to
      date; both tables queryable (live `findMany({ take: 1 })`); live diff = no drift. _(Commit 3)_
- [ ] architecture-design §2 (two-table part entities) + §3 (`ParseService` / `ParsedDrawing`
      boundary) synced. _(Commit 3)_
- [ ] CI `migrate` job added — `main`+`push` only, `needs: verify`, `production` environment,
      `DIRECT_URL` env secret; skipped on PRs/non-`main`; `migrate deploy` idempotent; the
      manual→automatic policy change noted in architecture-design / `CONTRIBUTING.md`. _(Commit 4)_
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass.

**Status: R1 COMPLETE (2026-07-05) — all commits implemented; migration applied to Neon; uncommitted (user commits).**

> **Next:** R2 — the `DxfParser` port (library isolated behind it) + `$INSUNITS`→mm normalization
>
> - `StorageService.get` (the read method FT-030 deferred) + the typed parse-cap env
>   (`MAX_DXF_ENTITIES`, `MAX_ENTITY_VERTICES`, `DXF_CIRCLE_SEGMENTS`).
