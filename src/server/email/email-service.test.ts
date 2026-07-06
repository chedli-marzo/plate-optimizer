import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Logger } from "@/lib/logger-types"

import { createEmailService } from "./email-service"

const noopLogger: Logger = {
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  child: vi.fn(() => noopLogger),
}

/** Minimal Resend test double — only the `emails.send` path the service uses. */
const makeResend = (send: ReturnType<typeof vi.fn>) =>
  ({ emails: { send } }) as unknown as Parameters<typeof createEmailService>[0]["resend"]

const params = { to: "user@example.com", url: "https://app.example.com/verify?token=x" }

describe("EmailService", () => {
  beforeEach(() => vi.clearAllMocks())

  it("sends and returns ok on success", async () => {
    const send = vi.fn().mockResolvedValue({ data: { id: "email_1" }, error: null })
    const service = createEmailService({
      resend: makeResend(send),
      from: "no-reply@x.io",
      logger: noopLogger,
    })

    const result = await service.sendVerificationEmail(params)

    expect(result.ok).toBe(true)
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "no-reply@x.io",
        to: params.to,
        subject: "Verify your email address",
        html: expect.stringContaining(params.url),
      }),
    )
  })

  it("sends the email-change notification with its own subject", async () => {
    const send = vi.fn().mockResolvedValue({ data: { id: "email_2" }, error: null })
    const service = createEmailService({
      resend: makeResend(send),
      from: "no-reply@x.io",
      logger: noopLogger,
    })

    const result = await service.sendEmailChangeNotification(params)

    expect(result.ok).toBe(true)
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: params.to, subject: "Your email is being changed" }),
    )
  })

  it("maps a Resend API error to err(SEND_FAILED) and logs it", async () => {
    const send = vi
      .fn()
      .mockResolvedValue({ data: null, error: { name: "validation_error", message: "bad" } })
    const service = createEmailService({
      resend: makeResend(send),
      from: "f@x.io",
      logger: noopLogger,
    })

    const result = await service.sendPasswordResetEmail(params)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe("SEND_FAILED")
    expect(noopLogger.error).toHaveBeenCalled()
  })

  it("treats a malformed/empty response (no data, no error) as err", async () => {
    const send = vi.fn().mockResolvedValue({ data: null, error: null })
    const service = createEmailService({
      resend: makeResend(send),
      from: "f@x.io",
      logger: noopLogger,
    })

    const result = await service.sendVerificationEmail(params)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe("SEND_FAILED")
  })

  it("never throws — an unexpected throw becomes err(UNKNOWN)", async () => {
    const send = vi.fn().mockRejectedValue(new Error("network down"))
    const service = createEmailService({
      resend: makeResend(send),
      from: "f@x.io",
      logger: noopLogger,
    })

    const result = await service.sendVerificationEmail(params)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe("UNKNOWN")
  })
})
