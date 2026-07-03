import { render } from "@react-email/render"
import { createTranslator } from "next-intl"

import { type Locale } from "@/i18n/config"
import { loadMessages } from "@/i18n/messages"

import { AuthActionEmail } from "../templates/auth-action-email"

/** A rendered email ready for transport: a subject line and its HTML body. */
export interface RenderedEmail {
  readonly subject: string
  readonly html: string
}

/**
 * Render layer (FT-010 · R4) — **presentation + i18n**, context-free.
 *
 * Resolves localized copy (subject **and** body) for an explicit `locale` via
 * next-intl's `createTranslator` (no request context needed) and renders the shared
 * template to HTML. Subjects are produced here, not in the template.
 */
export async function renderAuthActionEmail(
  locale: Locale,
  namespace: "email.verification" | "email.resetPassword" | "email.emailChange",
  url: string,
): Promise<RenderedEmail> {
  const messages = await loadMessages(locale)
  const t = createTranslator({ locale, messages, namespace })

  const subject = t("subject")
  const html = await render(
    <AuthActionEmail
      previewText={subject}
      heading={t("heading")}
      body={t("body")}
      ctaLabel={t("cta")}
      url={url}
      ignoreText={t("ignore")}
    />,
  )

  return { subject, html }
}
