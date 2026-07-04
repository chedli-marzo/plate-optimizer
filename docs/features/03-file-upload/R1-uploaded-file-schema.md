# FT-030 · R1 — `UploadedFile` Schema + Migration

**Parent:** [03-file-upload.md](03-file-upload.md) → Requirement R1
**Depends on:** FT-020 · R1 (the `Project` table + `cuid` id convention + the `DIRECT_URL`
migration wiring)
**Goal:** the first child of the `Project` aggregate — an `UploadedFile` model (metadata +
opaque storage key, `FileStatus` parse-lifecycle enum, `projectId` FK with cascade), the
generated client + `server/db` barrel updated, and the migration applied to Neon. Pure
data-layer; no storage/service/API/UI yet (those are R2–R6).

> **Branch:** `feat/ft-030-r1-uploaded-file-schema` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> This is the project's **fourth** migration (`init_auth`, `add_rate_limit`, `add_projects`,
> now `add_uploaded_files`) and **FT-030's first**. It reuses the migration wiring unchanged —
> pooled `DATABASE_URL` at runtime, unpooled `DIRECT_URL` for the CLI. No new env, no new
> dependency (the R2 storage SDK arrives in R2, not here).

---

## Design

- **cuid ids, matching `Project`.** `Project.id` is `String @default(cuid())` (FT-020 · R1),
  so `UploadedFile.id` is `String @default(cuid())` and `projectId` is `String` — the FK type
  lines up, no uuid/cuid mismatch. This **supersedes architecture-design §2**, which still
  shows `uuid` for this table; §2 is corrected in Commit 2 (docs follow the code — the id
  convention was settled at FT-020).
- **Parent FK with cascade.** `projectId → Project(id)`, `onDelete: Cascade`. Deleting a
  project removes its files (architecture §2 already specifies cascade for project children).
  This is the **only** relation `UploadedFile` introduces. Indexed via the composite below.
- **Authorization-ignorant by design.** Like `Project`, this schema records _which project_ a
  file belongs to; it decides _nothing_ about _who may act_. **Ownership is enforced in
  `UploadService`/`ProjectService` (R4), never in the schema or repository** — and note
  `UploadedFile` has **no `userId`**: ownership is transitive through `Project` (parent doc §
  Security Model). Restated in the model comment.
- **`status` is an explicit enum column**, default `UPLOADED`. Four states:
  `UPLOADED, PARSING, PARSED, FAILED`. **FT-030 only ever writes `UPLOADED`**; the
  `PARSING/PARSED/FAILED` transitions are FT-040's — the enum is reserved now so the schema is
  stable and FT-040 adds no migration for it (parent doc § Domain Model).
- **`storageKey` is `@unique`.** One row maps to exactly one immutable object; keys are
  server-generated and never reused (parent doc § Storage abstraction). A DB uniqueness
  constraint makes the "keys are immutable/unique" invariant a hard guarantee, not just a
  convention, and turns any accidental key collision into a loud error rather than a silent
  overwrite. `storageKey` is an opaque key, **never a URL**.
- **`originalName`** — the user's filename, **sanitized by the service before it reaches this
  column** (strip path separators/control chars, bound length — R3/R4). Stored for **display
  only**; never used to build a key or path.
- **`mimeType`** — the client-supplied content type, recorded as a **diagnostic hint only**.
  It is **never** the validation gate (gate = extension + size + content sniff, R3). Named as
  a hint in the model comment so it isn't mistaken for a trusted/validated value.
- **`sizeBytes Int`** — the validated byte length (Postgres `int4` is ample for the 25 MB cap;
  no `BigInt` needed for MVP file sizes).
- **`parseError String?`** — reserved for FT-040 to record a user-safe failure reason; stays
  `null` in FT-030. Included now so FT-040 needs no migration.
- **`createdAt`/`updatedAt`** for ordering + audit. The per-project file list orders newest-
  first on `createdAt`.
- **One composite index** sized for the only query FT-030 runs — the per-project list:
  `@@index([projectId, createdAt(sort: Desc)])`. Matches `WHERE projectId = ? ORDER BY
createdAt DESC`. No keyset pagination here (a project's file count is small and bounded by
  the 20-file cap — parent doc); a plain ordered index is right. More indexes only when a
  measured query justifies them.
- **New file, not `project.prisma`.** File models live in
  `prisma/schema/uploaded-file.prisma` (multi-file schema); the only edit to `project.prisma`
  is the back-relation `files UploadedFile[]`.
- **`server/db` barrel re-exports (ADR-012).** Add type-only re-exports so modules import
  `UploadedFile`/`FileStatus` from `@/server/db`, never from `@/generated/prisma` directly —
  mirrors how `Project`/`ProjectStatus` are exposed.
- **Migration path — deterministic.** Same as FT-020 · R1: generate the migration SQL with
  `prisma migrate diff` (no shadow DB needed), commit it for review, then apply with
  `pnpm db:deploy` (`migrate deploy` via `DIRECT_URL`). Use `migrate dev` only if a shadow DB
  is already configured.

---

## Commit 1 — `UploadedFile` model + `FileStatus` enum + client + barrel

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Create `prisma/schema/uploaded-file.prisma`:

   ```prisma
   // ─── Uploaded files (FT-030 · R1) ───────────────────────────────────────────
   // First child of the Project aggregate. Holds file METADATA + an opaque object key
   // only — never the bytes (those live in object storage, reached via StorageService,
   // R2). Ownership is transitive through Project and enforced in UploadService (R4),
   // NEVER here — this schema is authorization-ignorant (no userId column by design).
   // FT-030 only ever writes status=UPLOADED; PARSING/PARSED/FAILED are FT-040's.
   // See docs/features/03-file-upload/03-file-upload.md § Domain Model.

   enum FileStatus {
     UPLOADED
     PARSING
     PARSED
     FAILED
   }

   model UploadedFile {
     id           String     @id @default(cuid())
     projectId    String
     project      Project    @relation(fields: [projectId], references: [id], onDelete: Cascade)
     storageKey   String     @unique // opaque, server-generated, immutable; never a URL
     originalName String // sanitized by the service; display only
     mimeType     String // client-supplied hint, recorded for diagnostics — NEVER the gate
     sizeBytes    Int
     status       FileStatus @default(UPLOADED)
     parseError   String? // reserved for FT-040; null in FT-030
     createdAt    DateTime   @default(now())
     updatedAt    DateTime   @updatedAt

     @@index([projectId, createdAt(sort: Desc)])
   }
   ```

2. `prisma/schema/project.prisma` — add the back-relation on `Project` (the only edit):
   `files UploadedFile[]`.
3. `src/server/db/index.ts` — add the type-only re-exports (ADR-012):

   ```ts
   export type { FileStatus } from "@/generated/prisma/enums"
   export type { UploadedFile } from "@/generated/prisma/client"
   ```

4. `pnpm db:generate` so `@/generated/prisma` (and the barrel) expose `UploadedFile` +
   `FileStatus`.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass; the generated client exports `UploadedFile`
  and `FileStatus`, re-exported from `@/server/db`. No runtime code references the model yet,
  so the missing table doesn't break anything.

**Commit**

```
feat(uploads): add UploadedFile model and FileStatus enum
```

---

## Commit 2 — `add_uploaded_files` migration against Neon + architecture-design §2 sync

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Generate the migration for the new model (no shadow DB needed):
   `prisma migrate diff` from the last migration to the schema → write
   `prisma/migrations/<timestamp>_add_uploaded_files/migration.sql` (creates the `FileStatus`
   type, the `UploadedFile` table, the FK to `Project` with `ON DELETE CASCADE`, the unique
   index on `storageKey`, and the `(projectId, createdAt DESC)` index). Commit the generated
   `prisma/migrations/**`.
2. Apply to Neon: `pnpm db:deploy` (`migrate deploy` via `DIRECT_URL`). Confirm
   `prisma migrate status` → up to date and the `UploadedFile` table **exists and is
   queryable** — `prisma.uploadedFile.findMany({ take: 1 })` succeeds (assert queryability,
   not row count).
3. **Update `docs/architecture-design.md` §2** `UploadedFile` table: `id`/`projectId` →
   `cuid` (was `uuid`), add `createdAt`/`updatedAt` rows, mark `storageKey` unique, note
   `mimeType` is a recorded hint, confirm the `User 1—N Project 1—N UploadedFile` cascade
   wording. (Keep docs in sync — CLAUDE.md.)

> **⚠️ Same-DB reminder:** the runtime pooled `DATABASE_URL` and the migration `DIRECT_URL`
> must be the **same** Neon database, or the migration applies to one DB while the app reads
> another. Verify before/after applying.

**Verify**

- Migration applies cleanly on Neon; `migrate status` up to date; `UploadedFile` table
  reachable (live `findMany({ take: 1 })`). `/api/health` still `200`.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat(uploads): apply add_uploaded_files migration and sync schema docs
```

> **Apply-to-Neon is a live-DB action — do not run `db:deploy` without the user's go-ahead**
> (standing rule; the migration file itself is committed first for review).

---

## Edge Cases (schema-level)

- **Project deleted while files exist** → `onDelete: Cascade` removes the `UploadedFile` rows
  (no orphan rows, no FK violation). **Note:** cascade removes the DB rows, **not** the objects
  in storage — reconciling storage on project delete is an FT-040/GC concern, flagged in the
  parent doc, not solved by the schema.
- **Duplicate `storageKey`** → rejected by the `@unique` constraint (a collision is a
  server-side key-generation bug, surfaced loudly, never a silent overwrite).
- **Duplicate `originalName` in a project** → allowed (no unique constraint on name — keys are
  unique by `id`/`storageKey`, not by filename; parent doc Edge Cases).
- **Enum drift** → the four `FileStatus` states are fixed here; adding one later is additive.
  Renames are breaking — hence stable state names now.
- **`sizeBytes` overflow** → `int4` max (~2.1 GB) vastly exceeds the 25 MB cap; no `BigInt`.

---

## Test Requirements

Per the R-doc convention (Unit/Integration/E2E; heavy suites finalize in R7).

### Unit

- _None specific to R1_ — the schema has no runtime logic. Validators (R3) and `UploadService`
  (R4) are where unit tests land.

### Integration

- Generated client exposes `UploadedFile` + `FileStatus` (compiles, re-exported from
  `@/server/db`). A minimal `create`→`findUnique` round-trip runs against a **real migrated
  database** (needs a `Project` row first — FK). Integration tests that require a migrated DB
  run **only** where one is available; **unit tests / Prisma mocks do not substitute for schema
  verification** — a mock can't prove a migration ran.
- FK cascade: deleting a `Project` row removes its `UploadedFile` rows — a schema guarantee,
  verified against a real DB (exercised properly in R7 with the service).
- `storageKey` uniqueness: a second insert with the same key is rejected.

### E2E

- _None at R1_ (no user-facing surface yet) — arrives R5–R7.

---

## Definition of Done for R1

- [x] `prisma/schema/uploaded-file.prisma` adds `UploadedFile` + `FileStatus` (4 states,
      default `UPLOADED`); `projectId` FK to `Project` with `onDelete: Cascade`; `storageKey`
      `@unique`; `originalName`, `mimeType`, `sizeBytes`, `parseError?`, `createdAt`,
      `updatedAt`; `(projectId, createdAt DESC)` index. _(Commit 1)_
- [x] `Project.files` back-relation added in `project.prisma`. _(Commit 1)_
- [x] `server/db` barrel re-exports `UploadedFile` + `FileStatus` (type-only, ADR-012).
      _(Commit 1)_
- [x] `pnpm db:generate` run; generated client exports the new model + enum. _(Commit 1)_
- [x] `add_uploaded_files` migration generated (`prisma/migrations/20260704120000_add_uploaded_files/`) + **applied to Neon** via `db:deploy`; `migrate status` up to date; live diff = no drift
      (schema matches, incl. `UploadedFile`). _(Commit 2)_
- [x] architecture-design §2 `UploadedFile` table synced to `cuid`, timestamps, unique
      `storageKey`, MIME-as-hint, cascade; §2 preamble `uuid`→`cuid` corrected. _(Commit 2)_
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` (245), `format:check` pass.

**Status: R1 COMPLETE (2026-07-04) — C1 + C2 shipped, `add_uploaded_files` applied to Neon,
245 tests green, format clean. Uncommitted (pending user commits).**

> **Next:** R2 — `StorageService` interface (`put`/`delete`, immutable-key builder) + R2
> production driver + local/test driver + DI wiring.
