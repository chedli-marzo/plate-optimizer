/**
 * Map a Better Auth client error to an i18n message key (FT-010 · R5).
 *
 * Centralized so forms never scatter `switch (error.code)`. Keys are relative to the
 * `auth` namespace (`errors.*`), resolved via `useTranslations("auth")`.
 *
 * **Non-enumerating:** unknown-email (`USER_NOT_FOUND`) and wrong-password
 * (`INVALID_EMAIL_OR_PASSWORD`) both map to the same `invalidCredentials` key, so login
 * never reveals whether an account exists. Unknown codes fall back to `generic`.
 */
const CODE_TO_KEY: Record<string, string> = {
  USER_ALREADY_EXISTS: "errors.emailExists",
  INVALID_EMAIL_OR_PASSWORD: "errors.invalidCredentials",
  USER_NOT_FOUND: "errors.invalidCredentials",
  EMAIL_NOT_VERIFIED: "errors.emailNotVerified",
  // Wrong *current* password on change-password (R9). Not an enumeration risk — it's the
  // authenticated user's own password — so a specific message is fine and better UX.
  INVALID_PASSWORD: "errors.invalidCurrentPassword",
  INVALID_TOKEN: "errors.invalidToken",
  INVALID_EMAIL: "errors.emailInvalid",
  PASSWORD_TOO_SHORT: "errors.passwordPolicy",
  PASSWORD_TOO_LONG: "errors.passwordPolicy",
}

// A rate-limit rejection (R10) is HTTP 429 with **no** error `code` (the body is just a
// message) — so it must be matched by status, not code, or it falls through to `generic`.
const HTTP_TOO_MANY_REQUESTS = 429

function codeToKey(code: string | null | undefined): string {
  const key = code ? CODE_TO_KEY[code] : undefined
  return key ?? "errors.generic"
}

/**
 * Map a Better Auth error to an i18n key. The **single** public mapper, shared by the
 * client forms (`BetterFetchError` → `{ status, code }` from `authClient`) and the server
 * (R9 Server Actions surface a normalized `{ code }` from an `APIError.body.code`).
 *
 * Status-aware: a `429` maps to `errors.tooManyRequests` (R10) regardless of code;
 * otherwise it maps by `code`, falling back to `generic`. Non-enumerating throughout.
 * Keys are relative to the `auth` namespace, resolved via `useTranslations("auth")`.
 */
export function mapAuthError(
  error: { status?: number | null; code?: string | null } | null | undefined,
): string {
  if (error?.status === HTTP_TOO_MANY_REQUESTS) return "errors.tooManyRequests"
  return codeToKey(error?.code)
}
