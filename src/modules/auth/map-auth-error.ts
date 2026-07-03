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

/**
 * Map a Better Auth error **code** to an i18n key. The single source shared by the client forms
 * (`{ code }` from `authClient`) and the server (R9 Server Actions map an `APIError.body.code`
 * surfaced as a `Result` error). Unknown/absent codes fall back to `generic`.
 */
export function mapAuthErrorCode(code: string | null | undefined): string {
  const key = code ? CODE_TO_KEY[code] : undefined
  return key ?? "errors.generic"
}

export function mapAuthError(error: { code?: string } | null | undefined): string {
  return mapAuthErrorCode(error?.code)
}
