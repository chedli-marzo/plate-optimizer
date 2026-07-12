/**
 * Universal email payload. The app only knows this shape.
 */
export interface EmailPayload {
  to: string
  subject: string
  html: string
  text?: string
  replyTo?: string
}

/**
 * Universal result shape.
 */
export type EmailResult = { success: true } | { success: false; error: string }

/**
 * THE CONTRACT.
 * Any email library (Resend, SendGrid, Nodemailer, etc.) must implement this.
 */
export interface EmailProvider {
  send(payload: EmailPayload): Promise<EmailResult>
}
