# FT-030 · R4 — `UploadService` + `UploadedFile` repository

**Parent:** [03-file-upload.md](03-file-upload.md) → Requirement R4
**Depends on:** R1 (`UploadedFile`), R2 (`StorageService`), R3 (validators + limits), FT-020 · R2
(`ProjectService` — ownership + `advanceStatus`)
**Goal:** the business layer that turns a batch of uploaded files into stored objects + persisted
`UploadedFile` rows — **validate → store → persist → advance** — with per-file **partial success**,
compensating cleanup, and the one-time `DRAFT → FILES_UPLOADED` advance. Consumes the R3 validators,
the R2 `StorageService`, and `ProjectService`; the route + UI (R5/R6) are thin adapters over it.

> **Branch:** `feat/ft-030-r4-upload-service` (off `develop`). Two commits: **C1** the repository
> (dumb data access), **C2** the service (orchestration) + error presentation + DI.

---

## Design

### Layering (unchanged from FT-020)

`Route/Action → UploadService → { UploadedFileRepository, StorageService, ProjectAccessPort }`. The
repository is **dumb + project-scoped** (no policy); the service owns orchestration and maps every
collaborator's `Result` to its own `UploadError`. Ownership is **not** re-checked in the repo — the
service resolves the parent project through the injected **project port** first (owner-scoped →
`NOT_FOUND` on foreign/missing), then all file queries are scoped by that `projectId`. (The port —
not a direct `ProjectService` import — is the boundary; see below.)

### `UploadedFileRepository` (C1) — curried on `Db`, returns `Result<_, DbError>`

Mirrors `ProjectRepository`: curried on `Db`, never throws across its boundary (`fromPrismaError`),
`delete` exposed as `remove` internally. **Project-scoped**, no ownership decision.

```ts
create(input: {
  id: string            // app-generated (see "File id" below) — supplied, not defaulted
  projectId: string
  storageKey: string
  originalName: string
  mimeType: string
  sizeBytes: number
}): Promise<Result<UploadedFile, DbError>>            // status defaults UPLOADED in the schema
findByProject(input: { projectId: string }): Promise<Result<UploadedFile[], DbError>>  // (createdAt DESC)
findById(input: { id: string; projectId: string }): Promise<Result<UploadedFile | null, DbError>>
delete(input: { id: string; projectId: string }): Promise<Result<number, DbError>>     // rows affected
setStatus(input: {                                    // reserved for FT-040; unused in FT-030
  id: string; projectId: string; status: FileStatus; parseError?: string | null
}): Promise<Result<number, DbError>>
```

`findByProject`/`findById`/`delete`/`setStatus` are scoped by `projectId` (a file from another
project is invisible / unaffected — `0` rows). `delete` returns rows-affected so the service maps
`0 → NOT_FOUND`, same non-enumerating trick as projects.

### File id — app-generated (cuid), shared by row + key

The storage key embeds the file id (`projects/<projectId>/uploads/<fileId>.dxf`, R2), and the key
must exist **before** the object is `put` (put-then-persist, so cleanup is well-defined). So the id
can't be the DB-assigned `@default(cuid())` — it must be known up front. The service takes an
injected **`newId: () => string`** (wired to `@paralleldrive/cuid2`'s `createId` in DI; stubbed in
tests) and uses it for **both** the explicit `UploadedFile.id` **and** the key's `fileId` — so a key
and its row share one identifier (traceable for orphan reconciliation / debugging).

> **Decision — app-generated cuid (not uuid).** File ids stay in the **cuid family**, consistent
> with every other id; generating them app-side just requires a generator, since Prisma's
> `@default(cuid())` only fires DB-side. Adds one small dependency — **`@paralleldrive/cuid2`**
> (`createId`) — the standard app-side cuid generator (Prisma exposes none). _Nuance:_ Prisma's
> `cuid()` is cuid **v1** and cuid2 is a newer shape, so file ids aren't byte-identical to project
> ids — but both are collision-resistant cuid-family strings (not uuids), and `UploadedFile.id` is
> never `z.cuid()`-validated (only `projectId` is), so nothing depends on the exact format. The
> `@default(cuid())` in the schema stays as a fallback for any non-service insert. _Rejected:_
> `crypto.randomUUID()` (needless format split) and a key token decoupled from `row.id` (a key you
> can't map back to its row is worse for a storage layer).

### `UploadService` (C2) — factory injecting the collaborators

```ts
export interface UploadInputFile {
  readonly filename: string
  readonly mimeType: string // client hint — stored as UploadedFile.mimeType, NOT the gate
  readonly bytes: Uint8Array
}
export interface UploadedItem {
  readonly id: string
  readonly name: string
  readonly sizeBytes: number
}
export interface RejectedItem {
  readonly name: string
  readonly reason: FileRejectionReason | "STORAGE"
}
export interface UploadBatchResult {
  readonly uploaded: UploadedItem[]
  readonly rejected: RejectedItem[]
}

export interface UploadService {
  upload(
    userId: string,
    projectId: string,
    files: UploadInputFile[],
  ): Promise<Result<UploadBatchResult, UploadError>>
  list(userId: string, projectId: string): Promise<Result<UploadedFile[], UploadError>>
  delete(userId: string, projectId: string, fileId: string): Promise<Result<void, UploadError>>
}

export function createUploadService(deps: {
  repo: UploadedFileRepository
  storage: StorageService
  projects: ProjectAccessPort // the capability uploads needs — NOT ProjectService (see below)
  newId: () => string // app-side cuid (createId); stubbed in tests
  limits: UploadLimits
}): UploadService
```

### Cross-module dependency — a local `ProjectAccessPort`, not `ProjectService`

`modules/uploads` **does not import `ProjectService` from `modules/projects`** — the layer-boundary
ESLint rule (`boundaries/dependencies`, ADR-012) forbids module-to-module imports. Instead the
upload service depends on a **narrow port declared in `modules/uploads`** — the capability it needs,
nothing more:

```ts
// modules/uploads/services/upload.service.ts
export interface ProjectAccessPort {
  get(userId: string, id: string): Promise<Result<{ status: ProjectStatus }, { code: string }>>
  advanceStatus(
    userId: string,
    id: string,
    to: ProjectStatus,
  ): Promise<Result<void, { code: string }>>
}
```

The concrete `ProjectService` **satisfies this structurally**, so `server/di.ts` injects it directly
with no adapter (`projects: projectService`), and typecheck proves the match. This is a **design
improvement over the original `Pick<ProjectService, …>` sketch**, not just an implementation detail:

- **No cross-module import** — `modules/uploads` doesn't know `ProjectService` (or even
  `modules/projects`) exists; it only imports `ProjectStatus` from `@/server/db`.
- **Dependency inversion** — uploads declares the capability it requires; the wiring supplies
  something that fits. The `{ code: string }` error shape (read only for `"NOT_FOUND"`) avoids
  importing `ProjectError` too.
- **Simpler tests** — the suite mocks `ProjectAccessPort` directly, no `ProjectService` stand-in.

> **Persistence failures are per-file, not request failures — unlike FT-020.** In `ProjectService`
> a repo `DbError` becomes `err(INTERNAL)` and aborts the operation. Here a `repo.create` failure for
> one file is a **per-file** `rejected: "STORAGE"`; the batch continues. That's deliberate: batch
> partial success is an explicit business requirement (parent doc), so one file's DB hiccup must not
> sink the others. Whole-request `INTERNAL` is reserved for failures that aren't attributable to a
> single file (e.g. a `list`/`delete` DB error, or the initial project lookup).

**`upload` pipeline:**

1. **Owner-check the project once** — `projects.get(userId, projectId)`. `NOT_FOUND` → `err(NOT_FOUND)`
   for the whole request, before any file is touched. Keep the returned `project.status` for step 5.
2. **Batch gate** — `validateFileCount(files.length, limits)`: `NO_FILES` / `TOO_MANY_FILES` →
   `err(<that code>)` (whole request; never a silent truncation).
3. **Per file, independently, in request order** (option A — parent doc):
   - `validateUploadFile({ filename, bytes }, limits)` — on reject, push `{ name: sanitizedName, reason }`.
   - else `id = newId()`, `key = buildStorageKey({ projectId, fileId: id })`,
     `storage.put(key, bytes, DXF_CONTENT_TYPE)` — the object Content-Type is a **named constant**
     (`DXF_CONTENT_TYPE = "application/dxf"`, exported from the validators module which owns DXF
     specifics), the validated type — **not** the untrusted client hint (recorded only in the
     `mimeType` column). A future format adds a case here, not a scattered literal.
   - on `put` error → push `{ name, reason: "STORAGE" }` (others in the batch unaffected).
   - else `repo.create({ id, projectId, storageKey: key, originalName: sanitizedName, mimeType, sizeBytes: bytes.byteLength })`.
     On DB error → **compensating `storage.delete(key)`** (best-effort: a failed cleanup is
     `logger.error`-logged per ADR-013, leaves at most a rare orphan object, never a dangling row),
     then push `{ name, reason: "STORAGE" }`.
   - else push `{ id, name: sanitizedName, sizeBytes }` to `uploaded`.
   - **Results preserve request order.**
4. Return `ok({ uploaded, rejected })` for any valid request — **even if every file was rejected**
   (the transport decides `201` vs `400` from `uploaded.length`; R5). The service's `ok` means
   _the request was well-formed and processed_ (project found, count within bounds); per-file
   outcomes — including "all rejected" — are **data**, not a request error. This is precisely what
   lets the transport keep **one** body shape (`{ uploaded, rejected }`) regardless of outcome (the
   locked consistent-shape decision). _Aesthetic caveat:_ yes, an `ok` service result can become an
   HTTP 400; the alternative (`err(NO_VALID_FILES)`) was rejected because it would force a different
   body shape for the all-rejected case, breaking that decision and losing the per-file reasons.
5. **Advance once** — if `uploaded.length > 0` **and** `project.status === "DRAFT"`,
   `projects.advanceStatus(userId, projectId, "FILES_UPLOADED")`. Skipped for any later status
   (idempotency constraint — parent doc). An `advanceStatus` failure (e.g. a concurrent status change)
   is **logged, not fatal** — the files are already stored; the request still succeeds.

**`delete` pipeline:** owner-check project (`NOT_FOUND`), `repo.findById({ id, projectId })`
(`null → NOT_FOUND`) — **any status is deletable**, then `repo.delete` (`0 → NOT_FOUND`), then
best-effort `storage.delete(row.storageKey)` (a failed object delete is `logger.error`-logged, not
surfaced — the row is already gone).

> **Decision (reversed) — delete is state-agnostic.** An earlier round scoped delete to `UPLOADED`
> only. Reversed: **a file may be deleted in any status** (`UPLOADED`/`PARSING`/`PARSED`/`FAILED`) —
> storage shouldn't care about parse state, and gating it here just pushes complexity around. The
> cost is a **contract on FT-040: its parser must tolerate a row/object disappearing mid-parse**
> (treat a vanished `UploadedFile` as a cancelled job, not a crash). Documented here and in the
> parent doc so FT-040 builds to it. This removes `INVALID_LIFECYCLE` from `UploadError` entirely.

**`list` pipeline:** owner-check project, `repo.findByProject`.

### `UploadError` + presentation

```ts
export type UploadErrorCode = "NOT_FOUND" | "NO_FILES" | "TOO_MANY_FILES" | "INTERNAL"
export interface UploadError {
  readonly code: UploadErrorCode
  readonly cause?: unknown
}
```

`map-upload-error.ts` — `uploadErrorPresentation satisfies Record<UploadErrorCode, { status; key }>`
(mirrors `projectErrorPresentation`; routes read `.status`, actions/UI read `.key`):

| code             | status | key                   |
| ---------------- | ------ | --------------------- |
| `NOT_FOUND`      | 404    | `errors.notFound`     |
| `NO_FILES`       | 400    | `errors.noFiles`      |
| `TOO_MANY_FILES` | 400    | `errors.tooManyFiles` |
| `INTERNAL`       | 500    | `errors.generic`      |

> **Refinement of the parent doc's `UploadError` list.** The parent doc listed `VALIDATION` and
> `STORAGE` as service codes. Refined: per-file failures (extension/size/content **and** a storage
> `put` failure) live in `rejected[]` as a **per-file reason**, never as a whole-request `UploadError`
> — so `STORAGE` is not a top-level code; the count failures get **distinct** `NO_FILES` /
> `TOO_MANY_FILES` codes (better messages than a generic `VALIDATION`); and `INVALID_LIFECYCLE` is
> gone (delete is state-agnostic — see above). Parent doc's Edge Cases table is updated in this R.

`DbError` collapses to `INTERNAL` (infra) exactly as `ProjectService` does; a `ProjectError` from the
`projects` collaborator maps `NOT_FOUND → NOT_FOUND`, everything else → `INTERNAL`.

### Not transactional

Each file is an independent `put + create`; partial success is the whole point, so there is **no**
multi-row transaction. The status advance is a separate, non-fatal call. (Contrast FT-020's
multi-repo flows — none here.)

---

## Commit 1 — `UploadedFile` repository + unit tests

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/modules/uploads/repositories/uploaded-file.repository.ts` — the curried functions +
   `UploadedFileRepository` port + `bindUploadedFileRepository(db)` (mirrors `project.repository.ts`).
2. Unit tests with a **mock `Db`** (a fake `uploadedFile` delegate) — assert each method issues the
   scoped query and maps a thrown Prisma error to `DbError` (real-Postgres integration deferred to
   R7, as FT-020).

**Verify** `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.

**Commit** `feat(uploads): add UploadedFile repository`

---

## Commit 2 — `UploadService` + error presentation + DI wiring + unit tests

**Time:** 1 day · **Complexity:** 3/5

**Steps**

1. `src/modules/uploads/services/upload.service.ts` — `createUploadService`, `UploadError`, the
   input/result types, and the `upload` / `list` / `delete` pipelines above.
2. `src/modules/uploads/map-upload-error.ts` — `uploadErrorPresentation` (`satisfies Record<…>`).
3. `pnpm add @paralleldrive/cuid2`, then `src/server/di.ts` — wire `uploadService` with
   `bindUploadedFileRepository(prisma)`, `storageService`, `projectService`, `newId: createId`, and
   `limits: { maxBytes: env.MAX_UPLOAD_BYTES, maxFiles: env.MAX_UPLOAD_FILES }` (R3 limits wired from
   env **here**, at the call site).
4. Unit tests (the load-bearing suite) with mocked `repo` + `storage` + `projects` (+ stubbed
   `newId`/`now`) — see Test Requirements.

**Verify** `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`, `pnpm build`.

**Commit** `feat(uploads): add UploadService, error presentation, and DI wiring`

---

## Edge Cases

- **Foreign / missing project** (upload/list/delete) → `NOT_FOUND`, identical to missing (no leak).
- **Empty batch / over `maxFiles`** → `NO_FILES` / `TOO_MANY_FILES` (whole request; no truncation).
- **Mixed valid + invalid batch** → `ok`; valid in `uploaded`, invalid in `rejected` (per-file
  reason), **request order preserved**.
- **`storage.put` fails for one file** → that file `rejected: "STORAGE"`; the rest proceed.
- **DB `create` fails after `put`** → compensating `storage.delete` (best-effort); file
  `rejected: "STORAGE"`; **no dangling row**. A failed compensating delete is logged (rare orphan).
- **Every file rejected** → `ok({ uploaded: [], rejected: [...] })`; the transport returns 400.
- **First upload to a `DRAFT` project** (≥1 landed) → advances to `FILES_UPLOADED` once.
- **Upload to a non-`DRAFT` project** → files land, status untouched, no error.
- **`advanceStatus` fails** (concurrent transition) → logged; the upload still succeeds.
- **Delete a file in any status** (`UPLOADED`/`PARSING`/`PARSED`/`FAILED`) → allowed; FT-040 must
  tolerate a row/object vanishing mid-parse (documented contract).
- **Delete: object gone but row present (or vice-versa)** → row delete is authoritative; a
  best-effort object delete failure is logged, not surfaced (idempotent — R2).

---

## Test Requirements

### Unit (Vitest) — the load-bearing suite

**Repository (mock `Db`):** each method issues the project-scoped query with the right args;
`create` passes the explicit `id`; a thrown Prisma error → `DbError` via `fromPrismaError`.

**Service (mock `repo` + `storage` + `projects`, stubbed `newId`/`now`):**

- `upload` — foreign project → `NOT_FOUND`, **nothing stored** (no `put`, no `create`).
- count `0` → `NO_FILES`; count `> maxFiles` → `TOO_MANY_FILES`; no `put`/`create`.
- **mixed batch** (2 valid + 1 invalid) → `ok`, `uploaded.length === 2`, one `rejected` with its
  reason, **order preserved**; `put`+`create` called per valid file with the built key + explicit id.
- `storage.put` rejects for one file → that file `rejected: "STORAGE"`, others unaffected.
- `repo.create` rejects after `put` → compensating `storage.delete(key)` called; file
  `rejected: "STORAGE"`; a **failing** compensating delete is swallowed+logged (still rejected).
- advance: DRAFT + ≥1 landed → `advanceStatus(userId, projectId, "FILES_UPLOADED")` called **once**;
  non-DRAFT → **not** called; all-rejected → **not** called; `advanceStatus` error → upload still `ok`.
- `delete` — a file in **any** status → `repo.delete` + best-effort `storage.delete(storageKey)`
  (a `PARSED` file deletes the same as an `UPLOADED` one); foreign file/project → `NOT_FOUND`;
  `repo.delete` returning `0` → `NOT_FOUND`; a failing best-effort `storage.delete` still returns `ok`.
- `list` — foreign project → `NOT_FOUND`; ok → the repo's files.

**Presentation:** `uploadErrorPresentation` covers every `UploadErrorCode` (compile-time `satisfies`);
a spot-check that `NOT_FOUND → 404` and `TOO_MANY_FILES → 400`.

### Integration

- **Deferred (documented):** real-Postgres repository (scoped queries, cascade) + real-R2 storage —
  no DB/bucket harness in FT-030 (parent doc "Deferred").

### E2E

- _None at R4._

---

## Definition of Done for R4

- [x] `UploadedFileRepository` (curried, project-scoped, `Result`-returning) + `bindUploadedFileRepository`. _(C1)_
- [x] `UploadService` (`upload`/`list`/`delete`) with the validate→store→persist→advance pipeline,
      partial success, order preservation, compensating best-effort cleanup (`logger.error`),
      advance-once-if-`DRAFT`, **state-agnostic delete**; never throws across its boundary. _(C2)_
- [x] File id app-generated via `@paralleldrive/cuid2` `createId` (`newId` injected) and shared by
      row + storage key; object Content-Type is the `DXF_CONTENT_TYPE` const, `mimeType` column is
      the client hint. _(C2)_
- [x] `UploadError` (`NOT_FOUND`/`NO_FILES`/`TOO_MANY_FILES`/`INTERNAL`) + `uploadErrorPresentation`
      (`satisfies Record<…>`, non-enumerating). _(C2)_
- [x] `server/di.ts` wires `uploadService` (repo + storage + projects + `newId` + env limits); no
      unused `now` dep. _(C2)_
- [x] Load-bearing unit suite: repo (8) + service (18) + presentation (2) per Test Requirements.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` (310) pass.

**Status: R4 COMPLETE (2026-07-04) — C1 (repository) + C2 (service + presentation + DI) shipped.
`@paralleldrive/cuid2` added. 310 tests green (+28 for R4), build + format clean. `ProjectService`
consumed via a local `ProjectAccessPort` (no cross-module import). Uncommitted.**

> **Impl note:** a nested `beforeEach` setting the `repo.create` mock raced with the outer
> reassignment of the mock objects; folded the default `create` impl into the outer `beforeEach`.

> **Next:** R5 — `POST`/`GET /api/uploads` route + Server Action adapter (multipart parse, the
> consistent `{ uploaded, rejected }` body, `201`/`400`/`401`/`404`).
