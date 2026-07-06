import type { PartErrorCode } from "./services/parse.service"

/**
 * Presentation for each {@link PartErrorCode} (FT-040 · R4) — the **single** source both transports
 * read in R5: API routes take `.status` (HTTP), Server Actions / UI take `.key` (an i18n key under the
 * `parts` namespace). Mirrors `uploadErrorPresentation` / `projectErrorPresentation`.
 *
 * `satisfies Record<PartErrorCode, …>` makes a new code fail to compile until it has a presentation.
 * **Non-enumerating:** `NOT_FOUND` covers *missing == foreign*, so a route/action never reveals whether
 * a foreign file/project/part exists. Status choices: `TOO_COMPLEX → 413` (structurally too large even
 * within the byte cap), `PARSE_FAILED → 422` (well-formed request, unprocessable content),
 * `ALREADY_PARSING → 409` (one parse per file). `parseError` tokens stored on the file map through the
 * same `parts` namespace in the review UI (R6).
 */
export const partErrorPresentation = {
  NOT_FOUND: { status: 404, key: "errors.notFound" },
  ALREADY_PARSING: { status: 409, key: "errors.alreadyParsing" },
  PARSE_FAILED: { status: 422, key: "errors.parseFailed" },
  TOO_COMPLEX: { status: 413, key: "errors.tooComplex" },
  INVALID_FIELDS: { status: 400, key: "errors.invalidFields" },
  INTERNAL: { status: 500, key: "errors.generic" },
} satisfies Record<PartErrorCode, { status: number; key: string }>
