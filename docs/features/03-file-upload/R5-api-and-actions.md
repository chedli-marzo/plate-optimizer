# FT-030 · R5 — Upload API route + Server Action adapter

**Parent:** [03-file-upload.md](03-file-upload.md) → Requirement R5
**Depends on:** R3 (`projectIdParamSchema`), R4 (`UploadService` + `uploadErrorPresentation`),
FT-020 · R4 (transport pattern: `withRequestContext`, `getServerSession`/`requireUser`, `http.ts`)
**Goal:** the **thin transport** over `UploadService` — the canonical REST route
(`POST`/`GET /api/uploads`, multipart) plus the dashboard Server Actions (upload + delete). No
business logic here: authenticate → validate → call the service → map the `Result`. The UI (R6)
consumes the actions.

> **Branch:** `feat/ft-030-r5-api-and-actions` (off `develop`). Two commits: **C1** the REST route +
> `http.ts` + `UploadedFileView` + handler tests + i18n keys; **C2** the Server Actions + tests.

> **Test placement (rebalance vs the parent doc).** The parent doc's R7 listed `route.test.ts` /
> `actions.test.ts` under R7. We write those **handler tests here in R5**, alongside the code they
> cover (test-as-you-build, FT-020 precedent for actions). R7 then narrows to the **e2e
> auth-wiring** spec + FT-030 wrap-up.

---

## Design

### Transport policy (inherited, FT-020 · R4)

The **REST route is canonical**; the **Server Actions are thin dashboard adapters** over the
**same `UploadService`** — no duplicated logic, no HTTP self-call (calling the service directly, not
`fetch("/api/uploads")`, is the FT-020 architecture — it avoids re-doing auth/serialization/error
mapping). Both: authenticate → validate (R3 `projectIdParamSchema`) → `uploadService.…` → map the
`Result`. `runtime = "nodejs"` (file handling + Prisma), `dynamic = "force-dynamic"` (session read).

**Validation responsibility — explicit.** The **transport** validates request _well-formedness_
(missing/non-cuid `projectId` → 400, malformed body → 400); the **service** validates _business
rules_ (project ownership → `NOT_FOUND`, per-file content, count). The `projectId` check appears in
both transports because both take it from an untrusted edge (a form field / an action arg the client
controls); it's the same `projectIdParamSchema`, reused — the layering principle, not duplicated
logic. (A malformed id that slipped past would still be safe: the service resolves it to `NOT_FOUND`.)

### `POST /api/uploads` — multipart

- **Auth:** `getServerSession()` → `unauthorized()` (401 JSON, no redirect — a fetch client can't
  follow one).
- **Coarse body guard (before parsing):** if `Content-Length` exceeds `maxBytes × maxFiles` (from
  env) → `payloadTooLarge()` (413). Deliberately **conservative** — a multipart body is always
  larger than the raw bytes (boundaries, part headers, filenames), so a request slightly over
  `maxBytes × maxFiles` may still pass this gate; that's fine, it's only an **early rejection** of
  the obviously-huge, and the real per-file cap is enforced post-parse in the service. Best-effort
  besides: `Content-Length` can be absent/spoofed.
- **Parse:** `await request.formData()`; `projectId` from a form field (validated by
  `projectIdParamSchema` → `badRequest()` 400 on a non-cuid); files from `form.getAll("files")`
  filtered to `File` instances, each mapped to `{ filename: file.name, mimeType: file.type, bytes:
new Uint8Array(await file.arrayBuffer()) }`.
- **Delegate + map:** `uploadService.upload(session.user.id, projectId, files)`.
  - whole-request `err` → `uploadErrorResponse(error)` (`{ error: code }` at the mapped status;
    `NOT_FOUND`→404, `NO_FILES`/`TOO_MANY_FILES`→400, `INTERNAL`→500; `cause` logged only ≥500).
  - `ok` → the **consistent `{ uploaded, rejected }` body**, always `2xx`: **201** when
    `uploaded.length > 0` (resources created), **200** when every file was rejected (request
    processed, nothing created).

> **Status by class — 2xx for a processed batch, 4xx only for a bad request (revised).** A request
> that **reached per-file processing** returns the `{ uploaded, rejected }` body with a **2xx**:
> `201` if ≥1 file was created, `200` if none were (all individually rejected). A well-formed request
> that the server processed successfully is **not** a `4xx` — the per-file outcomes are _data_, in
> the body. A request that failed **before** processing (401 / bad `projectId` / foreign project /
> empty-or-over-count batch) returns `{ error: code }` at its `4xx`/`5xx`. A client distinguishes the
> two by the presence of the `uploaded` key. (This revises the parent doc's earlier "400 when every
> file rejected" — a 400 wrongly implied a malformed request; the parent doc is updated to match.)
> `NO_FILES`/`TOO_MANY_FILES` stay pre-processing `{ error }` 400s (the request itself is malformed),
> distinct from the all-rejected `200 { uploaded: [], rejected }` (request fine, every file invalid).

### `GET /api/uploads?projectId=…` — list

Auth + `projectIdParamSchema` (query param) → `uploadService.list` → `{ files: UploadedFileView[] }`.

> **Decision — an `UploadedFileView` DTO (omit `storageKey`).** Unlike FT-020's no-DTO rows, the file
> list is mapped to a **view model** that drops `storageKey` (and `parseError`, an FT-040 internal).
> The storage key is an **internal implementation detail** — an opaque object path a REST client
> can't use (private bucket, server-mediated) and shouldn't couple to. `UploadedFileView = { id,
name, sizeBytes, status, createdAt }` (`name` = `originalName`; `createdAt` = ISO string, keeping
> the field name the rest of the API uses; the UI labels it "Uploaded"). Named `UploadedFileView`
> (not `FileView`) to avoid ambiguity once FT-040 introduces parsed entities. `toUploadedFileView`
> lives in `modules/uploads/uploaded-file-view.ts`, shared by the route and R6 (the RSC also renders
> the view, so the key never crosses to the client anywhere). `UploadService` still returns full
> rows — view-shaping is a transport/edge concern, not a service one.

_(The `POST` response already exposes no key — `UploadedItem` is `{ id, name, sizeBytes }`.)_

### `app/api/uploads/http.ts`

Mirrors `app/api/projects/http.ts`: `unauthorized()` (401 `{error:"UNAUTHORIZED"}`), `badRequest()`
(400 `{error:"VALIDATION"}`), `payloadTooLarge()` (413 `{error:"PAYLOAD_TOO_LARGE"}`), and
`uploadErrorResponse(error)` (reads `uploadErrorPresentation[code].status`, logs `cause` only for
≥500, returns `{ error: code }`).

### Server Actions (C2) — dashboard adapters

- `uploadFilesAction(projectId: string, formData: FormData)` — `requireUser()`, validate
  `projectId`, extract `File`s from `formData`, `uploadService.upload`, `revalidatePath(
PROJECT_ROUTES.detail(projectId))` on success. Explicit discriminated union (consistent with the
  project actions): `type UploadActionResult = { ok: true; result: UploadBatchResult } | { ok:
false; error: string }` — the whole batch nested under `result`, not spread. (Files pass to a
  Server Action as `FormData` — Next serializes `File`s.)
- `deleteUploadedFileAction(projectId: string, fileId: string)` — `requireUser()`, validate
  `projectId`, `uploadService.delete`, `revalidatePath(detail)`, `ActionResult`
  (`{ ok } | { ok:false; error }`).
- No list action: R6's Server Component reads `uploadService.list` directly (files are bounded by
  the count cap — no pagination). Error values are **i18n keys** (`uploads` namespace), resolved by
  the form via `useTranslations`, exactly like the project actions. `userId` always from the
  session, never the client.

### i18n (`uploads` namespace) — added in R5

The keys the actions/presentation surface (used now, rendered in R6): `errors.notFound`,
`errors.noFiles`, `errors.tooManyFiles`, `errors.generic`; `validation.projectIdInvalid`; and the
per-file **reason** keys `reasons.extension`, `reasons.empty`, `reasons.tooLarge`,
`reasons.notDxfContent`, `reasons.storage` (R6 renders `rejected[]` through these). Added to both
`messages/en.json` and `messages/fr.json`. A `uploadReasonKey(reason)` helper maps a
`FileRejectionReason | "STORAGE"` to its key — in its **own** `modules/uploads/map-upload-reason.ts`,
**not** folded into `map-upload-error.ts` (whole-request error presentation and per-file reason
presentation are unrelated concerns; separate files scale better as reasons grow).

---

## Commit 1 — REST route + `http.ts` + `FileView` + handler tests + i18n

**Steps**

1. `src/modules/uploads/uploaded-file-view.ts` — `UploadedFileView` +
   `toUploadedFileView(file: UploadedFile): UploadedFileView`.
2. `src/app/api/uploads/http.ts` — the response helpers above.
3. `src/app/api/uploads/route.ts` — `POST` + `GET` (`runtime`/`dynamic` exports).
4. `src/modules/uploads/map-upload-reason.ts` — `uploadReasonKey` + the reason→key map (separate
   from `map-upload-error.ts`).
5. `messages/en.json` + `messages/fr.json` — the `uploads` namespace error/validation/reason keys.
6. `src/app/api/uploads/route.test.ts` + `uploaded-file-view.test.ts` — handler + mapper tests.

**Verify** `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`, `pnpm build`.

**Commit** `feat(uploads): add POST/GET /api/uploads route and file view`

---

## Commit 2 — Server Actions + tests

**Steps**

1. `src/app/(dashboard)/dashboard/projects/[projectId]/upload-actions.ts` (`"use server"`) —
   `uploadFilesAction` + `deleteUploadedFileAction` (mirrors `projects/actions.ts`: `requireUser`,
   validate, delegate, `revalidatePath`, i18n-key errors, structured `logger` events).
2. `src/app/(dashboard)/dashboard/projects/[projectId]/upload-actions.test.ts` — action tests
   (session + service seam mocked).

**Verify** all gates.

**Commit** `feat(uploads): add upload + delete Server Actions`

---

## Edge Cases

- **No session** → `POST`/`GET` 401 `{error:"UNAUTHORIZED"}`; actions redirect via `requireUser`.
- **Missing/non-cuid `projectId`** → 400 `{error:"VALIDATION"}` before the service.
- **No `files` field / all form entries non-File** → 0 files → service `NO_FILES` → 400 `{error}`.
- **Mixed `formData` entries** (e.g. `[text, File, number, File]` under `files`) → the route
  **filters to `File` instances and continues** with the real files; non-File entries are ignored,
  not an error.
- **`Content-Length` over `maxBytes × maxFiles`** → 413 before parsing (coarse); a spoofed/absent
  header still hits the per-file cap post-parse.
- **Mixed batch** → 201 `{ uploaded:[…], rejected:[…] }` (order preserved by the service).
- **Every file rejected** → **200** `{ uploaded: [], rejected:[…] }` (batch body, 2xx: the request
  was processed; nothing was created — not a `4xx`).
- **Foreign / missing project** → 404 `{error:"NOT_FOUND"}` (identical to missing, no leak).
- **`GET` list** → `{ files: UploadedFileView[] }`, newest first, **no `storageKey`**.
- **Delete foreign/missing file** → action error key `errors.notFound`; route N/A (delete is
  action-only in the dashboard; a REST `DELETE /api/uploads/[id]` is deferred — see Out of Scope).

---

## Test Requirements

### Unit (Vitest)

- `toUploadedFileView` — maps a row to the view; **`storageKey` and `parseError` are absent**;
  `createdAt` is the ISO string.
- `uploadReasonKey` — every `FileRejectionReason | "STORAGE"` maps to an `reasons.*` key.

### Transport-level / handler (Vitest) — written here, not R7

- **`POST /api/uploads`** (session + `uploadService` mocked): 401 no session; 400 bad `projectId`;
  413 over-size `Content-Length`; **201 with `{uploaded,rejected}`** (≥1 stored); **200 with
  `{uploaded:[],rejected}`** (all rejected); **the mixed-batch shape** (2 uploaded + 1 rejected);
  404 foreign project; 500 `INTERNAL` with `cause` **absent from the body**; multipart parse maps
  each `File` to `{filename,mimeType,bytes}` and **ignores mixed non-File entries**.
- **`GET /api/uploads`**: 401; 400 bad `projectId`; 200 `{files}` shape with **no `storageKey`**;
  404 foreign project.
- **Server Actions**: `uploadFilesAction` forwards the **session** user id (never a client value),
  returns `{uploaded,rejected}` on success + `revalidatePath(detail)`, maps service error → key,
  turns a throw into `errors.generic`; `deleteUploadedFileAction` success + `revalidatePath`,
  foreign file → `errors.notFound`.

### E2E

- _Deferred to R7_ — the unauthenticated `POST /api/uploads` + upload UI → `/login` auth-wiring spec.

---

## Definition of Done for R5

- [x] `POST /api/uploads` (multipart) + `GET /api/uploads` — auth → validate → `uploadService` →
      map; `runtime="nodejs"`, `dynamic="force-dynamic"`; coarse `Content-Length` 413 guard.
- [x] Consistent `{ uploaded, rejected }` body on the processing path (201 ≥1 created / all-rejected
      **200**); `{ error: code }` for pre-processing failures; `cause` never in a body.
- [x] `UploadedFileView` + `toUploadedFileView` — list responses omit `storageKey`/`parseError`.
- [x] `app/api/uploads/http.ts` (`unauthorized`/`badRequest`/`payloadTooLarge`/`uploadErrorResponse`).
- [ ] `uploadFilesAction` (`{ ok; result } | { ok:false; error }`) + `deleteUploadedFileAction` —
      `requireUser`, validate, delegate, `revalidatePath(detail)`, i18n-key errors, session id only. _(C2)_
- [x] `uploads` i18n namespace (errors + validation + per-file reasons) in `en` + `fr`;
      `uploadReasonKey` in its own `map-upload-reason.ts`.
- [x] Handler + `toUploadedFileView` + `uploadReasonKey` tests green _(action tests: C2)_.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass (327).

**Status: C1 COMPLETE — route + `http.ts` + `UploadedFileView` + `uploadReasonKey` + `uploads` i18n

- handler/mapper tests (327 green). Awaiting `go c2` for the Server Actions.**

## Out of Scope (R5)

A REST `DELETE`/`GET /api/uploads/[id]` for a single file (the dashboard deletes via the Server
Action; a per-file REST verb arrives with a programmatic client that needs it). Presigned
direct-to-R2 (architecture P2, deferred). Download/serve-back of a stored object (FT-040 reads
server-side by key; no user-facing download in FT-030).

> **Next:** R6 — the upload UI on the project detail (dropzone, per-file progress, file list,
> delete), consuming these actions + `FileView`.
