// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"

const sendVerificationEmail = vi.fn()
vi.mock("@/lib/auth-client", () => ({
  authClient: { sendVerificationEmail: (...args: unknown[]) => sendVerificationEmail(...args) },
}))

const { ResendVerificationForm } = await import("./resend-verification-form")

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const renderForm = (defaultEmail?: string) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ResendVerificationForm defaultEmail={defaultEmail} />
    </NextIntlClientProvider>,
  )

describe("ResendVerificationForm", () => {
  it("prefills the email from the page", () => {
    renderForm("ada@example.com")
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("ada@example.com")
  })

  it("shows the confirmation when the account needs verification", async () => {
    sendVerificationEmail.mockResolvedValue({ error: null })
    const user = userEvent.setup()
    renderForm()
    await user.type(screen.getByLabelText("Email"), "ada@example.com")
    await user.click(screen.getByRole("button", { name: "Resend verification email" }))
    await waitFor(() => expect(screen.getByText("Check your email")).toBeTruthy())
    // Same callbackURL as RegisterForm's signUp.email — both entry points stay aligned.
    expect(sendVerificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({ callbackURL: "http://localhost:3000/login?verified=1" }),
    )
  })

  it("shows the SAME confirmation on error (non-enumerating)", async () => {
    sendVerificationEmail.mockResolvedValue({ error: { code: "USER_NOT_FOUND" } })
    const user = userEvent.setup()
    renderForm()
    await user.type(screen.getByLabelText("Email"), "ghost@example.com")
    await user.click(screen.getByRole("button", { name: "Resend verification email" }))
    await waitFor(() => expect(screen.getByText("Check your email")).toBeTruthy())
  })
})
