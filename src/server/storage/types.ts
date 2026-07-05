import type { Result } from "@/server/result"

/**
 * Object-storage abstraction (FT-030 · R2).
 *
 * The single seam through which the app writes/removes bytes in object storage; no module
 * calls an S3 SDK directly (architecture §10, risk R10). Two drivers implement it — `r2`
 * (production) and `fs` (local dev + tests). See
 * docs/features/03-file-upload/R2-storage-service.md.
 */

/**
 * Boundary alias for a stored object's bytes. Currently `Uint8Array` (the server-mediated
 * upload reads the ≤25 MB file into memory — R3); widening to streams later is a one-line
 * change here, not a signature churn at every call site. `Uint8Array` also covers Node `Buffer`.
 */
export type StorageBody = Uint8Array

/**
 * Result of a successful `put`. A boundary contract (costlier to change than an impl detail),
 * so it carries backend metadata FT-040 may want (etag/checksum) without a later interface
 * break. FT-030 ignores it; the `fs` driver leaves it empty, the `r2` driver fills `etag`.
 */
export interface PutResult {
  readonly etag?: string
}

export interface StorageService {
  put(key: string, body: StorageBody, contentType: string): Promise<Result<PutResult, StorageError>>
  delete(key: string): Promise<Result<void, StorageError>>
  /**
   * Read a stored object's bytes (FT-040 · R2 — the read method FT-030 deferred), completing the
   * write/delete/read triad. Returns `NOT_FOUND` when the key resolves to no object (distinct from a
   * backend error): a DB row can exist while its object is gone, which the caller treats as a data
   * fault, not a user error. Format-agnostic — decoding (e.g. UTF-8 for DXF) is the caller's job.
   */
  get(key: string): Promise<Result<StorageBody, StorageError>>
}

/**
 * Closed set of storage failures, classified by **category** — never by matching a specific
 * SDK error name (that list rots). Credential/network/reachability → `SERVICE_UNAVAILABLE`;
 * a reached-backend write/delete/read failure → `WRITE_FAILED`/`DELETE_FAILED`/`READ_FAILED`;
 * a read whose key resolves to no object → `NOT_FOUND`; else `UNKNOWN`.
 */
export type StorageErrorCode =
  "WRITE_FAILED" | "DELETE_FAILED" | "READ_FAILED" | "NOT_FOUND" | "SERVICE_UNAVAILABLE" | "UNKNOWN"

/**
 * Normalized storage error. Follows the `DbError` shape: a safe generic `message` (never a raw
 * SDK/credentials string) plus `cause` kept for **server-side logging only** — never sent to a
 * client.
 */
export interface StorageError {
  readonly code: StorageErrorCode
  readonly message: string
  readonly cause?: unknown
}

const MESSAGES: Record<StorageErrorCode, string> = {
  WRITE_FAILED: "Failed to store the object.",
  DELETE_FAILED: "Failed to delete the object.",
  READ_FAILED: "Failed to read the object.",
  NOT_FOUND: "The requested object was not found.",
  SERVICE_UNAVAILABLE: "The storage backend is unreachable.",
  UNKNOWN: "An unexpected storage error occurred.",
}

export const storageError = (code: StorageErrorCode, cause?: unknown): StorageError => ({
  code,
  message: MESSAGES[code],
  cause,
})
