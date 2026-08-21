import type { NestingErrorCode } from "./services/nesting.service"

/**
 * Presentation for each {@link NestingErrorCode} (FT-060 · R3) — the **single** source both transports
 * read in R4: API routes take `.status` (HTTP), Server Actions / UI take `.key` (an i18n key under the
 * `nesting` namespace). Mirrors `partErrorPresentation` / `nestingParamsErrorPresentation`.
 *
 * `satisfies Record<NestingErrorCode, …>` makes a new code fail to compile until it has a presentation.
 * **Non-enumerating:** `NOT_FOUND` covers *missing == foreign*, so a route/action never reveals whether
 * a foreign project/job exists. Status choices: `NOT_READY → 409` (project not nesting-ready — no
 * confirmed parts), `PART_TOO_LARGE → 422` (a valid request, but a part can't fit the sheet — an
 * unprocessable run), `TOO_COMPLEX → 413` (over the part-count cap). A `FAILED` job's `error` token
 * (`PART_TOO_LARGE`) maps through the same `nesting` namespace in the job summary (R5).
 */
export const nestingErrorPresentation = {
  NOT_FOUND: { status: 404, key: "errors.notFound" },
  NOT_READY: { status: 409, key: "errors.notReady" },
  MIXED_MATERIAL_THICKNESS: { status: 422, key: "errors.mixedMaterialThickness" },
  PART_TOO_LARGE: { status: 422, key: "errors.partTooLarge" },
  TOO_COMPLEX: { status: 413, key: "errors.tooComplex" },
  QUOTA_EXCEEDED: { status: 403, key: "errors.quotaExceeded" },
  ACCURATE_REQUIRES_PRO: { status: 403, key: "errors.accurateRequiresPro" },
  INTERNAL: { status: 500, key: "errors.generic" },
} satisfies Record<NestingErrorCode, { status: number; key: string }>
