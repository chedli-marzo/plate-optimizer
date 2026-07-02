import "server-only"

export { emailService, createEmailService } from "./email-service"
export type { EmailService, SendEmailParams } from "./email-service"
export type { EmailError, EmailErrorCode } from "./errors"
