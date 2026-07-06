# FT-040 · R4 — `ParseService` + Repositories + DI (orchestration)

**Parent:** [04-dxf-parsing.md](04-dxf-parsing.md) → Requirement R4
**Depends on:** R1 (`DetectedPart`/`ConfirmedPart` tables), R2 (`DxfParser` port + `StorageService.get`

- parse-cap env), R3 (`detectParts` + `bySourceEntityHandle` + the geometry/`ParsedDrawing` contract),
  FT-030 (`UploadedFile`, the reserved `setStatus`, `FileStatus`), FT-020 (`ProjectService`
  ownership + `advanceStatus`)
  **Goal:** the **impure workflow layer** — two repositories (the only code that writes part rows), the
  `ParseService` that orchestrates **read → parse → detect → persist** (and confirm/edit/delete/list),
  and the DI wiring. This is where the pure pieces (R2 parser, R3 detector) get composed with I/O,
  ownership, the status machine, and a transaction. **No transport, no UI** (routes/actions are R5,
  review UI R6).

> **Branch:** `feat/ft-040-r4-parse-service-and-repositories` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> One small migration (pin `DetectedPart.sourceEntityHandle` to `COLLATE "C"` for deterministic,
> collation-independent ordering — see § Ordering), no new dependency, no env change (R2 shipped the
> caps). Plus a new cross-module seam on the uploads repo (a conditional parse-lock + an unscoped
> read), the two part repositories, the service, its validators + error presentation, and the DI
> wiring.

---

## Design

### Pipeline — where R4 sits

```text
                          ┌──────────────────────── ParseService.parse (R4) ────────────────────────┐
POST intent ─▶ userId ──▶ │ owner-check file's project → ACQUIRE LOCK (→PARSING) → StorageService.get │
                          │ → DxfParser.parse (R2, pure) → detectParts (R3, pure) → PERSIST (atomic)  │
                          └──────────────────────────────────────────────────────────────────────────┘
                              │ success: replace DetectedParts + status PARSED (ONE txn)  │ error: status FAILED + parseError
                              ▼                                                            ▼
                          DetectedPartRepository (the ONLY part-writer)              UploadedFile.setStatus (uploads seam)

confirm ─▶ owner-check project → copy geometry from stored DetectedPart → ConfirmedPart (+ advance PARTS_READY on first)
```

R4 is **all impure orchestration**. The algorithms are already done and pure (R2/R3); R4 adds
storage/DB I/O, ownership, the status transitions, and the transaction — and nothing else. It contains
**no geometry logic** (parent invariant: `ParseService` is algorithm-free).

### 1. Repositories — the only part-writers (`modules/parts/repositories`)

Both curried on `Db` (`fn(db)(input)`) exactly like `uploaded-file.repository.ts`, so the same
function runs against the Prisma singleton **or** a transaction client — no duplicated "transactional"
variants. Each maps Prisma failures to `DbError` via `fromPrismaError`; **never throws across its
boundary**. Neither knows anything about ownership (that's the service).

**The Json ↔ value-object boundary (flag).** `polygon`/`boundingBox` are Prisma `Json`. The repository
is the **only** place that casts between the stored `Json` and the R3 domain types (`Polygon`,
`BoundingBox`) — the parent's "re-typed at the repository boundary (R4)". Reads return a **domain-typed
view** (`polygon: Polygon`), never the raw Prisma `JsonValue`, so the service/UI never touch `Json`.
**No deep runtime re-validation on read** — the data was written by _this_ code from a validated
`DetectedPartCandidate`, so a structural cast is the honest cost; deep re-parsing every row would be
YAGNI defensiveness against our own writer. _(Flagged as a deliberate trust boundary; if we ever accept
externally-authored geometry Json, add a Zod parse here.)_

```ts
// The read contract — persistence-shaped views (ids + timestamps), geometry already typed.
export interface DetectedPartView {
  readonly id: string
  readonly uploadedFileId: string
  readonly polygon: Polygon
  readonly boundingBox: BoundingBox
  readonly sourceEntityType: DetectedEntityKind
  readonly sourceEntityHandle: string
  readonly createdAt: Date
}
export interface ConfirmedPartView {
  readonly id: string
  readonly projectId: string
  readonly originDetectedHandle: string | null
  readonly polygon: Polygon
  readonly boundingBox: BoundingBox
  readonly quantity: number
  readonly thickness: number
  readonly material: string
  readonly rotation: number
  readonly createdAt: Date
  readonly updatedAt: Date
}

export interface DetectedPartRepository {
  // Reads (bound to the singleton). listByFile returns SQL COLLATE "C" order (see § Ordering).
  listByFile(input: { uploadedFileId: string }): Promise<Result<DetectedPartView[], DbError>>
  findByIdInProject(input: {
    id: string
    projectId: string
  }): Promise<Result<DetectedPartView | null, DbError>>
  // Writes (run inside the parse transaction).
  deleteByFile(input: { uploadedFileId: string }): Promise<Result<number, DbError>>
  createMany(input: {
    uploadedFileId: string
    parts: readonly DetectedPartCandidate[]
  }): Promise<Result<number, DbError>>
}

export interface ConfirmedPartRepository {
  create(input: {
    projectId: string
    originDetectedHandle: string | null
    polygon: Polygon
    boundingBox: BoundingBox
    quantity: number
    thickness: number
    material: string
    rotation: number
  }): Promise<Result<ConfirmedPartView, DbError>>
  listByProject(input: { projectId: string }): Promise<Result<ConfirmedPartView[], DbError>>
  countByProject(input: { projectId: string }): Promise<Result<number, DbError>>
  findByIdInProject(input: {
    id: string
    projectId: string
  }): Promise<Result<ConfirmedPartView | null, DbError>>
  update(input: {
    id: string
    projectId: string
    data: { quantity: number; thickness: number; material: string; rotation: number }
  }): Promise<Result<number, DbError>>
  delete(input: { id: string; projectId: string }): Promise<Result<number, DbError>>
}
```

- **No app-generated id.** Both tables carry `@default(cuid())` (R1), and no storage key embeds the id
  (unlike `UploadedFile`), so `createMany`/`create` let Prisma assign `id`/`createdAt` — no `newId`
  dependency (a simplification vs `UploadService`). Flagged so the missing `newId` isn't read as an
  omission.
- **`createMany` maps candidates → rows internally** (the row shape + the `Json` cast + the
  `DetectedEntityKind → DetectedEntityType` pass-through live in the repo, keeping DI pure glue).
- **`findByIdInProject` on detected parts joins through the file** — `where: { id, uploadedFile: {
projectId } }` — because `DetectedPart` has no `projectId` column (it's file-scoped). `ConfirmedPart`
  has `projectId`, so its scope is direct.

**Ordering — SQL is authoritative (revises the R3 lock; flag).** `listByFile` uses a **SQL
`ORDER BY sourceEntityHandle ASC`** on a column pinned to **`COLLATE "C"`** (a small migration, C1) —
**not** an in-process sort. This makes the database the **single source of truth** for the persisted
order: any read (this repo, a future `findMany`, an ad-hoc query) gets the same deterministic byte
order, so there is never a second ordering to drift from. `COLLATE "C"` removes the Postgres
locale-collation risk once, at the column — the concern R3 raised, now solved at the SQL layer instead
of in TS.

> **Why this reverses the R3 decision.** R3 locked "app-side comparator, reused by R4" to keep the
> pure detector and the DB read in lockstep. But R4 returns **persisted views** (decision #5), so the
> UI's order comes from the DB, not the pure output — the DB is the natural owner. The pure
> `detectParts` **keeps** its `bySourceEntityHandle` sort, now scoped to its _own_ determinism
> (snapshot tests / version-diffing); it is **not** imported by the repo. The two orders **coincide**
> — DXF handles are ASCII hex, and for ASCII, JS UTF-16 code-unit order **==** `COLLATE "C"` byte
> order — so nothing diverges; SQL simply owns the persisted read. _(Chose a column collation over a
> per-query `$queryRaw … COLLATE "C"`: the column fix is global + index-friendly, so a later
> `findMany({ orderBy })` can't silently reintroduce a locale order.)_

`listByProject` (confirmed) orders by `createdAt DESC` (SQL — matches the R1
`@@index([projectId, createdAt DESC])`); confirmed parts are user-created over time, so recency order
is correct and collation-free (a timestamp, not a string).

### 2. Uploads seam — the parse lock + the unscoped read (`modules/uploads`)

`ParseService` (in `modules/parts`) must **not** import `modules/uploads` (ADR-012). It reaches the
`uploadedFile` table only through **structural ports** DI satisfies (the `ProjectAccessPort` pattern).
Two new curried functions on the **uploaded-file repository** (uploads owns that table's SQL):

```ts
// Unscoped-by-project read — parse has only a fileId; we don't know the project yet. Safe: the
// service checks project ownership immediately after, and BOTH missing and foreign collapse to
// NOT_FOUND (no existence leak). Returns just what parse needs.
// AS BUILT: named `findByIdUnscoped` — the repo already has a project-scoped `findById({id, projectId})`
// (FT-030), so the unscoped variant needs a distinct, self-describing name (a collision fix + a signal).
findByIdUnscoped(input: { id: string }): Promise<Result<{ id: string; projectId: string; storageKey: string; status: FileStatus } | null, DbError>>

// The parse LOCK — an atomic compare-and-set, not read-then-write (race-free "one parse per file").
// Conditional transition: UPLOADED | PARSED | FAILED → PARSING. Returns rows affected: 1 = acquired,
// 0 = the row wasn't in a lockable state (it was already PARSING → the caller maps to ALREADY_PARSING).
acquireParseLock(input: { id: string; projectId: string }): Promise<Result<number, DbError>>
//   updateMany({ where: { id, projectId, status: { in: [UPLOADED, PARSED, FAILED] } },
//               data: { status: PARSING, parseError: null } })
```

- **The transition rule (`{UPLOADED,PARSED,FAILED} → PARSING`) lives as the `where` clause** — it must
  be atomic in SQL to be a real lock, so encoding it as a read-then-check would reintroduce the race.
  A pure `canStartParse(status)` mirror in `modules/parts` is **not** added (YAGNI — the SQL condition
  is the single authority; a mirror would be a second place to drift). Flagged.
- **Re-entrant by design** (parent § Domain Model): `FileStatus` is _not_ forward-only — `PARSED`/
  `FAILED → PARSING` is a legal re-parse, which is why the lock's `where` lists all three lockable
  states. Contrast `Project.status` (forward-only via `canTransition`).
- **`setStatus` already exists** (FT-030 reserved it) — reused unchanged for the `PARSED`/`FAILED`
  writes. R4 only adds `findById` + `acquireParseLock` to the repo + its port.

### 3. `ParseService` — the workflow owner (`modules/parts/services`)

Factory `createParseService(deps)`, framework-independent, unit-tested with fakes (never imports
`@/server/di`). Mirrors `UploadService`: owner-checks through a `ProjectAccessPort`, maps every
`DbError`/`ParseError` immediately to a `PartError`, returns `Result`.

```ts
export type PartErrorCode =
  | "NOT_FOUND" // missing == foreign file/project/part (non-enumerating)
  | "ALREADY_PARSING" // the file is mid-parse — one parse at a time
  | "PARSE_FAILED" // wraps ParseError UNREADABLE / PARSER_ERROR
  | "TOO_COMPLEX" // wraps ParseError TOO_COMPLEX (a cap trip)
  | "INVALID_FIELDS" // confirm/edit scalar fields failed validation
  | "INTERNAL" // any DbError/infra fault (cause logged, never surfaced)

export interface PartError {
  readonly code: PartErrorCode
  readonly cause?: unknown
}
```

**`parse(userId, fileId)` — the workflow:**

1. **Resolve + owner-check.** `files.findById(fileId)` → `null` ⇒ `NOT_FOUND`. Then
   `projects.get(userId, file.projectId)` → not ok ⇒ `NOT_FOUND` (foreign/missing project). Both
   failure modes are `NOT_FOUND` — no leak.
2. **Fast-path contention.** If `file.status === "PARSING"` ⇒ `ALREADY_PARSING` (cheap reject before
   any write).
3. **Acquire the lock.** `files.acquireParseLock({ id, projectId })` → `0` rows ⇒ `ALREADY_PARSING`
   (lost the race). `1` ⇒ locked (status now `PARSING`).
4. **Read bytes.** `storage.get(file.storageKey)` → **`NOT_FOUND`** (object gone though row exists — a
   data fault, logged) ⇒ `markFailed(UNREADABLE)` + `PARSE_FAILED` (never a silent empty parse). **Any
   other storage error** (infra: `READ_FAILED`/`SERVICE_UNAVAILABLE`/`UNKNOWN`) ⇒ `INTERNAL` and the
   file is **left `PARSING`** — a transient backend blip must not terminally `FAILED` the file; this is
   the documented stuck-lock deferral (no lock TTL in the sync MVP). _(As built: only parse-domain
   failures write `FAILED`; infra failures do not.)_
5. **Parse (pure, R2).** `dxfParser.parse(bytes)` → `ParseError` ⇒ map (`UNREADABLE`/`PARSER_ERROR` →
   `PARSE_FAILED`, `TOO_COMPLEX` → `TOO_COMPLEX`), `markFailed(<code>)`, return the mapped error.
6. **Detect (pure, R3).** `detect(rawGeometry)` → `ParsedDrawing` (total — never throws; **zero parts is
   a success**). _(As built: the detector is injected **pre-configured with `circleSegments`** —
   `detect: (geometry) => ParsedDrawing` — so the service never reads env; DI closes over
   `DXF_CIRCLE_SEGMENTS`.)_
7. **Persist atomically** (see § persist) — replace the file's `DetectedPart`s + set `PARSED` + clear
   `parseError`, in **one transaction**.
8. **Return** `{ detected: DetectedPartView[]; warnings: ParseWarning[] }` — the **persisted views**
   (re-read via `listByFile` after commit, so they carry `id`s the review UI needs to confirm) plus the
   **transient** warnings (never persisted; ride the response only).

> **Refinement — return persisted views, not the raw `ParsedDrawing` (flag).** The parent said parse
> "returns the `ParsedDrawing`". A `DetectedPartCandidate` has **no `id`**, but the review UI confirms a
> part **by id**. So the service returns `DetectedPartView[]` (with ids, freshly read back in locked
> order) + the transient `warnings[]` — the parent's intent (parts + warnings) served in the shape the
> transport actually needs. The pure `ParsedDrawing` stays the detector's internal output. C5 records
> the one-liner in the parent doc: **"`ParseService` persists the `ParsedDrawing`, then returns the
> persisted representation (`DetectedPartView[]`) + transient warnings"** — removing any ambiguity.

**The persist step — one cross-module transaction (THE key decision, flag).** Success must replace the
detected set **and** flip the status together, or neither — no half-written state (parent invariant).
That transaction spans **two tables owned by two modules** (`DetectedPart` in parts, `UploadedFile` in
uploads). `ParseService` owns the transaction (parent: "owns … the transaction"); boundaries are held
by injecting **curried writers** DI assembles from each module:

```ts
await withTransaction(async (tx) => {
  // withTransaction is INJECTED (testable)
  const detected = bindDetected(tx) // parts' repo bound to the tx client
  await detected.deleteByFile({ uploadedFileId }) // wipe the old detected set
  await detected.createMany({ uploadedFileId, parts })
  return bindFileStatus(tx)({ id: uploadedFileId, projectId, status: "PARSED", parseError: null })
}) // any throw → Prisma rolls back the whole txn
```

- `bindDetected: (db: Db) => DetectedPartRepository` and `bindFileStatus: (db: Db) => FileStatusWriter`
  are injected. DI wires `bindDetected` to `bindDetectedPartRepository` (parts) and `bindFileStatus` to
  uploads' curried `setStatus` — the **composition root is the only place that knows both concrete
  modules**, exactly where cross-module wiring belongs. `modules/parts` sees only the two structural
  binder types + `Db` (the sanctioned `@/server/db` seam).
- **Alternative considered — an opaque `persistParse(input)` port** that hides the transaction inside
  DI. Rejected as the default: it moves the tx _out_ of `ParseService`, contradicting the locked
  "ParseService owns the transaction", and makes the atomic boundary invisible at the workflow. The
  injected-`withTransaction` + binders keeps the tx **visible and owned** by the service while still
  respecting module boundaries. **(Recommendation: injected `withTransaction` + binders.)**
- **Rule — repositories never start their own transaction.** Every repository function is a _single_
  data-access call, curried on `Db`, and composes into a caller-owned `withTransaction`. No repository
  ever calls `$transaction` internally. This keeps the transaction boundary owned by exactly one layer
  (the workflow service) and prevents nested-transaction confusion when a repo method is later reused
  inside another service's transaction. Documented here as a standing invariant, not just an R4 detail.
- **Failure write is a single-table write** (`UploadedFile` only) → no transaction: on a parse/read
  error, `files.setStatus({ id, projectId, status: "FAILED", parseError: <code> })` (bound, standalone).
  `parseError` stores the **code** (`UNREADABLE`/`TOO_COMPLEX`/`PARSER_ERROR`) — a user-safe token the
  UI maps to an i18n string (never the raw `cause`).

**`confirm` / edit / delete / list:**

- **`confirmPart(userId, projectId, detectedPartId, fields)`** — `projects.get` owner-check →
  `detected.findByIdInProject({ id: detectedPartId, projectId })` (`null` ⇒ `NOT_FOUND`) →
  **validate `fields`** (`INVALID_FIELDS` on failure) → `confirmed.create` copying `polygon`/
  `boundingBox` **server-side from the stored `DetectedPart`** (client never sends geometry) +
  `originDetectedHandle = detected.sourceEntityHandle`. **First confirm advances the project:** if
  `confirmed.countByProject === 0` before create and the project is `FILES_UPLOADED`, call
  `projects.advanceStatus(userId, projectId, "PARTS_READY")` **best-effort** (logged, non-fatal — the
  `UploadService.upload` precedent: the part is already saved; a lost advance self-heals on the next
  confirm). **The advance is best-effort and retryable** — a doc comment states this explicitly so a
  future contributor never assumes it is transactional with the create. _(Flag: confirm is **not**
  wrapped in a tx with the advance — the advance is idempotent and cosmetic-if-lost, matching the
  existing non-fatal-advance pattern. Alternative — a confirm+advance tx — rejected as heavier than the
  failure mode warrants.)_
- **`updateConfirmedPart(userId, projectId, id, fields)`** — owner-check → validate fields →
  `confirmed.update` (`0` rows ⇒ `NOT_FOUND`). Geometry is never editable.
- **`deleteConfirmedPart(userId, projectId, id)`** — owner-check → `confirmed.delete` (`0` ⇒
  `NOT_FOUND`).
- **`listDetected(userId, fileId)`** — resolve file + owner-check its project → `detected.listByFile`
  (locked order). **`listConfirmed(userId, projectId)`** — owner-check → `confirmed.listByProject`.

### 4. Validators — confirm/edit scalar fields (`modules/parts/validators`)

Zod, matching the module-validator pattern (`modules/uploads/validators`). The **service** validates
these fields (→ `INVALID_FIELDS`) so the rule has one home; R5 reuses the same schema at the transport
edge (defense in depth) and additionally validates the cuid identifiers.

```ts
const confirmPartFieldsSchema = z.object({
  quantity: z.coerce.number().int().min(1),
  thickness: z.coerce.number().positive().finite(), // mm, > 0
  material: z.string().trim().min(1).max(64), // TEXT, length-bounded (allowlist deferred → FT-080)
  rotation: z.coerce.number().min(0).lt(360), // clockwise degrees, [0, 360)
})
```

_(Flag — `material` is length-bounded only, not an allowlist: the parent's R5 note said
"allowlist/length", but there is no material catalog until FT-080, so an allowlist would be inventing a
business rule. Length-bound now; it becomes an FK/enum check when FT-080 lands. Flagged as a conscious
narrowing of the parent note.)_

### 5. Error presentation + DI

- **`map-part-error.ts`** — `partErrorPresentation`, `satisfies Record<PartErrorCode, { status; key }>`
  (non-enumerating, the FT-020/030 pattern; the single source both transports read in R5):

  | code              | status | key                     | note                             |
  | ----------------- | ------ | ----------------------- | -------------------------------- |
  | `NOT_FOUND`       | 404    | `errors.notFound`       | missing == foreign               |
  | `ALREADY_PARSING` | 409    | `errors.alreadyParsing` | one parse per file               |
  | `PARSE_FAILED`    | 422    | `errors.parseFailed`    | unreadable / adapter fault       |
  | `TOO_COMPLEX`     | 413    | `errors.tooComplex`     | cap trip (413 Payload Too Large) |
  | `INVALID_FIELDS`  | 400    | `errors.invalidFields`  | confirm/edit fields              |
  | `INTERNAL`        | 500    | `errors.generic`        | cause logged, never surfaced     |

  _(Flag — status choices: `TOO_COMPLEX → 413` (structurally too large, even within the byte cap),
  `PARSE_FAILED → 422` (well-formed request, unprocessable content). i18n `parts.errors.*` keys are
  referenced here; the actual translation entries land with the UI in R6.)_

- **`server/di.ts`** — `parseService: ParseService = createParseService({ … })`, wiring: bound
  `bindDetectedPartRepository(prisma)` / `bindConfirmedPartRepository(prisma)`; the uploads seam (bound
  `findById`/`acquireParseLock`/`setStatus`) as the `files` port; `projectService` as
  `ProjectAccessPort`; `bindDetected`/`bindFileStatus` binders (from the parts repo + uploads
  `setStatus`); `dxfParser: createDxfParser({ maxEntities: env.MAX_DXF_ENTITIES, maxVertices:
env.MAX_ENTITY_VERTICES })` (**R2's DxfParser is wired here — deferred from R2 as noted**);
  `circleSegments: env.DXF_CIRCLE_SEGMENTS`; `withTransaction`. This is the first `createDxfParser`
  call site and the first `modules/parts` wiring.

### What R4 deliberately does NOT do

- **No transport** — no route, no Server Action, no Zod parsing of request bodies (R5). The field
  schema exists but the service consumes it; R5 wires it to HTTP/actions.
- **No UI** — R6.
- **No queue** — parse runs synchronously in the caller's request (parent execution model);
  `ParseService` is invocation-agnostic (a future worker calls the same `parse`).
- **No rate limiting** — parent flags it as deferred (a strong first candidate, but not R4).
- **No re-validation of stored geometry** on read (trust boundary above).

---

## Commit 1 — Migration: pin `sourceEntityHandle` to `COLLATE "C"`

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. New migration `…_detected_part_handle_collation`: `ALTER TABLE "DetectedPart" ALTER COLUMN
"sourceEntityHandle" TYPE TEXT COLLATE "C";` (rebuilds the `@@index([uploadedFileId,
sourceEntityHandle])` under the C collation — table is small/empty). Add a comment in
   `prisma/schema/parts.prisma` noting the column is C-collated via migration (Prisma has no collation
   attribute, so this is a raw-SQL migration; `migrate diff` sees no drift since Prisma doesn't model
   collation).
2. Apply to Neon (`DIRECT_URL`) **after the user's go-ahead** (standing rule — same as R1); verify
   `migrate status` up-to-date + a live `ORDER BY sourceEntityHandle` returns C order.

**Verify** — migration applies cleanly; `pnpm typecheck`/`lint`/`test`/`build` unaffected (no code
change yet).

**Commit** — `feat(parts): pin DetectedPart.sourceEntityHandle to COLLATE "C" for deterministic ordering`

---

## Commit 2 — `DetectedPartRepository` + `ConfirmedPartRepository`

**Time:** 1 day · **Complexity:** 3/5

**Steps**

1. `src/modules/parts/repositories/detected-part.repository.ts` — curried `listByFile` (SQL
   `orderBy: { sourceEntityHandle: "asc" }` — deterministic via the C1 column collation, **no**
   in-process sort), `findByIdInProject` (join through `uploadedFile.projectId`), `deleteByFile`,
   `createMany` (candidate → row + `Json` cast). `DetectedPartView` type + a `toDetectedPartView(row)`
   mapper. `bindDetectedPartRepository(db)`.
2. `src/modules/parts/repositories/confirmed-part.repository.ts` — curried `create`, `listByProject`
   (`createdAt DESC`), `countByProject`, `findByIdInProject`, `update`, `delete`. `ConfirmedPartView`
   - mapper. `bindConfirmedPartRepository(db)`.
3. _(As built)_ `src/server/db/index.ts` — add `export type { Prisma }` (the sanctioned seam) so the
   repos can cast the value objects to `Prisma.InputJsonValue` on write without reaching into
   `@/generated/prisma` directly (ADR-012).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm test` pass; the repos never throw across their
boundary (every path maps `fromPrismaError`). Unit tests use a **mock `Db`** (query-shape + Json↔view

- error mapping), matching the `uploaded-file.repository.test.ts` precedent; real-Postgres integration
  is deferred to R7 (see Test Requirements).

**Commit** — `feat(parts): add DetectedPart + ConfirmedPart repositories (Json↔value, SQL ordering)`

---

## Commit 3 — Uploads seam: `findById` (unscoped) + `acquireParseLock`

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/modules/uploads/repositories/uploaded-file.repository.ts` — add curried `findById({ id })`
   (unscoped projection: `id, projectId, storageKey, status`) and `acquireParseLock({ id, projectId })`
   (conditional `updateMany`, `status ∈ {UPLOADED,PARSED,FAILED} → PARSING`, returns count). Add both
   to `UploadedFileRepository` + `bindUploadedFileRepository`.
2. Doc comment: the lock is a compare-and-set (race-free); the unscoped read is safe because the caller
   owner-checks immediately (missing == foreign → NOT_FOUND).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm test`. New unit tests: `acquireParseLock` returns `1`
from a lockable state, `0` from `PARSING`; `findById` returns the projection or `null`. Existing
uploads tests stay green (additive change).

**Commit** — `feat(uploads): add unscoped findById + acquireParseLock for FT-040 parsing`

---

## Commit 4 — `ParseService` + `PartError` + validators + presentation

**Time:** 1.5 days · **Complexity:** 4/5

**Steps**

1. `src/modules/parts/validators/part-validators.ts` (+ `index.ts`) — `confirmPartFieldsSchema` + a
   `validateConfirmPartFields(input): Result<ConfirmPartFields, "INVALID_FIELDS">` helper.
2. `src/modules/parts/services/parse.service.ts` — `PartError` + `createParseService(deps)` with
   `parse`, `confirmPart`, `updateConfirmedPart`, `deleteConfirmedPart`, `listDetected`,
   `listConfirmed`. Structural ports: `ProjectAccessPort` (reused shape), `FileParsePort`
   (`findByIdUnscoped`/`acquireParseLock`/`setStatus`), `bindDetected`/`bindFileStatus` binders,
   `withTransaction`, `dxfParser`, and **`detect: (geometry) => ParsedDrawing`** (the R3 detector
   pre-configured with `circleSegments` at DI — the service never reads env). Map every
   `DbError`/`ParseError` immediately. **Re-export `DetectedPartView`/`ConfirmedPartView` here** so the
   R5 transport imports the read-models from the service, never a repository (ADR-012 boundary).
3. `src/modules/parts/map-part-error.ts` — `partErrorPresentation` (table above).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`. Unit tests (below) green with
fakes; no `@/server/di` import in the service or its tests. `parse` never surfaces `cause`.

**Commit** — `feat(parts): add ParseService (parse/confirm/edit/delete) + PartError presentation`

---

## Commit 5 — DI wiring

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/server/di.ts` — construct `dxfParser` (R2 factory + env caps), then `parseService` with the
   bound repos, the uploads seam, `projectService`, the binders, `env.DXF_CIRCLE_SEGMENTS`, and
   `withTransaction`. Export `parseService`.
2. Confirm the DXF parser singleton is created **once** here (the only `createDxfParser` call site).
3. Parent doc `04-dxf-parsing.md`: add the one-liner clarifying `ParseService` persists the
   `ParsedDrawing` then returns the persisted `DetectedPartView[]` + transient warnings (decision #5).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass. `grep` shows
`createDxfParser` only in `di.ts` (+ its own module). No route/UI yet (R5/R6).

**Commit** — `feat(di): wire ParseService (DxfParser + detectParts caps + parts repos + uploads seam)`

---

## Edge Cases

- **Foreign / missing file or project** (parse/confirm/list) → `NOT_FOUND`, uniformly (no leak).
- **Concurrent parse of the same file** → the second sees `PARSING` (fast-path) or loses the
  `acquireParseLock` race (`0` rows) → `ALREADY_PARSING` (409). One parse per file.
- **Re-parse after confirms** → the persist txn deletes+recreates `DetectedPart`s only; `ConfirmedPart`s
  (project-owned snapshots) are untouched (schema-level, plus the txn never targets them).
- **Object missing on read** (`storage.get` → `NOT_FOUND`) though the row exists → `FAILED` +
  `parseError`, mapped to `PARSE_FAILED`; logged as a data-integrity fault, never a silent empty parse.
- **Unreadable / corrupt** → `PARSE_FAILED`; **over-cap** → `TOO_COMPLEX`; both write `FAILED` + code.
- **Empty-but-readable DXF** (0 detected) → **success**: persist an empty set, status `PARSED`, return
  `{ detected: [], warnings }`. (Parent: empty is not a failure.)
- **Confirm the same detected part twice** → two independent `ConfirmedPart`s (allowed; quantity is the
  editable field, not a re-confirm count).
- **First confirm advances `FILES_UPLOADED → PARTS_READY`;** a later confirm does not error (advance is
  guarded + non-fatal). Parsing alone never advances the project.
- **Crash mid-parse** (after lock, before persist) → the file stays `PARSING`; a re-parse re-acquires
  the lock (`PARSING` is _not_ in the lockable set, so a _concurrent_ retry is rejected, but once the
  request is dead a fresh parse from `PARSING`… ⚠️ see note). **Note/flag:** a dead request leaves a
  stuck `PARSING`. MVP has no lock TTL/heartbeat (sync execution keeps the window tiny). A stuck-lock
  recovery (timeout, or allowing re-lock from `PARSING` after a TTL) is deferred — flagged, not solved,
  consistent with "sync MVP, queue later". **Status transitions intentionally permit `PARSING →
PARSING` (re-lock) only through an administrative recovery path introduced with queued parsing** — so
  this is a documented deferral, not a bug: the lockable set stays `{UPLOADED, PARSED, FAILED}` today.
- **Delete the file mid/after parse** (FT-030 cascade) → its `DetectedPart`s cascade away;
  `ConfirmedPart`s survive (project-owned).

---

## Test Requirements

Per the R-doc convention (Unit / Integration / E2E).

### Unit (service, with fakes — no DB, no `@/server/di`)

- **`parse` happy path** — lock acquired, `storage.get` ok, parser ok, `detectParts` ok → persist txn
  called (fake `withTransaction` runs the fn with a sentinel tx; fake binders assert delete→createMany→
  setStatus PARSED order) → returns views (from a fake `listByFile`) + warnings.
- **`parse` ownership** — `files.findById` null → `NOT_FOUND`; `projects.get` err → `NOT_FOUND`.
- **`parse` contention** — `status === PARSING` → `ALREADY_PARSING` (no lock attempt); `acquireParseLock`
  `0` → `ALREADY_PARSING`.
- **`parse` failures** — `storage.get` NOT_FOUND → `PARSE_FAILED` + `setStatus FAILED`; parser
  `UNREADABLE`/`PARSER_ERROR` → `PARSE_FAILED`; parser `TOO_COMPLEX` → `TOO_COMPLEX`; each writes
  `FAILED` + the code, never surfaces `cause`.
- **`parse` empty** — 0 candidates → success, status `PARSED`, `{ detected: [], warnings }`.
- **`confirmPart`** — copies geometry from the stored detected part (not from client input); invalid
  fields → `INVALID_FIELDS`; foreign detected id → `NOT_FOUND`; first-confirm-in-`FILES_UPLOADED`
  advances `PARTS_READY`; advance failure is non-fatal (logged, still ok); a later confirm does not
  advance/err.
- **`update`/`delete`** — `0` rows → `NOT_FOUND`; invalid fields → `INVALID_FIELDS`.
- **`map-part-error`** — every `PartErrorCode` has a presentation (compile-time `satisfies` + a spot
  test); `cause` is never in the presentation.
- **validators** — quantity `< 1`/non-int, thickness `≤ 0`/non-finite, material empty/`> 64`, rotation
  `< 0`/`≥ 360` all rejected; a valid set passes.

### Unit (repositories, mock `Db` — the codebase precedent)

The repos are unit-tested against a **mock `Db`** (vi.fn delegates), exactly like
`uploaded-file.repository.test.ts` / the project repo — assert the **query shape** (scope, `orderBy`,
the Json cast in `createMany`/`create`), the **Json↔view** re-typing on read, and `DbError` mapping
(never throws). A mock can't execute a real `ORDER BY … COLLATE "C"`, so the actual byte ordering is
**not** asserted here — it was verified **live against Neon in C1** (`10,2,B,a`).

- **`DetectedPartRepository`** — `listByFile` calls `findMany` with `where {uploadedFileId}` +
  `orderBy {sourceEntityHandle: asc}` and re-types `Json → Polygon`/`BoundingBox`; `findByIdInProject`
  queries `where { id, uploadedFile: { projectId } }` (the join scope) and returns `null` when absent;
  `deleteByFile` returns the count; `createMany` maps candidate → row (fileId attached, geometry cast,
  entity kind passed through); thrown error → `DbError`.
- **`ConfirmedPartRepository`** — `create` persists the snapshot + fields (Json cast) and re-types the
  view; `listByProject` uses `orderBy {createdAt: desc}`; `countByProject`; `findByIdInProject` is
  directly project-scoped (no join); `update`/`delete` scope by `{ id, projectId }` and return rows
  affected (`0` when foreign → service maps `NOT_FOUND`).

### Integration (real Postgres — deferred to R7)

- _Deferred to R7_ — consistent with the codebase (`uploaded-file`/`project` repos defer real-DB tests
  to R7; there is no test-Postgres harness). R7 will exercise the actual `COLLATE "C"` byte ordering
  (that `listByFile` order **matches** `bySourceEntityHandle` for ASCII hex), the cascade, the
  `findByIdInProject` join scope executing, and `Json` round-trips against a live DB. The **uploads
  seam** (`acquireParseLock` compare-and-set, `findById` projection) is unit-tested with a mock `Db` in
  C3 and its real-DB behavior lands in R7 too.

### E2E

- _None at R4_ — no transport yet (R5 adds the unauthenticated-`POST`→`/login` auth-wiring leg; the
  authenticated lifecycle is proven at the service/handler layers).

---

## Definition of Done for R4

- [ ] Migration pins `DetectedPart.sourceEntityHandle` to `COLLATE "C"`; applied to Neon (with
      go-ahead); a live `ORDER BY sourceEntityHandle` returns deterministic byte order. _(C1)_
- [ ] `DetectedPartRepository` + `ConfirmedPartRepository` (curried on `Db`, `Json`↔view mapping, never
      throw; repos never start their own txn); `listByFile` orders via **SQL** `ORDER BY
sourceEntityHandle` (C-collated column) — no in-process sort; the pure detector's
      `bySourceEntityHandle` is not imported by the repo. _(C2)_
- [ ] Uploads repo gains `findById` (unscoped) + `acquireParseLock` (atomic conditional → `PARSING`),
      on the port + binder; `setStatus` reused. _(C3)_
- [ ] `ParseService.parse` — owner-check → lock (`ALREADY_PARSING` on contention) → `storage.get` →
      `DxfParser.parse` → `detectParts` → **atomic** persist (replace detected + `PARSED` in one txn,
      owned by the service); on error `FAILED` + user-safe `parseError`. Returns persisted views +
      transient warnings. _(C4)_
- [ ] `confirmPart` copies geometry server-side + validated fields; first confirm advances
      `FILES_UPLOADED → PARTS_READY` (guarded, best-effort/retryable); `update`/`delete`/`listDetected`/
      `listConfirmed`. _(C4)_
- [ ] `PartError` (+ `partErrorPresentation`, non-enumerating) and confirm/edit validators; `cause`
      never surfaced. _(C4)_
- [ ] `ParseService` is algorithm-free (no geometry logic); only the repositories write part rows;
      `modules/parts` imports no `modules/uploads`/`modules/projects` code (structural ports only);
      service/tests never import `@/server/di`. _(C4)_
- [ ] `parseService` wired in `di.ts` (DxfParser with R2 caps — the deferred wiring; `detectParts` via
      `DXF_CIRCLE_SEGMENTS`); `createDxfParser` only at that call site; parent doc updated with the
      persist-then-return-views clarification. _(C5)_
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass; unit tests green
      (repos mock-`Db`, service fakes); real-Postgres integration deferred to R7 (codebase precedent).

**Status: R4 COMPLETE (2026-07-06) — all 5 commits implemented; uncommitted (user commits). 478 tests
green at R4 close.** As-built deviations from this plan (all flagged inline above): (1) the uploads
unscoped read is `findByIdUnscoped` (collision with the existing project-scoped `findById`); (2) the
detector is injected pre-configured as `detect: (geometry) => ParsedDrawing` (not `detectParts` +
`circleSegments` separately); (3) only parse-domain failures write `FAILED` — infra storage errors
return `INTERNAL` and leave the file `PARSING` (stuck-lock deferral); (4) `export type { Prisma }` added
to the `@/server/db` seam for the Json write-cast; (5) the read-model views are re-exported from the
service for the R5 transport (ADR-012); (6) repo tests are mock-`Db` unit tests, real-Postgres deferred
to R7.

> **Next:** R5 — `POST /api/parts/parse` (`{ fileId }`) + `GET /api/parts?fileId=|projectId=` +
> confirm/edit/delete Server Actions (thin adapters over `ParseService`, reusing the field schema +
> `partErrorPresentation`); auth → validate → service → map `Result`; `runtime = "nodejs"`.
