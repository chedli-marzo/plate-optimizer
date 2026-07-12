import type { PartsKey } from "./parts-key"

/**
 * Presentation for a FAILED file's `parseError` token (FT-040 · R6) — the user-safe enum R4's
 * `markFailed` writes onto `UploadedFile.parseError` (`UNREADABLE` / `TOO_COMPLEX` / `PARSER_ERROR`),
 * mapped to a `parts.parseError.*` label for the review UI.
 *
 * **The parts module owns parse semantics**, so this token→label map lives here rather than in
 * `uploads`. `satisfies Record<…>` keeps it total: a new token fails to compile until it has an entry.
 * A `null`/unknown token is handled by the consumer (falls back to `parts.errors.generic`) — never the
 * raw token.
 */
export type ParseErrorToken = "UNREADABLE" | "TOO_COMPLEX" | "PARSER_ERROR"

export const parseErrorPresentation = {
  UNREADABLE: { key: "parts.parseError.unreadable" },
  TOO_COMPLEX: { key: "parts.parseError.tooComplex" },
  PARSER_ERROR: { key: "parts.parseError.parserError" },
} satisfies Record<ParseErrorToken, { key: PartsKey }>
