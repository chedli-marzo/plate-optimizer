/**
 * In-memory mailbox for auth-flow integration tests (FT-010 · R11).
 *
 * The test Better Auth instance wires its `sendVerificationEmail` / `sendResetPassword`
 * hooks to {@link Mailbox.capture} instead of sending real email, so a test can pull the
 * token that would have been emailed and drive the next step of the flow. The `get*`
 * helpers read by recipient + kind rather than exposing a raw array, so tests read as
 * intent ("the latest verification link for Ada") and don't couple to capture order.
 */

export type CapturedEmailKind = "verification" | "reset"

export interface CapturedEmail {
  readonly kind: CapturedEmailKind
  readonly to: string
  readonly url: string
  /** The raw token Better Auth would have emailed — the reset token is a URL path segment,
   * not a query param, so we capture the hook's `token` argument directly. */
  readonly token: string
}

export interface Mailbox {
  capture(email: CapturedEmail): void
  getLatestVerification(to: string): CapturedEmail | undefined
  getLatestReset(to: string): CapturedEmail | undefined
  clear(): void
}

export function createMailbox(): Mailbox {
  const captured: CapturedEmail[] = []

  const latest = (kind: CapturedEmailKind, to: string): CapturedEmail | undefined =>
    captured.filter((email) => email.kind === kind && email.to === to).at(-1)

  return {
    capture(email) {
      captured.push(email)
    },
    getLatestVerification(to) {
      return latest("verification", to)
    },
    getLatestReset(to) {
      return latest("reset", to)
    },
    clear() {
      captured.length = 0
    },
  }
}
