# FT-030 · R2 — `StorageService` (object-storage abstraction)

**Parent:** [03-file-upload.md](03-file-upload.md) → Requirement R2
**Depends on:** FT-000 (the `config/env` zod schema + `server/` infra + `Result` type)
**Goal:** the seam that puts bytes into (and removes them from) object storage, behind one
interface with two drivers — **Cloudflare R2** (production, S3-compatible) and **filesystem**
(local dev + its own tests). No module ever calls an S3 SDK directly (architecture §10, risk
R10). Pure infrastructure; `UploadService` consumes it in R4.

> **Branch:** `feat/ft-030-r2-storage-service` (off `develop`). Each section is **one commit** —
> self-contained, leaves the repo working.

> Introduces the **first object-storage dependency** (`@aws-sdk/client-s3`, C2) and the R2
> env vars. The dependency is **isolated to the R2 driver** — the rest of the codebase depends
> only on the `StorageService` interface, so swapping the client (or moving to presigned
> direct-to-R2 uploads, architecture P2) never ripples outward.

---

## Design

- **Location: `server/storage/`, not `lib/storage.ts`.** The client holds bucket credentials
  and must never reach a browser bundle, so it belongs with the other **server-only infra**
  (`server/db`, `server/auth`) under ADR-012 — not `lib/` (architecture §1 designates `lib/`
  for **client-safe** singletons/seams). `server-only` at the top of the module makes an
  accidental client import a build error. **Architecture §1 is corrected in C2** (the
  `lib/storage.ts` line → `server/storage/`).
- **Interface — `put` + `delete` only (no read).** FT-030 never reads bytes back; the read
  method's shape (buffer vs stream) is FT-040's call, added when it parses (parent doc §
  Storage abstraction). Small surfaces age better.

  ```ts
  // Boundary alias — currently bytes; widening to streams later is a one-line change here,
  // not a signature change at every call site. The MVP drivers accept bytes only.
  export type StorageBody = Uint8Array
  // Returned by put — a boundary contract, so it carries backend metadata FT-040 may want
  // (etag/checksum) without a later interface break. Empty/optional in the MVP.
  export interface PutResult {
    readonly etag?: string
  }

  export interface StorageService {
    put(
      key: string,
      body: StorageBody,
      contentType: string,
    ): Promise<Result<PutResult, StorageError>>
    delete(key: string): Promise<Result<void, StorageError>>
  }
  ```

- **`put` returns `Result<PutResult, StorageError>` (not `void`).** The return value is part of
  a **boundary contract**, costlier to change than an implementation detail — so it returns a
  small `PutResult` (`{ etag? }`) now. FT-030 ignores it; FT-040 can read `etag`/checksum
  without an interface break. `delete` stays `Result<void, …>` (nothing meaningful to return).
- **Never throws across the boundary.** Mirrors the repository contract (architecture §16):
  callers pattern-match instead of catching. The R4 `UploadService` maps a `StorageError` to
  its own `STORAGE` code. `StorageError` follows the `DbError` shape exactly — a closed code
  set, a **safe generic `message`**, and `cause` kept for **server-side logging only** (never
  sent to a client, never a raw SDK/creds string):

  ```ts
  export type StorageErrorCode =
    "WRITE_FAILED" | "DELETE_FAILED" | "SERVICE_UNAVAILABLE" | "UNKNOWN"
  export interface StorageError {
    readonly code: StorageErrorCode
    readonly message: string
    readonly cause?: unknown
  }
  ```

- **Failures classified by _category_, not by enumerating SDK error names.** A driver maps
  its backend's failures to the code set above by **kind** — credential / network / service-
  reachability failures → `SERVICE_UNAVAILABLE`; a failed write / delete that did reach the
  backend → `WRITE_FAILED` / `DELETE_FAILED`; anything unclassifiable → `UNKNOWN`. It does
  **not** match specific strings like `NoSuchBucket` (that list rots and is maintenance debt).
- **`body: StorageBody` (= `Uint8Array` today).** The server-mediated path reads the whole
  (size-capped, ≤25 MB — R3) file into memory in the route, then hands bytes to `put`. No
  streaming in the MVP (deferred, parent doc); `Uint8Array` covers Node `Buffer` too. The
  alias keeps "widen to streams later" a boundary-local change, not a signature churn.
- **Opaque, immutable key builder.** A pure function, the **single** place keys are minted:

  ```ts
  // projects/<projectId>/uploads/<fileId>.dxf — server ids only, no user input in the path
  export const buildStorageKey = ({ projectId, fileId }: { projectId: string; fileId: string }) =>
    `projects/${projectId}/uploads/${fileId}.dxf`
  ```

  Built from **server-generated cuids** (`projectId`, the new `UploadedFile.id`) — never the
  user's filename — so there is no path-traversal or collision surface. `.dxf` is fixed (the
  only MVP format). Keys are **immutable**: a new upload always mints a fresh `fileId`/key;
  nothing is renamed or overwritten (enforced downstream by the `storageKey @unique` column —
  R1).

- **Two drivers, one interface:**
  - **`r2` (production)** — `@aws-sdk/client-s3` `S3Client` pointed at R2's S3 endpoint
    (`region: "auto"`), `PutObjectCommand` / `DeleteObjectCommand`. Config from the typed
    `env` (never raw `process.env`); credentials never logged.
  - **`fs` (local dev + tests)** — writes under a configurable root dir (`rootDir/<key>`),
    creating parents with `fs.mkdir(dir, { recursive: true })` (idempotent — no check-then-
    create race). Persists across `pnpm dev` restarts and is inspectable on disk;
    its **own** unit test injects an isolated temp dir. **This is the only local driver** — a
    separate in-memory driver is not built: R4/R7 unit tests **mock the `StorageService`
    interface** directly (a `vi.fn()` double), so nothing needs an in-memory driver. (If CI
    filesystem races ever appear, an in-memory driver is a ~15-line drop-in — noted, not
    pre-built.)
- **Driver selected by env — explicit, not inferred.** `STORAGE_DRIVER = "r2" | "fs"`. The
  **R2\_\* vars are required only when `STORAGE_DRIVER === "r2"`** (zod `superRefine`), so dev/
  test/CI need no cloud credentials. Default `fs`; production sets `r2` + the R2 vars.
- **DI wiring.** `createStorageService(env)` picks the driver from `env.STORAGE_DRIVER` and
  returns a `StorageService`; `server/di.ts` exports the wired `storageService` singleton for
  R4. Tests build a driver directly (or mock the interface) — never import `di.ts`.
- **`delete` is idempotent.** Deleting a missing key is **success** (`ok`), not an error — this
  is what makes the R4 best-effort compensating cleanup safe to call. A real I/O/permission
  failure is `DELETE_FAILED`.

---

## Commit 1 — interface + `StorageError` + key builder + `fs` driver (+ unit tests)

**Time:** half-day · **Complexity:** 2/5

No new dependency, no env change — pure, fully testable locally.

**Steps**

1. `src/server/storage/types.ts` — `StorageService` interface, `StorageErrorCode`,
   `StorageError`, and a `storageError(code, cause?)` factory with a `MESSAGES` map (copy the
   `dbError` shape from `server/db/errors.ts`).
2. `src/server/storage/key.ts` — `buildStorageKey({ projectId, fileId })` (pure).
3. `src/server/storage/drivers/fs.ts` — `createFsStorageDriver({ rootDir }): StorageService`.
   `put` → `mkdir(dirname, { recursive: true })` + write bytes, return `{ ok: true, value: {} }`
   (no etag from the fs backend); `delete` → unlink, treating a missing file (`ENOENT`) as
   success; map real I/O failures to `WRITE_FAILED` / `DELETE_FAILED` by category.
   `server-only` at the top.
4. `src/server/storage/index.ts` — barrel: export the interface/types, `buildStorageKey`, and
   (later) `createStorageService`.
5. Add `.storage/` to `.gitignore` (the local root lives at `.storage/objects` — see C2).
6. Unit tests (see Test Requirements): key builder + `fs` driver round-trip against a temp dir.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm test` (new storage unit tests green), `pnpm build`.

**Commit**

```
feat(storage): add StorageService interface, key builder, and filesystem driver
```

---

## Commit 2 — R2 driver (`@aws-sdk/client-s3`) + env + driver selection + DI

**Time:** half-day · **Complexity:** 3/5

**Steps**

1. **Add the dependency:** `pnpm add @aws-sdk/client-s3`. _Why:_ the standard, fully-typed S3
   v3 client; R2 is S3-compatible; it is the documented path for the later presigned/multipart
   swap (P2). **Isolated to `drivers/r2.ts`** — no other module imports it.
2. `src/config/env.ts` — extend the schema:
   - `STORAGE_DRIVER: z.enum(["r2", "fs"]).default("fs")`
   - `LOCAL_STORAGE_DIR: z.string().default(".storage/objects")` — a dedicated objects root so
     future local artifacts (cache, tmp) can sit elsewhere under `.storage/` without mixing;
     `.storage/objects` (not `.storage/uploads`) avoids a doubled `uploads/` segment, since the
     object **key** already namespaces under `.../uploads/...`.
   - `R2_ENDPOINT: z.url().optional()`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
     `R2_BUCKET` (each `.optional()`)
   - a `superRefine` that **requires** the four `R2_*` vars when `STORAGE_DRIVER === "r2"`
     (fail-fast at boot, consistent with the existing env behavior).
3. `src/server/storage/drivers/r2.ts` — `createR2StorageDriver(cfg): StorageService` using
   `S3Client` (`region: "auto"`, `endpoint`, `credentials` from `env`) + `PutObjectCommand` /
   `DeleteObjectCommand`; `put` returns `{ etag: response.ETag }`. Map SDK throws by
   **category** → `storageError`: credential/network/service-reachability →
   `SERVICE_UNAVAILABLE`; a reached-backend write/delete failure → `WRITE_FAILED`/
   `DELETE_FAILED`; else `UNKNOWN`. Do **not** match specific error names (e.g. `NoSuchBucket`).
   **Never** log credentials or put the raw SDK error in `message` (keep it on `cause`).
4. `src/server/storage/factory.ts` (or in `index.ts`) — `createStorageService(env)` switches on
   `env.STORAGE_DRIVER`.
5. `src/server/di.ts` — `export const storageService: StorageService = createStorageService(env)`.
6. `.env.example` — document `STORAGE_DRIVER`, `LOCAL_STORAGE_DIR`, and the `R2_*` vars.
7. **Update architecture-design §1** — the `lib/storage.ts` line → `server/storage/`
   (`StorageService` interface + `r2`/`fs` drivers); note the S3 SDK is isolated to the driver.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass. With
  `STORAGE_DRIVER=fs` (default) the app boots with **no** R2 credentials. Setting
  `STORAGE_DRIVER=r2` without the `R2_*` vars fails env validation at boot (assert in a small
  env unit test).

**Commit**

```
feat(storage): add R2 driver, storage env config, and DI wiring
```

> **No live-bucket action in R2.** The R2 driver is wired and unit-tested with a mocked
> `S3Client`; a real round-trip against a live R2 bucket is **deferred** (needs provisioned
> credentials — Test Requirements). Provisioning + a live smoke test happens when R5 first
> exercises an end-to-end upload, gated on your go-ahead.

---

## Edge Cases

- **`STORAGE_DRIVER=r2` with missing `R2_*` vars** → env validation throws at boot (fail-fast),
  never a deferred runtime error mid-upload.
- **`delete` of a non-existent key** → `ok` (idempotent) — makes R4's compensating cleanup safe.
- **`put` to an unwritable location** → classified by category: a read-only fs dir → a reached-
  backend write failure `WRITE_FAILED`; bad r2 creds / unreachable / bad bucket →
  `SERVICE_UNAVAILABLE`. `cause` logged server-side, safe `message` only.
- **Duplicate key on `put`** → not special-cased here; keys are unique-by-`fileId` upstream
  (R1 `@unique` + fresh cuid), so a collision is a caller bug that surfaces at the DB, not a
  silent overwrite the driver must guard.
- **Large body** → bounded to ≤25 MB by R3 validation **before** `put`; the driver itself sets
  no cap (single-responsibility). No streaming (MVP).
- **Credentials in logs** → structurally prevented: the driver logs only `code`; `cause` is
  never serialized to a client, and the logger already redacts secret-like keys.

---

## Test Requirements

### Unit (Vitest)

- **Key builder** — **deterministic**: the same `{projectId, fileId}` always yields the same
  key; different ids yield different keys. Returns the expected `projects/<pid>/uploads/<fid>.dxf`;
  the key contains only the server ids (no user-input path segment, no caller-supplied
  extension). (Malformed-id rejection is the validator's job, R3 — not tested here.)
- **`fs` driver** — `put` then read-back equals the bytes and returns `ok`; `delete` removes
  it; `delete` of a missing key → `ok` (idempotent); `put` into an unwritable dir →
  `WRITE_FAILED`. Uses an isolated temp dir (`mkdtemp` in `beforeAll`, `rm -rf` in `afterAll`).
- **R2 driver** — with a **mocked `S3Client`** (`aws-sdk-client-mock` or a hand-injected
  send-stub): `put`/`delete` issue the right command with `Bucket`/`Key`/`Body`/`ContentType`
  and `put` surfaces the `ETag` in `PutResult`; SDK throws map **by category** to the right
  `StorageErrorCode` (a network/creds failure → `SERVICE_UNAVAILABLE`; a write failure →
  `WRITE_FAILED`) with `cause` set and **no creds in `message`**.
- **env** — `STORAGE_DRIVER=r2` without `R2_*` vars fails validation; `fs` default parses with
  no R2 vars present.

### Integration

- **Deferred (documented):** a real round-trip against a live R2 bucket — no cloud credentials
  in CI (parent doc "Deferred"). The `fs` driver's real-filesystem test above covers the
  interface contract against a real backend; the R2 driver is covered by the mocked-SDK unit
  test until a live smoke test is justified (R5).

### E2E

- _None at R2_ (no user-facing surface yet).

---

## Definition of Done for R2

- [x] `server/storage/` holds the `StorageService` interface, `StorageError` (+ factory),
      `buildStorageKey`, `fs` + `r2` drivers, and `createStorageService(env)`; **`server-only`
      guards the module.** _(C1 + C2)_
- [x] Interface is `put`/`delete` only; `put` → `Result<PutResult, StorageError>`, `delete` →
      `Result<void, StorageError>`; never throws across the boundary. Failures classified by
      category (no SDK-error-name matching — R2 driver keys on `$metadata.httpStatusCode`). _(C1/C2)_
- [x] `fs` driver: round-trip + idempotent delete + failure mapping, unit-tested on a temp dir.
      _(C1)_
- [x] `@aws-sdk/client-s3` added, **isolated to `drivers/r2.ts`**; R2 driver unit-tested with a
      stubbed `S3Client.send` (no creds, no live bucket) — command shape, ETag, category mapping.
      _(C2)_
- [x] `config/env` extended: `STORAGE_DRIVER` + `LOCAL_STORAGE_DIR` + conditional `R2_*`
      (`superRefine`, required only when `r2`); `.env.example` documented; env test covers all
      three cases. _(C2)_
- [x] `server/di.ts` exports the wired `storageService`. _(C2)_
- [x] architecture-design §1 updated (`server/storage/` tree + `lib/` note; R10 risk row; SDK
      isolated). _(C2)_
- [x] `.storage/` git-ignored. _(C1)_
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` (260) pass.

**Status: R2 COMPLETE (2026-07-04) — C1 + C2 shipped. `StorageService` (`put`/`delete`) with
`fs` + `r2` drivers, env-driven selection, DI wired, `@aws-sdk/client-s3` isolated to the R2
driver. 260 tests green (+15), build + format clean. No live-bucket action taken (R2 driver
covered by stubbed SDK; real round-trip deferred to R5). Uncommitted.**

> **Next:** R3 — upload validators (extension allowlist, size/count bounds, DXF content sniff,
> filename sanitizer, `projectId` reuse) + the configurable `MAX_UPLOAD_BYTES` / `MAX_UPLOAD_FILES`.
