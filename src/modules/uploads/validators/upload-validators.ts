import { z } from "zod"

import { err, ok, type Result } from "@/server/result"

/**
 * Upload input validation (FT-030 · R3) — the **fail-closed** contract deciding whether a file
 * is acceptable _before_ any byte reaches storage. Pure + framework-free (no I/O, no env, no
 * Prisma): the single source of truth for the route + Server Action (R5); `UploadService` (R4)
 * orchestrates it into the partial-success pipeline.
 *
 * The gate is **extension + size + count + content sniff — never the client MIME** (that is a
 * recorded hint only, R1). Limits are **injected** (`UploadLimits`), not read from env here, so
 * the module stays pure and tests pass tiny bounds instead of 25 MB buffers. Error `message`s on
 * the Zod param are i18n **keys** (`validation.*`) in the `uploads` namespace; the per-file
 * `FileRejectionReason` is a stable code whose i18n mapping lives with the transport (R4/R5).
 */

/** Bytes of the file head inspected by {@link sniffDxf}. Explicit, not a mystery "~1 KB". */
export const DXF_SNIFF_BYTES = 1024

/**
 * Content-Type the server **assigns** to the stored object in R2 — always `application/dxf`, never
 * copied from the client hint (which is recorded only in `UploadedFile.mimeType`). The validator
 * proves the bytes are DXF; the service then assigns this type unconditionally. A future format
 * changes this one constant, not a literal scattered across the service.
 */
export const DXF_CONTENT_TYPE = "application/dxf"

/** The binary-DXF file signature (AutoCAD). */
const BINARY_DXF_SENTINEL = "AutoCAD Binary DXF"

// ASCII DXF opener: optional leading whitespace, then group code `0`, then `SECTION`. A leading
// UTF-8 BOM is stripped by the (BOM-aware) UTF-8 TextDecoder before this runs, so it isn't matched here.
const ASCII_DXF_OPENER = /^\s*0\s+SECTION/
// Control characters (C0 range + DEL) stripped from untrusted filenames.
const CONTROL_CHARS = /[\x00-\x1f\x7f]/g

export interface UploadLimits {
  readonly maxBytes: number
  readonly maxFiles: number
}

export type FileRejectionReason = "EXTENSION" | "EMPTY" | "TOO_LARGE" | "NOT_DXF_CONTENT"

/** Route/query param — a cuid `projectId`, checked before any DB round-trip (FT-020 convention). */
export const projectIdParamSchema = z
  .object({ projectId: z.cuid({ message: "validation.projectIdInvalid" }) })
  .strip()

export type ProjectIdParam = z.infer<typeof projectIdParamSchema>

/** Case-insensitive `.dxf` extension (the only MVP format). */
export function hasDxfExtension(filename: string): boolean {
  return /\.dxf$/i.test(filename.trim())
}

/**
 * Best-effort DXF content sniff over the first {@link DXF_SNIFF_BYTES}: the ASCII opener (group
 * code `0` then `SECTION`, tolerating a leading BOM/whitespace) or the binary sentinel. Enough to
 * reject a renamed non-DXF before storage; deep structural validation is the parser's job (FT-040).
 */
export function sniffDxf(bytes: Uint8Array): boolean {
  // UTF-8 decoder (default): non-fatal (invalid bytes → U+FFFD, never throws) and strips a
  // leading BOM. The binary sentinel is ASCII, so it survives the decode intact.
  const head = new TextDecoder().decode(bytes.subarray(0, DXF_SNIFF_BYTES))
  if (head.startsWith(BINARY_DXF_SENTINEL)) return true
  return ASCII_DXF_OPENER.test(head)
}

/**
 * Reduce a client filename to a safe, printable basename for display (`UploadedFile.originalName`).
 * Never used to build a storage key/path — R2's keys are server-generated. Strips path segments
 * (which also collapses `////foo.dxf` → `foo.dxf`) and control chars; bounds length; falls back to
 * `upload.dxf` if nothing survives.
 */
export function sanitizeFilename(filename: string): string {
  const basename = filename.split(/[/\\]/).pop() ?? filename
  const cleaned = basename.replace(CONTROL_CHARS, "").replace(/\s+/g, " ").trim().slice(0, 255)
  return cleaned || "upload.dxf"
}

/**
 * Per-file verdict. Fixed precedence, cheapest first: `EXTENSION` → `EMPTY` → `TOO_LARGE` →
 * `NOT_DXF_CONTENT`. Both branches carry `sanitizedName` so the UI shows a safe name even for a
 * rejected file and R4/R5 never handle the raw name. Size is `bytes.byteLength` — no separate
 * `size` (the route reads the whole file into `bytes`, so they can't diverge).
 */
export function validateUploadFile(
  input: { filename: string; bytes: Uint8Array },
  limits: UploadLimits,
): Result<{ sanitizedName: string }, { reason: FileRejectionReason; sanitizedName: string }> {
  const sanitizedName = sanitizeFilename(input.filename)
  const reject = (reason: FileRejectionReason) => err({ reason, sanitizedName })

  if (!hasDxfExtension(input.filename)) return reject("EXTENSION")
  if (input.bytes.byteLength === 0) return reject("EMPTY")
  if (input.bytes.byteLength > limits.maxBytes) return reject("TOO_LARGE")
  if (!sniffDxf(input.bytes)) return reject("NOT_DXF_CONTENT")

  return ok({ sanitizedName })
}

/**
 * Batch-level check. Today: the file count (empty batch / over the cap — never a silent
 * truncation). Future batch rules (total bytes, duplicate filenames) consolidate here when the
 * rule that needs them arrives.
 */
export function validateFileCount(
  count: number,
  limits: UploadLimits,
): Result<void, "NO_FILES" | "TOO_MANY_FILES"> {
  if (count === 0) return err("NO_FILES")
  if (count > limits.maxFiles) return err("TOO_MANY_FILES")
  return ok(undefined)
}
