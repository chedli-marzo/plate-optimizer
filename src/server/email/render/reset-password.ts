import { type Locale } from "@/i18n/config"

import { renderAuthActionEmail, type RenderedEmail } from "./render-auth-email"

/** Build the localized password-reset email (subject + HTML) for the given reset URL. */
export function renderPasswordResetEmail(locale: Locale, url: string): Promise<RenderedEmail> {
  return renderAuthActionEmail(locale, "email.resetPassword", url)
}
