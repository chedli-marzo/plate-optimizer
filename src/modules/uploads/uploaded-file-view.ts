import type { FileStatus, UploadedFile } from "@/server/db"

/**
 * The client-safe projection of an `UploadedFile` (FT-030 · R5). The list route and R6's Server
 * Component both render this shape — never the raw row — so the **`storageKey` never crosses to a
 * client**: it's an opaque, private-bucket object path a REST client can't use and shouldn't couple
 * to. `parseError` **does** cross (FT-040 · R6): a user-safe token
 * (`UNREADABLE`/`TOO_COMPLEX`/`PARSER_ERROR`), never a `cause` or a stack, surfaced only for a FAILED
 * file and mapped to a label via `parseErrorPresentation`. View-shaping is an edge concern;
 * `UploadService` still returns full rows.
 *
 * Named `UploadedFileView` (not `FileView`) to stay unambiguous once FT-040 introduces parsed
 * entities. `createdAt` keeps the row's field name (ISO string over the wire); the UI labels it
 * "Uploaded".
 */
export interface UploadedFileView {
  readonly id: string
  readonly name: string
  readonly sizeBytes: number
  readonly status: FileStatus
  /** FT-040 · R6 — user-safe FAILED-parse token; mapped via `parseErrorPresentation`. `null` unless FAILED. */
  readonly parseError: string | null
  readonly createdAt: string
}

export function toUploadedFileView(file: UploadedFile): UploadedFileView {
  return {
    id: file.id,
    name: file.originalName,
    sizeBytes: file.sizeBytes,
    status: file.status,
    parseError: file.parseError,
    createdAt: file.createdAt.toISOString(),
  }
}
