// src/server/email/index.ts
import "server-only"

import { render } from "@react-email/render"
import { logger } from "@/server/observability/logger"
import { err, ok, type Result } from "@/server/result"
import { getEmailClient } from "./client"

// Import your React Email templates
import { VerificationEmail } from "./templates/verification"
import { PasswordResetEmail } from "./templates/password-reset"
import { InvitationEmail } from "./templates/invitation"
import { EmailChangeEmail } from "./templates/email-change"

type EmailServiceError = { type: "SEND_FAILED"; message: string }

/**
 * ─── THE EMAIL SERVICE FACADE ──
 * The rest of the app imports THIS single object.
 */
export const emailService = {
  /**
   * Sends a verification email to a user.
   */
  async sendVerificationEmail({
    to,
    url,
  }: {
    to: string
    url: string
  }): Promise<Result<void, EmailServiceError>> {
    const html = await render(VerificationEmail({ url }))
    return executeSend({ to, subject: "Verify your email address", html })
  },

  /**
   * Sends a password reset email to a user.
   */
  sendPasswordResetEmail: async ({
    to,
    url,
  }: {
    to: string
    url: string
  }): Promise<Result<void, EmailServiceError>> => {
    const html = await render(PasswordResetEmail({ url }))
    return executeSend({ to, subject: "Reset your password", html })
  },

  /**
   * Notifies the user's current (old) address that an email change was requested — a security
   * heads-up sent best-effort by the settings action. `url` points the user at a review/login page.
   */
  async sendEmailChangeNotification({
    to,
    url,
  }: {
    to: string
    url: string
  }): Promise<Result<void, EmailServiceError>> {
    const html = await render(EmailChangeEmail({ url }))
    return executeSend({ to, subject: "Your email address change was requested", html })
  },

  /**
   * Sends an organization/team invitation email.
   */
  async sendInvitationEmail({
    to,
    organizationName,
    inviterName,
    invitationUrl,
  }: {
    to: string
    organizationName: string
    inviterName: string
    invitationUrl: string
  }): Promise<Result<void, EmailServiceError>> {
    const html = await render(
      InvitationEmail({
        organizationName,
        inviterName,
        invitationUrl,
      }),
    )
    return executeSend({
      to,
      subject: `You've been invited to join ${organizationName}`,
      html,
    })
  },

  /**
   * Raw send method for custom needs (e.g., billing receipts, marketing).
   */
  async sendRawEmail(payload: {
    to: string
    subject: string
    html: string
    text?: string
  }): Promise<Result<void, EmailServiceError>> {
    return executeSend(payload)
  },
}

// ─── Internal Execution Engine ────────────────────────────────────────────

async function executeSend(
  payload: Parameters<Awaited<ReturnType<typeof getEmailClient>>["send"]>[0],
): Promise<Result<void, EmailServiceError>> {
  try {
    const client = await getEmailClient()
    const result = await client.send(payload)

    if (!result.success) {
      // Never log the recipient (PII), subject, or HTML — only the event + a safe provider error.
      logger.error("Email send failed", {
        event: "email_send_failed",
        error: result.error,
      })
      return err({ type: "SEND_FAILED", message: result.error })
    }

    logger.info("Email sent successfully", { event: "email_sent" })

    return ok(undefined)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error"
    logger.error("Email service crashed", { event: "email_crashed", error: message })
    return err({ type: "SEND_FAILED", message })
  }
}
