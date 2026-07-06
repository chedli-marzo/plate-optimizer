import "server-only"

import type { Resend } from "resend"

import { env } from "@/config/env"
import { DEFAULT_LOCALE, type Locale } from "@/i18n/config"
import type { Logger } from "@/lib/logger-types"
import { logger as serverLogger } from "@/server/observability/logger"
import { type Result, err, ok } from "@/server/result"

import { resend } from "./client"
import { type EmailError, emailError } from "./errors"
import { renderEmailChangeNotification } from "./render/email-change"
import { renderPasswordResetEmail } from "./render/reset-password"
import { renderVerificationEmail } from "./render/verification"

/** Parameters shared by every transactional send. `locale` defaults to the app default. */
export interface SendEmailParams {
  readonly to: string
  readonly url: string
  readonly locale?: Locale
}

export interface EmailService {
  sendVerificationEmail(params: SendEmailParams): Promise<Result<void, EmailError>>
  sendPasswordResetEmail(params: SendEmailParams): Promise<Result<void, EmailError>>
  sendEmailChangeNotification(params: SendEmailParams): Promise<Result<void, EmailError>>
}

interface EmailServiceDeps {
  readonly resend: Resend
  readonly from: string
  readonly logger: Logger
}

/** A short, non-sensitive tag for logs — never the recipient, URL, subject, or HTML. */
type EmailKind = "verification" | "reset_password" | "email_change"

/**
 * EmailService (FT-010 · R4, ADR-010) — **transport only**.
 *
 * Maps an event to its render function, then sends the resulting `{ subject, html }`
 * via Resend. Returns `Result` and **never throws**: Resend API errors, malformed/empty
 * responses, and unexpected throws all become `err(EmailError)` and are logged (never
 * tokens, URLs, subjects, HTML, or raw responses). No retries — recovery is user-driven
 * (resend in R7). The only module that touches the Resend SDK.
 */
export function createEmailService({ resend, from, logger }: EmailServiceDeps): EmailService {
  async function transport(
    kind: EmailKind,
    to: string,
    subject: string,
    html: string,
  ): Promise<Result<void, EmailError>> {
    try {
      const { data, error } = await resend.emails.send({ from, to, subject, html })

      if (error) {
        logger.error("email send failed", { event: "email_send_failed", kind, reason: error.name })
        return err(emailError("SEND_FAILED", error))
      }
      if (!data?.id) {
        logger.error("email send returned no id", { event: "email_send_failed", kind })
        return err(emailError("SEND_FAILED"))
      }

      return ok(undefined)
    } catch (cause) {
      logger.error("email send threw", { event: "email_send_failed", kind })
      return err(emailError("UNKNOWN", cause))
    }
  }

  return {
    async sendVerificationEmail({ to, url, locale = DEFAULT_LOCALE }) {
      const { subject, html } = await renderVerificationEmail(locale, url)
      return transport("verification", to, subject, html)
    },
    async sendPasswordResetEmail({ to, url, locale = DEFAULT_LOCALE }) {
      const { subject, html } = await renderPasswordResetEmail(locale, url)
      return transport("reset_password", to, subject, html)
    },
    async sendEmailChangeNotification({ to, url, locale = DEFAULT_LOCALE }) {
      const { subject, html } = await renderEmailChangeNotification(locale, url)
      return transport("email_change", to, subject, html)
    },
  }
}

/** App-wide singleton wired to the real Resend client, verified sender, and server logger. */
export const emailService = createEmailService({
  resend,
  from: env.EMAIL_FROM,
  logger: serverLogger,
})
