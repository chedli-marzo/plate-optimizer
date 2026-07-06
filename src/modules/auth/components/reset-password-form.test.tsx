// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"

const resetPassword = vi.fn()
vi.mock("@/lib/auth-client", () => ({
  authClient: { resetPassword: (...args: unknown[]) => resetPassword(...args) },
}))

const replace = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn() }) }))

const { ResetPasswordForm } = await import("./reset-password-form")

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const renderForm = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ResetPasswordForm token="reset-token" />
    </NextIntlClientProvider>,
  )

const pw = "correct horse battery"

describe("ResetPasswordForm", () => {
  it("shows an inline error when passwords don't match and does not submit", async () => {
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText("Password"), pw)
    await user.type(screen.getByLabelText("Confirm password"), "something else entirely")
    await user.click(screen.getByRole("button", { name: "Update password" }))

    expect(await screen.findByText("Passwords don't match.")).toBeTruthy()
    expect(resetPassword).not.toHaveBeenCalled()
  })

  it("resets with the token and navigates to login on success", async () => {
    resetPassword.mockResolvedValue({ error: null })
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText("Password"), pw)
    await user.type(screen.getByLabelText("Confirm password"), pw)
    await user.click(screen.getByRole("button", { name: "Update password" }))

    await waitFor(() =>
      expect(resetPassword).toHaveBeenCalledWith({ newPassword: pw, token: "reset-token" }),
    )
    expect(replace).toHaveBeenCalledWith("/login")
  })

  it("maps an expired-token error to a localized message", async () => {
    resetPassword.mockResolvedValue({ error: { code: "INVALID_TOKEN" } })
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText("Password"), pw)
    await user.type(screen.getByLabelText("Confirm password"), pw)
    await user.click(screen.getByRole("button", { name: "Update password" }))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("This link is invalid or has expired.")
    expect(replace).not.toHaveBeenCalled()
  })

  it("ignores a second submit while the first is pending (one request)", async () => {
    let resolve: (v: { error: null }) => void = () => {}
    resetPassword.mockReturnValue(new Promise((r) => (resolve = r)))
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText("Password"), pw)
    await user.type(screen.getByLabelText("Confirm password"), pw)
    const button = screen.getByRole("button", { name: "Update password" }) as HTMLButtonElement
    await user.click(button)
    await waitFor(() => expect(button.disabled).toBe(true))
    await user.click(button)

    expect(resetPassword).toHaveBeenCalledTimes(1)
    resolve({ error: null })
  })
})
