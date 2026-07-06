import { type Locale } from "@/i18n/config"

import { renderAuthActionEmail, type RenderedEmail } from "./render-auth-email"

/**
 * Build the localized email-change **notification** (R9), sent to the user's current (old)
 * address as a security heads-up when a change is requested. `url` points at sign-in so the
 * owner can review their account if the request wasn't theirs.
 */
export function renderEmailChangeNotification(locale: Locale, url: string): Promise<RenderedEmail> {
  return renderAuthActionEmail(locale, "email.emailChange", url)
}
