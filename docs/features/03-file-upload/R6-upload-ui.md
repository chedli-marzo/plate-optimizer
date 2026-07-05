# FT-030 · R6 — Upload UI (project detail)

**Parent:** [03-file-upload.md](03-file-upload.md) → Requirement R6
**Depends on:** R5 (`uploadFilesAction` / `deleteUploadedFileAction`, `UploadedFileView`,
`uploadReasonKey`, `uploads` i18n namespace), R4 (`UploadService.list`), R3 (`hasDxfExtension`,
`UploadLimits`), FT-020 · R6 (project detail page + client-component/action-prop pattern)
**Goal:** the dashboard UI on the project detail — a **dropzone** to attach `.dxf` files, a
**file list** (name, size, status, uploaded-at) with a **per-file delete**, and honest **upload
feedback**. All display maps `UploadedFileView` (never a raw row); every mutation runs through the
R5 Server Actions passed as props. No business logic, no service call, no `storageKey` in the client.

> **Branch:** `feat/ft-030-r6-upload-ui` (off `develop`). Two commits: **C1** the read/display
> layer (RSC file list + status badge + empty state + byte formatter + i18n + the page wiring);
> **C2** the interactive layer (dropzone/upload + per-file delete confirm + pending feedback).

---

## Design

### Where it lives (module boundaries)

Presentational + interactive components live in **`modules/uploads/components/`** (mirrors
`modules/projects/components/`). The **page** (`app/(dashboard)/dashboard/projects/[projectId]/page.tsx`)
is the composition root: as a Server Component it already `requireUser()`s and resolves the project;
R6 adds a second service read (`uploadService.list`) and renders the file section, passing the R5
Server Actions down as **props** (FT-020 precedent — components stay app-decoupled and unit-testable
with a stubbed action). Per ADR-012 the components never import `@/server/di` or a service directly.

### Server-mediated list — the RSC maps to the view

The page fetches the file list **server-side** and maps rows to `UploadedFileView[]` with
`toUploadedFileView` (R5) **before** handing them to any component — so `storageKey`/`parseError`
never enter the client bundle, matching the GET route. The list is bounded by `MAX_UPLOAD_FILES`
(no pagination — a locked decision), so a single `list` read is the whole set.

```
page.tsx (RSC)
 ├─ uploadService.list → UploadedFileView[]         (server; key stripped here)
 ├─ <FileUpload projectId action={uploadFilesAction} limits={…} />   (client)
 └─ <UploadedFileList files={views} deleteAction={deleteUploadedFileAction} />
      └─ <UploadedFileRow> … <DeleteFileButton> (client, confirm dialog)
```

### Upload feedback — indeterminate, not a fake percentage (decision)

The dashboard submits through **`uploadFilesAction` (a Server Action + `FormData`)**, per the R5
transport policy. **Server Actions do not expose byte-level upload progress** (no `XHR.upload.
onprogress` seam), so a per-file **percentage bar would be fabricated**. The honest MVP:

- On submit, the selected files render immediately in a **pending list** — each row a filename +
  an **indeterminate spinner** ("Uploading…"), inside a `useTransition` pending state.
- When the action resolves, the **partial-success result** drives the outcome per file: an
  `uploaded[]` entry becomes a success row (and the RSC list refreshes via the action's
  `revalidatePath`); a `rejected[]` entry becomes an **inline error row** with the reason rendered
  through `uploadReasonKey` → `t(...)`. A whole-request error (`{ ok: false }`) is a toast.

> **Real byte-level progress is deferred, flagged.** True per-file progress needs the client to
> `XHR`/`fetch` the **REST route** (`POST /api/uploads`) with an `upload.onprogress` listener —
> which trades the Server Action's built-in auth/revalidate for manual wiring. That's a deliberate
> future swap behind the same UI (the `FileUpload` component's internals change, not its props), not
> an MVP requirement. Matching architecture §12's `Dropzone → UploadProgress → FileList` at the
> **indeterminate** fidelity Server Actions actually support — no invented numbers.

### Client-side pre-checks — UX only, server is the gate

Before submitting, `FileUpload` runs the **cheap, honest** checks purely for fast feedback:
extension (**reuse `hasDxfExtension`** — the same pure R3 helper, no duplicated regex), per-file
size ≤ `limits.maxBytes`, and count ≤ `limits.maxFiles`. Limits are **props** passed from the page
(read from the validated env at the server boundary — the client never reads env). A file failing a
pre-check is shown as rejected **without** being sent; everything else is submitted and
**re-validated server-side** (content sniff included — the client can't cheaply sniff, and the
server is the source of truth). The pre-check never replaces the server: a file that passes the
client but fails the server still lands in `rejected[]` and renders identically.

### Components

- **`file-status-badge.tsx`** — `FileStatusBadge({ status: FileStatus })`, a trivial `Badge` +
  `fileStatusPresentation` lookup (label key + variant), isomorphic (`useTranslations`), mirroring
  `ProjectStatusBadge`. FT-030 only ever renders `UPLOADED`, but the badge covers all four states
  so FT-040 reuses it unchanged.
- **`uploaded-file-list.tsx`** — presentational list/table of `UploadedFileView[]`: name, size
  (via the byte formatter), `FileStatusBadge`, uploaded-at (`useFormatter().dateTime`), and a
  `DeleteFileButton` per row. Renders the **empty state** when `files` is empty. Server-renderable
  except the per-row delete button (client).
- **`file-upload.tsx`** (client) — the dropzone: a styled `<input type="file" multiple
accept=".dxf">` with drag-and-drop, client pre-checks, `FormData` build, `uploadFilesAction`
  call inside `useTransition`, pending list + per-file rejection rows.
- **`delete-file-button.tsx`** (client) — an icon/`Button` opening an `AlertDialog` confirm (same
  pattern as `ProjectLifecycleActions`); on confirm calls `deleteUploadedFileAction(projectId,
fileId)` in a transition; error → toast; success closes (RSC list refreshes via the action's
  `revalidatePath`).

### Byte formatting

No existing helper. Add a tiny pure `formatBytes(n: number, locale?)` in
**`modules/uploads/format-bytes.ts`** (KB/MB via `Intl.NumberFormat` for the number part, unit
label from an i18n-safe suffix or `Intl` unit) — a unit-tested pure function, not an inline literal.
Kept in the module (upload-specific display concern), not `shared/` (YAGNI until a second caller).

### i18n — extend the `uploads` namespace (R5 added errors/validation/reasons)

New keys under `uploads` for the UI surface: a `list` group (`title`, `empty.title`,
`empty.description`, `columns.name`/`size`/`status`/`uploaded`), a `dropzone` group
(`label`, `hint`, `browse`, `uploading`, `pending`), a `delete` group (`trigger`, confirm
`title`/`description`/`confirm`/`cancel`), and `status.*` labels for the four `FileStatus` values.
Added to **both** `messages/en.json` and `messages/fr.json`. Per-file rejection text reuses the R5
`reasons.*` keys via `uploadReasonKey`.

---

## Commit 1 — display layer (RSC list + badge + empty state + formatter + i18n + page wiring)

**Steps**

1. `src/modules/uploads/format-bytes.ts` — pure `formatBytes`.
2. `src/modules/uploads/file-status-presentation.ts` — `fileStatusPresentation` (`Record<FileStatus,
{ labelKey; variant }>`, `satisfies`).
3. `src/modules/uploads/components/file-status-badge.tsx` — `FileStatusBadge`.
4. `src/modules/uploads/components/uploaded-file-list.tsx` — the list + empty state (delete button
   slot present but inert until C2; render a disabled placeholder or omit the button in C1).
5. `messages/en.json` + `messages/fr.json` — the `uploads.list` / `uploads.status` keys.
6. Wire into `page.tsx`: `uploadService.list(user.id, project.id)` → map to views → render
   `<UploadedFileList>`; localized inline error (never `cause`) if `list` returns `INTERNAL`.
7. Tests: `format-bytes.test.ts`, `file-status-badge.test.tsx`, `uploaded-file-list.test.tsx`
   (rows + empty state + **no `storageKey` rendered**).

**Verify** `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`, `pnpm build`.

**Commit** `feat(uploads): render project file list with status + empty state`

---

## Commit 2 — interactive layer (dropzone/upload + per-file delete)

**Steps**

1. `src/modules/uploads/components/file-upload.tsx` — dropzone, client pre-checks (reusing
   `hasDxfExtension` + `limits` props), `FormData` submit via `uploadFilesAction`, pending list +
   per-file rejection rows (`uploadReasonKey`).
2. `src/modules/uploads/components/delete-file-button.tsx` — confirm `AlertDialog` +
   `deleteUploadedFileAction`.
3. Wire both into `page.tsx` (pass the R5 actions + `limits` as props); add the delete button into
   `UploadedFileList` rows.
4. `messages/*` — the `uploads.dropzone` / `uploads.delete` keys.
5. Tests: `file-upload.test.tsx` (pre-check rejects a non-`.dxf`/oversize before submit; a valid
   batch calls the action with `FormData`; partial-success renders uploaded + rejected;
   whole-request error toasts), `delete-file-button.test.tsx` (confirm → action; error → toast).

**Verify** all gates.

**Commit** `feat(uploads): add dropzone upload + per-file delete on project detail`

---

## Edge Cases

- **No files yet** → empty state (title + description + the dropzone still present to add the first).
- **`list` returns `INTERNAL`** → localized inline error in the file section (never the `cause`);
  the rest of the page (project summary) still renders — a file-list fault isn't a page 404.
- **Client pre-check rejects a file** (wrong ext / oversize / over count) → shown rejected inline,
  **never sent**; the rest of the selection still uploads.
- **Server rejects a file the client passed** (failed content sniff, race) → lands in `rejected[]`,
  renders identically to a client rejection (server is the source of truth).
- **Partial success** (some uploaded, some rejected) → uploaded rows appear in the refreshed list;
  rejected rows render inline with their reason; **not** a toast-level error.
- **Whole-request failure** (`NOT_FOUND` / `INTERNAL` / redirect) → a toast (or the `requireUser`
  redirect propagates); nothing added to the list.
- **Delete confirm cancelled** → no action call; dialog closes.
- **Delete of an already-gone file** (concurrent) → action returns `errors.notFound` → toast; the
  list refresh reconciles.
- **Dark mode / mobile** → dropzone and list are semantic-token + mobile-first; the list collapses
  to stacked rows on narrow viewports.

---

## Test Requirements

### Unit (Vitest + Testing Library)

- `formatBytes` — bytes/KB/MB thresholds, rounding, zero.
- `FileStatusBadge` — each `FileStatus` renders its label key + variant.
- `UploadedFileList` — renders a row per file (name, formatted size, badge, date); the **empty
  state** when `files` is `[]`; **`storageKey`/`parseError` never appear in the DOM**.
- `FileUpload` — a non-`.dxf` / oversize / over-count file is rejected by the **client pre-check
  before** the action is called; a valid batch calls the injected action with a `FormData` carrying
  the files + `projectId`; a partial-success result renders uploaded + rejected (reason via
  `uploadReasonKey`); a whole-request `{ ok:false }` shows a toast.
- `DeleteFileButton` — confirm calls the injected action with `(projectId, fileId)`; cancel does
  not; an error result shows a toast.

### Integration / E2E

- **Deferred to R7** — the unauthenticated upload-UI → `/login` auth-wiring leg (Playwright),
  matching FT-020. The authenticated lifecycle is proven at the handler + action layers (R5) and
  the component layer here.

---

## Definition of Done for R6

- [x] Project detail lists a project's files (name, size, status badge, uploaded-at), newest first,
      mapping `UploadedFileView` — **no `storageKey`/`parseError` in the client**.
- [x] Dropzone uploads `.dxf` files via `uploadFilesAction`; client pre-checks (ext/size/count) are
      **UX-only**, server re-validates; partial-success rejections render inline with their reason.
- [x] Per-file delete via `deleteUploadedFileAction` behind a confirm dialog.
- [x] Empty state, indeterminate pending feedback, inline `list` error state.
- [x] i18n `uploads.list`/`status`/`dropzone`/`delete` keys in `en` + `fr`; no hardcoded strings.
- [x] Dark mode + responsive (semantic tokens, mobile-first) — table `overflow-x-auto`, dashed empty state.
- [x] Components take the Server Actions as **props** (no `@/server/di` import); byte formatter +
      status presentation are pure/tested.
- [x] Component tests green (`formatBytes`, `FileStatusBadge`, `UploadedFileList`, `FileUpload`,
      `DeleteFileButton`, page wiring).
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass (359).

**Status: R6 COMPLETE — C1 display (RSC list + badge + formatter + empty/error) + C2 interactive
(`FileUpload` dropzone + `DeleteFileButton`), i18n `en`/`fr`, 359 tests green. Next: R7 (e2e
auth-wiring spec + FT-030 wrap-up).**

## Out of Scope (R6)

Byte-level per-file progress bars (needs the XHR-to-REST path — deferred, flagged above), drag-to-
reorder, bulk delete, inline rename of a file, preview/thumbnail, and download (no user-facing
download in FT-030 — FT-040 reads server-side by key).

> **Next:** R7 — tests wrap-up (the e2e auth-wiring spec + the FT-030 acceptance/DoD sweep).
