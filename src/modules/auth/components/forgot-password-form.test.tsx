// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"

const requestPasswordReset = vi.fn()
vi.mock("@/lib/auth-client", () => ({
  authClient: { requestPasswordReset: (...args: unknown[]) => requestPasswordReset(...args) },
}))

const { ForgotPasswordForm } = await import("./forgot-password-form")

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const renderForm = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ForgotPasswordForm />
    </NextIntlClientProvider>,
  )

const submit = async () => {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText("Email"), "ada@example.com")
  await user.click(screen.getByRole("button", { name: "Send reset link" }))
}

describe("ForgotPasswordForm", () => {
  it("shows the confirmation state when the account exists", async () => {
    requestPasswordReset.mockResolvedValue({ error: null })
    renderForm()
    await submit()
    await waitFor(() => expect(screen.getByText("Check your email")).toBeTruthy())
  })

  it("shows the SAME confirmation when the account does not exist (non-enumerating)", async () => {
    requestPasswordReset.mockResolvedValue({ error: { code: "USER_NOT_FOUND" } })
    renderForm()
    await submit()
    await waitFor(() => expect(screen.getByText("Check your email")).toBeTruthy())
  })
})
