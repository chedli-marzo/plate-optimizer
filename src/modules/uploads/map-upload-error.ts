import type { UploadErrorCode } from "./services/upload.service"

/**
 * Presentation for each {@link UploadErrorCode} (FT-030 · R4) — the **single** source both
 * transports read: API routes take `.status` (HTTP), Server Actions / UI take `.key` (an i18n key
 * under the `uploads` namespace). Mirrors `projectErrorPresentation`.
 *
 * `satisfies Record<UploadErrorCode, …>` makes a new code fail to compile until it has a
 * presentation here. **Non-enumerating:** `NOT_FOUND` covers *missing == foreign*, so a
 * route/action never reveals whether a foreign project/file exists. Per-file rejection reasons are
 * **not** here — they ride in the `rejected[]` payload (R4).
 */
export const uploadErrorPresentation = {
  NOT_FOUND: { status: 404, key: "errors.notFound" },
  NO_FILES: { status: 400, key: "errors.noFiles" },
  TOO_MANY_FILES: { status: 400, key: "errors.tooManyFiles" },
  INTERNAL: { status: 500, key: "errors.generic" },
} satisfies Record<UploadErrorCode, { status: number; key: string }>
