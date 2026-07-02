import { type Locale } from "@/i18n/config"

import { renderAuthActionEmail, type RenderedEmail } from "./render-auth-email"

/** Build the localized verification email (subject + HTML) for the given verify URL. */
export function renderVerificationEmail(locale: Locale, url: string): Promise<RenderedEmail> {
  return renderAuthActionEmail(locale, "email.verification", url)
}
