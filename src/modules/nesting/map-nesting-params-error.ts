import type { NestingParamsErrorCode } from "./services/nesting-parameters.service"

/**
 * Presentation for each {@link NestingParamsErrorCode} (FT-050 · R2) — the **single** source both
 * transports read in R3: API routes take `.status` (HTTP), Server Actions / UI take `.key` (an i18n
 * key under the `nesting` namespace). Mirrors `partErrorPresentation` / `projectErrorPresentation`.
 *
 * `satisfies Record<NestingParamsErrorCode, …>` makes a new code fail to compile until it has a
 * presentation. **Non-enumerating:** `NOT_FOUND` covers *missing == foreign*, so a route/action never
 * reveals whether a foreign project exists.
 */
export const nestingParamsErrorPresentation = {
  NOT_FOUND: { status: 404, key: "errors.notFound" },
  INVALID_FIELDS: { status: 400, key: "errors.invalidFields" },
  INTERNAL: { status: 500, key: "errors.generic" },
} satisfies Record<NestingParamsErrorCode, { status: number; key: string }>
