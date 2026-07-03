// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"
import { ChangePasswordForm, type ChangePasswordActionResult } from "./change-password-form"

type Action = (input: {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}) => Promise<ChangePasswordActionResult>

afterEach(cleanup)

const renderForm = (action: Action) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ChangePasswordForm action={action} />
    </NextIntlClientProvider>,
  )

const fill = async (
  user: ReturnType<typeof userEvent.setup>,
  values: { current: string; next: string; confirm: string },
) => {
  await user.type(screen.getByLabelText("Current password"), values.current)
  await user.type(screen.getByLabelText("New password"), values.next)
  await user.type(screen.getByLabelText("Confirm new password"), values.confirm)
}

describe("ChangePasswordForm", () => {
  it("renders the three password fields and submit", () => {
    renderForm(vi.fn())
    expect(screen.getByLabelText("Current password")).toBeTruthy()
    expect(screen.getByLabelText("New password")).toBeTruthy()
    expect(screen.getByLabelText("Confirm new password")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Change password" })).toBeTruthy()
  })

  it("submits and shows a success status when the action succeeds", async () => {
    const action = vi.fn(async () => ({ ok: true }) as ChangePasswordActionResult)
    const user = userEvent.setup()
    renderForm(action)

    await fill(user, {
      current: "old-password-123",
      next: "new-password-4567",
      confirm: "new-password-4567",
    })
    await user.click(screen.getByRole("button", { name: "Change password" }))

    await waitFor(() =>
      expect(action).toHaveBeenCalledWith({
        currentPassword: "old-password-123",
        newPassword: "new-password-4567",
        confirmPassword: "new-password-4567",
      }),
    )
    const status = await screen.findByRole("status")
    expect(status.textContent).toBe("Password changed.")
  })

  it("blocks submit when the confirmation doesn't match", async () => {
    const action = vi.fn()
    const user = userEvent.setup()
    renderForm(action)

    await fill(user, {
      current: "old-password-123",
      next: "new-password-4567",
      confirm: "different-89012",
    })
    await user.click(screen.getByRole("button", { name: "Change password" }))

    await waitFor(() => expect(screen.getByText("Passwords don't match.")).toBeTruthy())
    expect(action).not.toHaveBeenCalled()
  })

  it("shows the server error when the current password is wrong", async () => {
    const action = vi.fn(
      async () =>
        ({ ok: false, error: "errors.invalidCurrentPassword" }) as ChangePasswordActionResult,
    )
    const user = userEvent.setup()
    renderForm(action)

    await fill(user, {
      current: "wrong-password-1",
      next: "new-password-4567",
      confirm: "new-password-4567",
    })
    await user.click(screen.getByRole("button", { name: "Change password" }))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Your current password is incorrect.")
  })
})
