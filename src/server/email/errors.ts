/**
 * Normalized email error (FT-010 · R4).
 *
 * `EmailService` never throws across its boundary — it maps transport failures (Resend
 * API errors, malformed responses, unexpected throws) to this closed set, so callers
 * pattern-match instead of inspecting Resend internals. `message` is a safe, generic
 * string; the original error is kept on `cause` for server-side logging only and must
 * never be sent to a client. Mirrors `DbError` in `src/server/db/errors.ts`.
 */
export type EmailErrorCode = "SEND_FAILED" | "UNKNOWN"

export interface EmailError {
  readonly code: EmailErrorCode
  readonly message: string
  readonly cause?: unknown
}

const MESSAGES: Record<EmailErrorCode, string> = {
  SEND_FAILED: "The email could not be sent.",
  UNKNOWN: "An unexpected error occurred while sending email.",
}

export const emailError = (code: EmailErrorCode, cause?: unknown): EmailError => ({
  code,
  message: MESSAGES[code],
  cause,
})
