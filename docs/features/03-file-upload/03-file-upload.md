# FT-030 — File Upload

**Status:** Implemented (R1–R7) — all requirements shipped; deferred items listed below.
**Depends on:** FT-020 (a project owns files; the `ProjectService` ownership + status seam)
**Core modules:** `modules/uploads`, `server/storage`, `server/db`, `app/(dashboard)/dashboard/projects/[projectId]`
**Last Updated:** 2026-07-05

> The first feature that puts **user-supplied binary data** into the system and the first
> to touch **object storage**. Lets a user attach one or more **DXF** files to a project;
> each file is validated server-side **before** it is stored, persisted as an `UploadedFile`
> row (metadata + opaque storage key, never the bytes), and left in `UPLOADED` state for
> **FT-040** to parse. Uploading the first file advances the project `DRAFT → FILES_UPLOADED`.
> See `docs/features/main.md` FT-030 and `docs/architecture-design.md` §2 (`UploadedFile`),
> §3 (`UploadService`), §1 (route `POST /api/uploads`), §10 risk R4 (upload attack surface)
>
> - R10 (storage coupling).

---

## Security Model & Policies

FT-030 is the first feature with a **hostile-input** surface (architecture §10, risk R4:
malicious / oversized / spoofed files). It inherits FT-020's ownership rules and adds
file-handling policy.

- **Ownership is transitive through the project.** An `UploadedFile` has no owner column;
  it belongs to a `Project`, which belongs to a `User`. Every upload/list/delete first
  resolves the parent project **through `ProjectService` (owner-scoped)** — a foreign or
  missing `projectId` is `NOT_FOUND`, identical to FT-020 (no cross-tenant enumeration).
  `UploadService` never queries a project by id alone.
- **Never trust client-supplied identity or metadata.** `userId` comes from the session;
  the target `projectId` is validated + ownership-checked; the client-sent `mimeType`,
  filename, and size are treated as **untrusted hints**, re-derived/re-checked server-side.
- **Validate before store (fail-closed).** MIME/extension/size/content checks run **before**
  a single byte reaches object storage. A rejected file is never persisted and leaves no
  `UploadedFile` row and no orphan object.
- **Opaque storage keys, private bucket.** The stored object key is server-generated and
  opaque (e.g. `projects/<projectId>/uploads/<fileId>.dxf`) — never the user's filename and
  never a public URL. The bucket is private; retrieval is server-mediated (FT-040 reads by
  key). No user-facing public download in this feature.
- **Sanitize the original filename** before persisting it as display metadata (strip path
  separators, control chars, normalize length) — it is shown in the UI, never used as a key
  and never used to build a filesystem/storage path.
- **Never execute or interpret uploaded bytes** in FT-030. Storage only. Parsing is FT-040
  and runs in its own sandboxed path.
- **Rate limiting is deferred but flagged.** Same posture as FT-020 (a shared HTTP limiter +
  CSRF for the custom routes is a cross-cutting concern, not built here) — but upload is a
  **higher-risk** endpoint than project CRUD, so it is the strongest candidate for the first
  real limiter. Documented, not silently skipped.

---

## Domain Model

### UploadedFile.status — parse-lifecycle state machine (4 states)

```text
UPLOADED → PARSING → PARSED
   │           │
   └───────────┴──────────▶ FAILED
```

- `UPLOADED` — bytes stored, metadata persisted. **This is the terminal state FT-030 produces.**
- `PARSING` — FT-040 has picked the file up (transient).
- `PARSED` — FT-040 emitted parts successfully.
- `FAILED` — parsing failed; `parseError` holds a user-safe reason.

FT-030 **only ever writes `UPLOADED`**. The `PARSING/PARSED/FAILED` transitions are owned by
FT-040 — this doc reserves the enum so the schema is stable, but FT-030 does not implement
those moves. This mirrors FT-020's rule that a feature owns the states it produces, not the
events downstream features fire.

### Project.status coupling — advance once, on first upload

The **first successful** upload to a `DRAFT` project advances it to `FILES_UPLOADED` via
`ProjectService.advanceStatus` — the **only** status writer (FT-020 architectural invariant;
no raw `prisma.project.update({ status })` in `modules/uploads`).

**Idempotency constraint (load-bearing):** `canTransition` is forward-only, **exactly one
step, same-state rejected** (FT-020 · R2). So `advanceStatus(DRAFT → FILES_UPLOADED)` is
**legal only on the first upload**. `UploadService` calls `advanceStatus(DRAFT →
FILES_UPLOADED)` **only when the current project status is `DRAFT`**; for all later statuses
it skips the call. This preserves FT-020's forward-only state machine without treating
repeated uploads as errors. See Edge Cases.

### Storage abstraction

Object storage is reached **only** through a `StorageService` interface (`server/storage`),
never a direct SDK call from a module (architecture §10, risk R10). One production driver
(Cloudflare R2, S3-compatible) + one **local/dev driver** (filesystem or in-memory) behind the
same interface, so dev + tests need no live bucket. Swapping to presigned direct-to-R2
uploads later (architecture P2) is transparent to `UploadService`.

**Minimal surface — FT-030 defines only what it uses.** The interface is `put(key, body,
contentType)` + `delete(key)`. **No `get`/read method is added here** — FT-030 never reads
back, and the read shape (buffer vs `openReadStream`) is FT-040's call, added when it parses.
Small API surfaces age better.

**Storage keys are immutable.** An object is never renamed or overwritten in place; a new
upload always gets a fresh, server-generated key. This keeps a future CDN / presigned-URL /
cache story simple (a key maps to exactly one immutable object).

---

## Requirements

### R1 — `UploadedFile` schema + migration (third real migration)

- Add the `UploadedFile` model to `prisma/schema/` (own file, e.g. `uploaded-file.prisma`):
  `id` (cuid — **matches FT-020's `Project.id`**, not the arch doc's stale `uuid`),
  `projectId` (FK → `Project`, **`onDelete: Cascade`**, indexed), `storageKey`,
  `originalName` (sanitized), `mimeType` (**client-supplied hint, recorded for diagnostics —
  never the validation gate**), `sizeBytes` (int),
  `status` (`FileStatus` enum, default `UPLOADED`), `parseError?`, `createdAt`, `updatedAt`.
- Add the `FileStatus` enum (`UPLOADED, PARSING, PARSED, FAILED`).
- Relation on `Project`: `files UploadedFile[]`.
- Index for the per-project list query: `@@index([projectId, createdAt])` (refined in R4/R6
  against the real query).
- **Update `docs/architecture-design.md` §2** `UploadedFile` table: `id`/`projectId` → cuid,
  add `createdAt`/`updatedAt`, confirm cascade + enum (keep docs in sync — CLAUDE.md rule).
- Generate + run the migration against Neon (`DIRECT_URL`); a live query returns.

### R2 — Storage abstraction (`StorageService`)

- `server/storage/storage.service.ts` — the `StorageService` interface (`put`/`delete` only —
  no read method, see Domain Model) + an opaque-key builder (keys are **immutable**, never
  reused). **Business-rule agnostic**: bytes in, keyed; no validation, no DB, no ownership.
- Cloudflare R2 driver (S3-compatible client) — the production driver. Config-driven
  (bucket, endpoint, credentials) via the typed env schema (FT-000 pattern); **no raw
  `process.env`**, no secrets logged.
- A **local dev / test driver** (filesystem under a git-ignored dir, or in-memory) behind the
  same interface, selected by env — so `pnpm dev`, unit tests, and CI need no live bucket.
- Wire into `server/di.ts`.
- **Decision — SDK dependency:** introduce the S3-compatible client only here, isolated to
  the driver; the rest of the codebase depends on the `StorageService` interface (R10).

### R3 — Upload validators (untrusted-input contract)

- `modules/uploads/validators/` (Zod + explicit checks; single source of truth for route,
  action, and any client hint) — the **fail-closed** file contract:
  - **Extension** allowlist: `.dxf` only (case-insensitive).
  - **Size**: `1 .. MAX_UPLOAD_BYTES` per file; reject empty and over-cap (never truncate).
  - **Count**: `1 .. MAX_UPLOAD_FILES` per request.
  - **Content sniff** (best-effort, server-side): first bytes look like DXF — ASCII
    (`0\nSECTION` / `0\r\nSECTION`) **or** the binary sentinel `AutoCAD Binary DXF`. A
    renamed non-DXF is rejected before storage. The client-sent `mimeType` is **never**
    trusted as the gate; it is stored as a hint only.
  - **Filename sanitizer**: strip path separators + control chars, normalize length; used for
    `originalName` display only, never for the storage key or any path.
  - **`projectId`**: reuse FT-020's `idParam` (cuid) validator.
- **Limits are configurable, not magic values** (CLAUDE.md): `MAX_UPLOAD_BYTES` (default
  **25 MB**) and `MAX_UPLOAD_FILES` (default **20**) live in the typed config/env layer, with
  the defaults documented here.

### R4 — `UploadService` (validate → store → persist → advance)

- `modules/uploads/repositories/uploaded-file.repository.ts` — the **only** place that touches
  Prisma for files; project-scoped queries, no policy. Primitives: `create`,
  `findByProject` (list), `findById`, `delete`, `setStatus` (FT-040 uses `setStatus`).
- `modules/uploads/services/upload.service.ts` — orchestrates one request end to end,
  returning a typed `Result` (architecture §16).
  - **Once per request:** resolve + **owner-check the project via `ProjectService`**
    (foreign/missing → `NOT_FOUND` — fails the whole request before any file is touched).
  - **Per file, independently, in request order (option A):** validate (R3) → `StorageService.put`
    under an immutable opaque key → persist the `UploadedFile` row (`status: UPLOADED`). Files
    are **not** validated-all-then-stored; each file runs its own validate→store→persist chain,
    so one rejection never blocks the others. **Partial success** (locked decision): a rejected
    or failed file is collected as a per-file error; valid files still land.
  - **Results preserve request order** — the response lists outcomes in the order files were
    submitted, so the UI can line them up against its own list.
  - **Compensating cleanup:** if the DB write fails after a successful `put`, `delete` the
    orphaned object. **Cleanup is best-effort** — a failed `delete` is **logged** and the file
    is reported as `STORAGE`/`INTERNAL`; a rare orphan object may remain (a reconciliation/GC
    sweep is a documented future concern, not built here). Never leaves a dangling DB row.
  - **After the batch, once:** if the project status is `DRAFT`, `ProjectService.advanceStatus
(DRAFT → FILES_UPLOADED)`; otherwise skip (idempotency constraint above). Advance only if
    at least one file landed.
  - **Parse enqueue is a documented seam, not built here.** No queue infra in the MVP; FT-030
    stops at `UPLOADED` and FT-040 owns picking files up. The seam is a single call site so
    FT-040 can slot in without touching this flow.
  - **`delete(userId, projectId, fileId)`** — owner-check via `ProjectService`, then remove the
    row + object. **A file may be deleted in any status** (`UPLOADED`/`PARSING`/`PARSED`/`FAILED`) —
    storage shouldn't gate on parse state. The cost is a **contract on FT-040: its parser must
    tolerate a row/object vanishing mid-parse** (treat a gone `UploadedFile` as a cancelled job,
    not a crash). Object delete is best-effort (same policy as cleanup above).
- Wire into `server/di.ts`; inject `storage`, `projectService`, and the id generator (app-side cuid).
- **`UploadError` codes**: `NOT_FOUND` (project or file), `NO_FILES` / `TOO_MANY_FILES` (batch
  count), `INTERNAL`. Per-file failures (ext/size/content **and** a storage `put` failure) are **not**
  top-level codes — they ride in the per-file `rejected[]` (see R4). A single `uploadErrorPresentation`
  map (code → HTTP status + i18n key), non-enumerating — same pattern as FT-020's
  `projectErrorPresentation`.

### R5 — API route + Server Action adapter

- **Transport policy (inherited from FT-020 · R4):** the **REST route is canonical**;
  the **Server Action is a thin dashboard adapter** over the same `UploadService`. No
  business logic duplicated.
- `app/api/uploads/route.ts` — `POST` (multipart/form-data; `projectId` + one or more files),
  `GET` (list a project's files: `?projectId=`). Auth via `getServerSession()` (401, no
  redirect). `runtime = "nodejs"` (file handling), body-size guard aligned with the limits.
- **Consistent response shape (partial success):** a request that reaches per-file processing
  **always** returns the same body — `{ uploaded: [...], rejected: [{ name, reason }] }` — with a
  **2xx**: **201** when ≥1 file landed, **200** when every file was rejected (request processed,
  nothing created). Pre-processing failures return `{ error: code }`: **404** foreign/missing
  project, **401** unauthenticated, **400** malformed (`NO_FILES`/`TOO_MANY_FILES`/bad `projectId`).
  (Partial success — some uploaded, some rejected — is `201`; the body, not the status, carries the
  per-file detail. All-rejected is a `200`, not a `400`: a 400 would wrongly imply a malformed
  request — R5.)
- Server Action(s) for the dashboard dropzone (`FormData` submit) + delete → `requireUser()`,
  `revalidatePath` the project detail. Returns the same `{ uploaded, rejected }` result for
  progress/toasts.
- Routes/actions only: authenticate → validate (R3) → call `UploadService` → map the `Result`
  → return. **No business logic, no storage call, no ownership decision in the route.**

### R6 — Upload UI (project detail)

- On `app/(dashboard)/dashboard/projects/[projectId]/` — a **Dropzone** (multi-file, `.dxf`),
  **per-file upload progress**, a **FileList** (name, size, status badge, uploaded-at), and a
  **delete** action (confirm) per file. Reflects the architecture §12 flow
  `Dropzone → UploadProgress → FileList`.
- Client-side pre-checks (ext/size/count) as **UX only** — the server re-validates and is the
  source of truth. Surface per-file rejections from the partial-success result.
- Empty state (no files yet), loading skeleton, error states. i18n (`en`/`fr`), dark mode,
  responsive, no hardcoded strings.

### R7 — Tests + wrap-up

Each transport tested where canonical (FT-020 · R7 precedent): REST owns programmatic upload/
list; the Server Action owns the dashboard adapter — no double-assert.

- **Unit:** validators (ext/size/count/content-sniff/filename-sanitizer accept + reject);
  `UploadService` with a mocked repo + mocked `StorageService` + mocked `ProjectService`
  (foreign project → `NOT_FOUND`; partial success; **advance only when `DRAFT`**; orphan
  cleanup on DB-after-put failure); the local `StorageService` driver round-trip.
- **Transport-level (handler):** `route.test.ts` (session + service seam mocked) — multipart
  parse, status matrix (200/201/400/401/404/500), **consistent `{ uploaded, rejected }` body**,
  the **mixed-batch partial-success case (2 valid + 1 invalid → 201, ordered)**, **foreign
  project → 404**, over-limit → validation, `cause` never in the body.
- **E2E (Playwright):** unauthenticated `POST /api/uploads` / the upload UI → `/login`
  (auth-wiring leg only, matching FT-020). Authenticated lifecycle proven at the handler layer.
- **Deferred (documented):** real R2 integration (live bucket), streaming/large-file behavior,
  presigned-direct path, and a real-Postgres repository test — no live-storage harness in FT-030.
- Per-R docs each carry a `Test Requirements` section (Unit / Integration / E2E).

---

## Acceptance Criteria

- [x] An authenticated user can upload one or more `.dxf` files to **their own** project;
      each stored file appears in that project's file list. _(R5/R6)_
- [x] Files are validated **server-side before storage** — extension, size (≤ configurable
      cap), count (≤ configurable max), and a best-effort content sniff; the client MIME
      header is never the gate. _(R3/R4)_
- [x] A mixed batch is **partial-success**: valid files are stored, invalid files are rejected
      with a per-file reason; one bad file does not sink the batch. _(R4)_
- [x] A rejected file leaves **no** `UploadedFile` row and **no** orphan object in storage
      (validate-before-put; compensating delete on DB-after-put failure). _(R4)_
- [x] Stored objects use opaque, server-generated keys in a **private** bucket; the original
      filename is sanitized and used for display only. _(R2/R3; live-bucket privacy is R2 config —
      real integration deferred, see below)_
- [x] The first successful upload advances the project `DRAFT → FILES_UPLOADED` via
      `ProjectService.advanceStatus`; a later upload to a non-`DRAFT` project does **not** error. _(R4)_
- [x] A user **cannot** upload to, list, or delete files of another user's project
      (ownership-scoped through the project; foreign `projectId` → 404, no existence leak). _(R4/R5)_
- [x] A user can delete one of their files (row + object removed) — in **any** status; FT-040
      tolerates a file vanishing mid-parse. _(R4/R6)_
- [x] `prisma migrate` applies the `UploadedFile` schema against Neon (`DIRECT_URL`); a live
      query returns. _(R1 — `migrate status`: up to date; verified via raw query)_
- [x] architecture-design §2 updated (`UploadedFile` → cuid, timestamps, cascade, enum). _(R1)_
- [x] All FT-000 gates pass: typecheck, lint, format, `pnpm test`, `pnpm e2e`, build.

---

## Edge Cases

- **Non-`.dxf` extension / renamed file** → rejected (extension allowlist + content sniff),
  never stored.
- **Spoofed MIME** (`.dxf` file sent as `application/pdf`, or empty MIME) → allowed if
  extension + content sniff pass; the MIME header is a stored hint, not the gate.
- **Empty file (0 bytes)** → rejected (size lower bound).
- **Over the size cap / over the file-count cap** → validation error, never truncated, never
  a partial store of the offending file.
- **Mixed valid + invalid batch** → partial success: valid stored, invalid reported per-file.
- **Upload to a foreign / non-existent project** → 404, identical to missing (no enumeration).
- **Upload to an archived project** → allowed (archive is orthogonal to files); to a
  **soft-deleted** project → 404 (deleted projects are invisible, FT-020).
- **Second upload to a `FILES_UPLOADED` (or later) project** → succeeds; status **unchanged**
  (advance runs only from `DRAFT` — see Domain Model). No `INVALID_TRANSITION` surfaced.
- **DB write fails after the object is stored** → compensating `StorageService.delete` removes
  the orphan; the request reports the failure for that file.
- **Compensating `delete` itself fails** → logged; the file is reported as `STORAGE`/
  `INTERNAL`; a rare orphan object may remain (cleanup is best-effort; a GC/reconciliation
  sweep is a documented future concern). No dangling DB row is ever left.
- **Storage `put` fails** → that file is a `STORAGE` error; no `UploadedFile` row; other files
  in the batch are unaffected.
- **Duplicate filename** in a project → allowed (keys are unique by `fileId`, not by name).
- **Deleting a file in any status** (`UPLOADED`/`PARSING`/`PARSED`/`FAILED`) → allowed; storage
  doesn't gate on parse state. The contract cost: **FT-040's parser must tolerate a row/object
  disappearing mid-parse** (treat a gone `UploadedFile` as a cancelled job, not a crash).
- **Rapid upload abuse** → **not** rate-limited in FT-030 (deferred, flagged — see Security).

---

## Tests

### Unit (Vitest)

- Validators — extension, size bounds, count, content-sniff (ASCII + binary sentinel + a
  renamed non-DXF), filename sanitizer, `projectId` param: accept valid, reject invalid.
- `UploadService` — mocked repo + `StorageService` + `ProjectService`: foreign project → 404,
  partial success (mixed batch), results in request order, **advance only when `DRAFT`**,
  orphan cleanup on DB-after-put failure (incl. cleanup-`delete` failure → best-effort/logged),
  delete allowed in any status, parse-seam left at `UPLOADED`.
- Local `StorageService` driver — `put`/`delete` round-trip + opaque-key builder (keys unique).

### Transport-level / handler (Vitest)

- `POST /api/uploads` + `GET /api/uploads` — multipart parse, status matrix
  (200/201/400/401/404/500), **consistent `{ uploaded, rejected }` body shape**, **foreign project
  → 404**, over-limit → validation, `INTERNAL` `cause` never in the body.
- **Mixed batch (the headline behavior): 2 valid + 1 invalid → `201` with 2 `uploaded` + 1
  `rejected` (reason), in request order.** All-rejected → `400`, same body shape.
- Server Action — `FormData` submit + delete; session `userId` forwarded (never client-sent);
  validation → key, error → key, `revalidatePath` on success.

### Security / hardening

- Cross-tenant upload / list / delete against another user's project → denied, no existence
  leak (foreign `projectId` → 404, identical to missing).
- Client-supplied `userId`/`mimeType`/`storageKey` in the payload is ignored; identity from
  the session, key server-generated, and the MIME header is **recorded but never the gate**
  (validation is extension + size + content sniff).
- Renamed / spoofed file rejected before any byte is stored.
- **Deferred:** a shared HTTP rate-limiter + CSRF for `/api/uploads` (higher-priority than
  FT-020's), real-R2 storage integration, and a real-Postgres repository test — documented,
  not silently skipped.

### E2E (Playwright)

- Unauthenticated `POST /api/uploads` / the upload UI → `/login`. Authenticated lifecycle is
  covered at the handler layer above.

---

## Build Order (execution sequence)

1. R1 — `UploadedFile` schema + `FileStatus` enum + third migration (+ architecture §2 sync).
2. R2 — `StorageService` interface + R2 driver + local/test driver + DI wiring.
3. R3 — upload validators (ext/size/count/content-sniff/filename) + configurable limits.
4. R4 — `UploadedFile` repository + `UploadService` (validate → store → persist → advance;
   partial success; orphan cleanup; parse seam) + DI wiring.
5. R5 — `POST`/`GET /api/uploads` route + Server Action adapter (+ delete).
6. R6 — upload UI on the project detail (dropzone, progress, file list, delete).
7. R7 — tests (unit / transport-level handler / e2e auth-wiring), finalize.

---

## Exit Criteria

Authenticated users can attach validated `.dxf` files to their own projects; files are
checked server-side before storage, stored under opaque keys in a private bucket, and
persisted as `UploadedFile` rows in `UPLOADED` state; ownership is enforced through the
project with no cross-tenant leak; the first upload advances the project to `FILES_UPLOADED`;
and the repo stays green (all FT-000 gates + new upload tests) — **ready for FT-040 to parse
the stored files into parts.**

---

## Definition of Done

Follows `docs/definition-of-done.md`:

- [x] TypeScript compiles (strict, no `any`)
- [x] ESLint passes (incl. layer boundaries + no raw `process.env`/`console`)
- [x] No duplicated code
- [x] Responsive UI — dropzone + file list mobile-first (table `overflow-x-auto`, dashed empty state)
- [x] Dark mode — semantic tokens, no hardcoded colors
- [x] i18n — `en`/`fr`, no hardcoded user-facing strings
- [x] Error handling — meaningful, non-enumerating; per-file rejection reasons; no internal detail
- [x] Loading states — dropzone indeterminate pending feedback, async actions in `useTransition`
- [x] Empty states — no files yet
- [x] Tests — unit + transport-level handler + e2e per `Test Requirements`
- [x] Documentation updated — this file, per-R plan docs (R1–R7), architecture-design §2

### Architecture gates

- [x] No business logic in UI or routes (services own it)
- [x] Data access only via `server/db` + `modules/uploads` repository (ADR-012)
- [x] Object storage only via `StorageService` — no direct SDK call from a module (R10)
- [x] Ownership resolved through `ProjectService` (owner-scoped) — never a project-by-id-alone
      query in `modules/uploads`; no client-supplied owner
- [x] Project status written only via `ProjectService.advanceStatus` (FT-020 invariant)
- [x] REST route canonical; Server Action a thin adapter over the same `UploadService`

---

## Out of Scope (MVP non-goals)

Presigned direct-to-R2 uploads (architecture P2 — deferred behind the `StorageService`
abstraction), streaming / resumable / chunked uploads, virus/AV scanning, image thumbnails
or previews, file versioning, non-DXF formats (DWG, STEP, PDF), user-facing public download
URLs, per-plan storage quotas (→ FT-100 `UsageLimitService`), and the parse execution itself
(→ FT-040 — FT-030 stops at `UPLOADED`).

## Future (intentional extension points)

The `StorageService` interface makes the presigned direct-to-R2 swap transparent; the single
parse-enqueue seam lets FT-040 slot in without touching the upload flow; the `FileStatus`
enum already reserves `PARSING/PARSED/FAILED`. Rate-limiting + CSRF for `/api/uploads` is the
first cross-cutting-limiter candidate. Per-plan storage/file caps drop into `UploadService`
via `UsageLimitService` (FT-100) without re-architecting the module.

---

## Open Decisions (resolved 2026-07-04)

- **Upload path** — server-mediated (`Browser → Next.js → R2`) for the MVP; validate before
  store; presigned deferred behind `StorageService` (architecture P2). ✅
- **Transport** — REST `POST/GET /api/uploads` canonical; Server Action a thin dashboard
  adapter over the same `UploadService` (FT-020 precedent). ✅
- **Multi-file semantics** — **partial success** (valid files stored, invalid reported
  per-file). ✅
- **Limits** — **25 MB/file, 20 files/request**, both **configurable** (typed config/env,
  not magic values); per-plan caps → FT-100. ✅
- **Validation strictness** — extension allowlist + size + count + **best-effort content
  sniff**; client MIME never trusted as the gate. ✅
- **Status advance** — first upload advances `DRAFT → FILES_UPLOADED` once, **only when
  `DRAFT`** (respects the forward-only, single-step, same-state-rejected state machine);
  re-upload is a no-op advance. ✅
- **Parse enqueue** — a documented seam only; FT-030 stops at `UPLOADED`, FT-040 owns parsing
  (no queue infra in the MVP). ✅
- **Id type** — `cuid` (matches FT-020's `Project.id`; supersedes architecture §2's stale
  `uuid`); architecture §2 corrected in R1. ✅
- **Storage driver** — one S3-compatible driver behind the interface, selected by
  `STORAGE_DRIVER` (`r2` | `s3` | `fs`); R2 and AWS S3 share it via provider-neutral `STORAGE_*`
  env (region/endpoint/credentials differ by provider — S3 supports the IAM default credential
  chain), local/test on `fs`. SDK isolated to `drivers/s3.ts` (R10). Switching R2↔S3 is config-only. ✅
- **Rate limiting** — deferred (as FT-020) but flagged as the highest-priority endpoint for
  the first shared limiter. ✅
- **Response shape** — a processed `POST` always returns `{ uploaded, rejected }` (shape never
  varies with outcome), 2xx: `201` if ≥1 landed, **`200` if all rejected** (revised from `400` in
  R5 — a processed batch isn't a client error); pre-processing failures return `{ error }` at 4xx. ✅
- **Batch execution** — per-file independent validate→store→persist in **request order**
  (option A), not validate-all-then-store; results preserve order. ✅
- **`StorageService` surface** — `put`/`delete` only in FT-030; **no read method** (FT-040 adds
  it in the shape it needs). **Keys are immutable** — never renamed/overwritten. ✅
- **Cleanup on failure** — orphan-object `delete` is **best-effort** (logged; may leave a rare
  orphan for a future GC sweep); a DB row is never left dangling. ✅
- **Delete scope** — a file is deletable in **any** status (storage doesn't gate on parse state);
  the contract cost is that **FT-040 must tolerate a file vanishing mid-parse**. (Reversed from an
  earlier "UPLOADED-only" scope — R4.) ✅
- **MIME** — recorded as a diagnostic hint only, **never** the validation gate. ✅

---

## Related

- `docs/features/main.md` — FT-030
- `docs/features/02-projects/02-projects.md` — ownership, status machine, `advanceStatus` seam
- `docs/architecture-design.md` §1 (route map), §2 (`UploadedFile` schema), §3
  (`UploadService`), §10 (risks R4 upload surface, R10 storage coupling), §12 (upload UI flow)
- ADR-012 (data-access layer), ADR-005 (Neon), ADR-013 (logging)
