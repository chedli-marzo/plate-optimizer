import type { RejectedItem } from "./services/upload.service"

/**
 * Per-file rejection reason → i18n key (FT-030 · R5), under the `uploads` namespace. Kept in its
 * **own** file, separate from `map-upload-error.ts`: whole-request error presentation (HTTP status +
 * key) and per-file reason presentation are unrelated concerns, and the reason set grows on its own
 * as new validation rules land. R6 renders `rejected[]` through this.
 *
 * `satisfies Record<…>` makes a new reason fail to compile until it has a key here.
 */
export const uploadReasonKey = (reason: RejectedItem["reason"]): string => reasonKeys[reason]

const reasonKeys = {
  EXTENSION: "reasons.extension",
  EMPTY: "reasons.empty",
  TOO_LARGE: "reasons.tooLarge",
  NOT_DXF_CONTENT: "reasons.notDxfContent",
  STORAGE: "reasons.storage",
} satisfies Record<RejectedItem["reason"], string>
