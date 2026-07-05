# FT-030 · R3 — Upload validators (untrusted-input contract)

**Parent:** [03-file-upload.md](03-file-upload.md) → Requirement R3
**Depends on:** FT-020 · R3 (the `z.cuid()` param convention), FT-030 · R1 (`UploadedFile`)
**Goal:** the **fail-closed** contract that decides whether a single uploaded file is acceptable
_before_ any byte reaches storage — extension allowlist, size + count bounds, a best-effort DXF
content sniff, and a filename sanitizer — plus the **configurable** `MAX_UPLOAD_BYTES` /
`MAX_UPLOAD_FILES` limits. Pure functions + one env change; `UploadService` (R4) orchestrates
them into the partial-success pipeline.

> **Branch:** `feat/ft-030-r3-upload-validators` (off `develop`). **Single commit** — the module
> is one cohesive unit (primitives + per-file verdict + limits + tests), and splitting it would
> leave a half-tested composition.

---

## Design

- **Location `src/modules/uploads/validators/`** — mirrors `modules/projects/validators/`. Pure,
  framework-free, no I/O, no env import (see limits below), so it unit-tests trivially and is the
  single source of truth for the route + Server Action (R5).
- **The gate is extension + size + count + content sniff — never the client MIME.** The
  browser-sent `mimeType` is a recorded hint only (R1); it does **not** appear in the validator.
- **Primitives (pure), all exported (independently testable; `sniffDxf` may be reused by FT-040):**
  - `hasDxfExtension(filename): boolean` — case-insensitive `.dxf` (trimmed).
  - `sniffDxf(bytes): boolean` — best-effort content check on the first `DXF_SNIFF_BYTES` (a named
    `const = 1024`, not configurable — explicit, not a mystery `~1 KB`): the ASCII DXF opener
    (group code `0` then `SECTION`, tolerating a leading BOM/whitespace) **or** the binary sentinel
    `AutoCAD Binary DXF`. A renamed non-DXF fails here before storage. Best-effort by design — a
    truthful DXF header is enough; deep structural validation is the parser's job (FT-040).
  - `sanitizeFilename(filename): string` — take the basename (split on `/` and `\`, last non-empty
    segment — which also collapses `////foo.dxf` → `foo.dxf`), remove control chars, collapse
    whitespace, bound to 255 chars; fall back to `"upload.dxf"` if nothing survives. Feeds
    `UploadedFile.originalName` (**display only** — never a key/path).
- **No `size` param — the bytes _are_ the size.** The server-mediated route reads the whole file
  into a `Uint8Array` before validating (R5), so `size === bytes.byteLength` always. Passing a
  separate `size` would be a second source of truth to keep in sync (and a spoofable one); the
  validator derives length from `bytes` and there is nothing to assert. The input is **plain
  primitives** (`{ filename, bytes }`), not a bespoke "File" type — trivial to adapt from a
  Next.js `File`, a Node buffer, or a test.
- **Per-file verdict — `validateUploadFile({ filename, bytes }, limits)`.** Combines the primitives
  - the size bound in a fixed order (first failure wins, cheapest first):
    `EXTENSION` → `EMPTY` (`byteLength === 0`) → `TOO_LARGE` (`> maxBytes`) → `NOT_DXF_CONTENT`.
    **Both branches carry `sanitizedName`** — so the UI can show `foo.dxf` for a _rejected_
    `../../foo.dxf` without R4/R5 sanitizing again or ever handling the raw name. `FileRejectionReason`
    is a **stable code**; the i18n-key mapping lives with the transport (R4/R5), same as
    `projectErrorPresentation`.
- **Request-level count — `validateFileCount(count, limits)`.** Rejects an empty batch and one over
  `maxFiles` (never truncates — parent doc). Named for exactly what it checks today; if batch-level
  rules grow (total bytes, duplicate filenames), they consolidate into a batch validator here
  rather than sprawling — but that arrives with the rule that needs it (YAGNI).
- **`projectId` param — a standalone `projectIdParamSchema`** (no namespace object — consistent with
  the standalone function exports above, and tree-shakeable): `z.object({ projectId: z.cuid() })`.
  Checked before any DB round-trip (reuses FT-020's cuid convention; the payload targets `projectId`).
- **Limits are injected, not read from env inside the validator.** `validateUploadFile` /
  `validateFileCount` take an `UploadLimits` argument. This keeps the module pure and lets unit
  tests pass tiny bounds (e.g. `maxBytes: 10`) instead of allocating 25 MB buffers — the same
  discipline as injecting `now` into `ProjectService`. R4 passes the env-derived limits at the
  call site.
- **Limits are configurable via env (locked decision, not magic values).** `config/env.ts` gains
  `MAX_UPLOAD_BYTES` (default `26214400` = 25 MB) and `MAX_UPLOAD_FILES` (default `20`), both
  `z.coerce.number().int().positive()` with defaults — so a deploy can tune them without a code
  change, and dev/test/CI need no new vars. Documented in `.env.example`.

```ts
export const DXF_SNIFF_BYTES = 1024

export interface UploadLimits {
  readonly maxBytes: number
  readonly maxFiles: number
}
export type FileRejectionReason = "EXTENSION" | "EMPTY" | "TOO_LARGE" | "NOT_DXF_CONTENT"

export const projectIdParamSchema = z
  .object({ projectId: z.cuid({ message: "validation.projectIdInvalid" }) })
  .strip()

export function hasDxfExtension(filename: string): boolean
export function sniffDxf(bytes: Uint8Array): boolean
export function sanitizeFilename(filename: string): string

// Both branches carry the sanitized display name.
export function validateUploadFile(
  input: { filename: string; bytes: Uint8Array },
  limits: UploadLimits,
): Result<{ sanitizedName: string }, { reason: FileRejectionReason; sanitizedName: string }>

export function validateFileCount(
  count: number,
  limits: UploadLimits,
): Result<void, "NO_FILES" | "TOO_MANY_FILES">
```

---

## Commit 1 — validators module + configurable limits + unit tests

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/config/env.ts` — add `MAX_UPLOAD_BYTES` (`z.coerce.number().int().positive().default(26214400)`)
   and `MAX_UPLOAD_FILES` (`z.coerce.number().int().positive().default(20)`). Update `.env.example`.
2. `src/modules/uploads/validators/upload-validators.ts` — the primitives (`hasDxfExtension`,
   `sniffDxf`, `sanitizeFilename`), `validateUploadFile`, `validateFileCount`,
   `projectIdParamSchema`, the `DXF_SNIFF_BYTES` const, and the `UploadLimits` /
   `FileRejectionReason` types.
3. `src/modules/uploads/validators/index.ts` — barrel (re-export the functions + types).
4. Unit tests (see Test Requirements) — the load-bearing suite for this R.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat(uploads): add upload validators and configurable size/count limits
```

---

## Edge Cases

- **Uppercase / mixed-case `.DXF`** → accepted (case-insensitive extension).
- **`.dxf` extension but non-DXF bytes** (renamed `.pdf`/`.zip`) → `NOT_DXF_CONTENT`.
- **Real DXF bytes but wrong extension** (`.txt`) → `EXTENSION` (allowlist is first; we do not
  rescue by content — the extension is a cheap, deterministic first gate).
- **0-byte file** (`bytes.byteLength === 0`) → `EMPTY` (before the content sniff, which would
  also fail) — the response still carries the sanitized name.
- **A rejected file still returns its sanitized name** → the UI shows `foo.dxf`, never the raw
  `../../foo.dxf`, in the rejection list.
- **Exactly `maxBytes`** → accepted; `maxBytes + 1` → `TOO_LARGE` (boundary pinned in tests).
- **Filename with path segments / control chars** (`../../etc/passwd`, `a�b.dxf`) →
  sanitized to a bare, printable basename; never used to build a key (defence-in-depth with R2's
  server-generated keys).
- **Filename that sanitizes to empty** (all control chars) → `"upload.dxf"` fallback.
- **Empty batch** (`count === 0`) → `NO_FILES`; **> `maxFiles`** → `TOO_MANY_FILES` (never a
  silent truncation).
- **Non-cuid `projectId`** → rejected by `projectIdParamSchema` before any DB/storage work.
- **BOM / leading whitespace before the ASCII DXF header** → tolerated by the sniff.

---

## Test Requirements

### Unit (Vitest) — the load-bearing suite for R3

- `hasDxfExtension` — accepts `.dxf`/`.DXF`/` x.dxf`; rejects `.dwg`, `.dxf.exe`, no extension.
- `sniffDxf` — accepts an ASCII `0\nSECTION…` and a binary-sentinel buffer (and a BOM-prefixed
  ASCII header); rejects PDF/ZIP/random bytes and an empty buffer.
- `sanitizeFilename` — strips path (`../`, `a\\b\\c.dxf` → `c.dxf`), removes control chars,
  bounds length, and falls back to `upload.dxf` when nothing survives.
- `validateUploadFile` — accepts a valid file (returns the sanitized name); rejects with the
  **correct precedence** (`EXTENSION` before `EMPTY` before `TOO_LARGE` before `NOT_DXF_CONTENT`);
  size boundary at exactly `maxBytes` derived from `bytes.byteLength` (injected small limit, e.g.
  `maxBytes: 10`); **the error branch also returns `sanitizedName`** (a `../../foo.dxf` rejected
  for content still reports `foo.dxf`).
- `validateFileCount` — `0` → `NO_FILES`; `maxFiles` → ok; `maxFiles + 1` → `TOO_MANY_FILES`.
- `projectIdParamSchema` — accepts a cuid; rejects a non-cuid / empty.
- **env limits** — `MAX_UPLOAD_BYTES` / `MAX_UPLOAD_FILES` default when unset; a provided value
  coerces from string (env vars are strings) and rejects a non-positive/non-integer value.

### Integration

- _None_ — R3 is pure functions; no DB/storage/transport.

### E2E

- _None at R3._

---

## Definition of Done for R3

- [x] `modules/uploads/validators/` exposes `hasDxfExtension`, `sniffDxf`, `sanitizeFilename`,
      `validateUploadFile`, `validateFileCount`, `projectIdParamSchema`, `DXF_SNIFF_BYTES`, and the
      `UploadLimits` / `FileRejectionReason` types (standalone exports, no namespace) — pure, no
      env/I/O import.
- [x] Input is plain primitives (`{ filename, bytes }`, no `size`); the gate is extension + size
      (from `bytes.byteLength`) + count + content sniff; MIME is never consulted.
- [x] Rejection precedence fixed (`EXTENSION` → `EMPTY` → `TOO_LARGE` → `NOT_DXF_CONTENT`),
      returns a stable code, and **both branches carry `sanitizedName`** (no i18n coupling).
- [x] Limits **injected** into the validators; `config/env` adds configurable `MAX_UPLOAD_BYTES`
      (25 MB) + `MAX_UPLOAD_FILES` (20) with defaults; `.env.example` documented.
- [x] Unit suite covers every primitive + precedence + the size/count boundaries + the env
      defaults/coercion (19 validator + 4 env cases).
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` (282) pass.

**Status: R3 COMPLETE (2026-07-04) — single commit shipped: pure validators module + configurable
env limits + 23 tests (19 validator, incl. BOM + precedence + boundaries; +4 env). 282 tests
green, build + format clean. Uncommitted.**

> **Implementation notes (deviations from the sketch, all safe):** the ASCII sniff decodes UTF-8
> (BOM-stripping, non-fatal) rather than latin1 — a latin1 decode turns a UTF-8 BOM into three
> chars, so `﻿` would never match; UTF-8's built-in BOM strip is correct and simpler. Regex
> literals use explicit escapes (`\x00-\x1f\x7f`, no raw control bytes in source).

> **Next:** R4 — `UploadService` (validate → store → persist → advance) + the `UploadedFile`
> repository, consuming these validators, the R2 `StorageService`, and `ProjectService`.
