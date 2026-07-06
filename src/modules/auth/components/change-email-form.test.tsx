// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"
import { ChangeEmailForm, type ChangeEmailActionResult } from "./change-email-form"

type Action = (input: { newEmail: string }) => Promise<ChangeEmailActionResult>

afterEach(cleanup)

const renderForm = (action: Action, currentEmail = "ada@example.com") =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ChangeEmailForm currentEmail={currentEmail} action={action} />
    </NextIntlClientProvider>,
  )

describe("ChangeEmailForm", () => {
  it("shows the current email and the new-email field", () => {
    renderForm(vi.fn())
    expect(screen.getByText("Current: ada@example.com")).toBeTruthy()
    expect(screen.getByLabelText("New email")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Change email" })).toBeTruthy()
  })

  it("submits a new address and shows the pending-confirmation status", async () => {
    const action = vi.fn(async () => ({ ok: true }) as ChangeEmailActionResult)
    const user = userEvent.setup()
    renderForm(action)

    await user.type(screen.getByLabelText("New email"), "grace@example.com")
    await user.click(screen.getByRole("button", { name: "Change email" }))

    await waitFor(() => expect(action).toHaveBeenCalledWith({ newEmail: "grace@example.com" }))
    const status = await screen.findByRole("status")
    expect(status.textContent).toContain("Check your new inbox")
  })

  it("blocks submit when the new email equals the current one", async () => {
    const action = vi.fn()
    const user = userEvent.setup()
    renderForm(action)

    await user.type(screen.getByLabelText("New email"), "ada@example.com")
    await user.click(screen.getByRole("button", { name: "Change email" }))

    await waitFor(() =>
      expect(screen.getByText("Enter an email different from your current one.")).toBeTruthy(),
    )
    expect(action).not.toHaveBeenCalled()
  })

  it("shows a server error when the action fails", async () => {
    const action = vi.fn(
      async () => ({ ok: false, error: "errors.generic" }) as ChangeEmailActionResult,
    )
    const user = userEvent.setup()
    renderForm(action)

    await user.type(screen.getByLabelText("New email"), "grace@example.com")
    await user.click(screen.getByRole("button", { name: "Change email" }))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Something went wrong. Please try again.")
  })
})
