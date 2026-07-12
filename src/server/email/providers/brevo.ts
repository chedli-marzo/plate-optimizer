import type { EmailProvider, EmailPayload, EmailResult } from "../types"

/**
 * Brevo provider using native fetch. Zero external dependencies.
 * Docs: https://developers.brevo.com/reference/sendtransacemail
 */
export function createBrevoProvider(apiKey: string, from: string, fromName: string): EmailProvider {
  return {
    async send({ to, subject, html, text, replyTo }: EmailPayload): Promise<EmailResult> {
      try {
        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            accept: "application/json",
            "api-key": apiKey,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            sender: { name: fromName, email: from },
            to: [{ email: to }],
            subject,
            htmlContent: html,
            textContent: text,
            replyTo: replyTo ? { email: replyTo } : undefined,
          }),
        })

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}))
          return {
            success: false,
            error: errorData.message || errorData.error || `Brevo API error: ${response.status}`,
          }
        }

        return { success: true }
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : "Unknown error",
        }
      }
    },
  }
}
