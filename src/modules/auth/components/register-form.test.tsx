// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"

const signUpEmail = vi.fn()
vi.mock("@/lib/auth-client", () => ({
  signUp: { email: (...args: unknown[]) => signUpEmail(...args) },
}))

// Imported after the mock is registered.
const { RegisterForm } = await import("./register-form")

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const renderForm = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <RegisterForm />
    </NextIntlClientProvider>,
  )

const fillValid = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByLabelText("Name"), "Ada Lovelace")
  await user.type(screen.getByLabelText("Email"), "ada@example.com")
  await user.type(screen.getByLabelText("Password"), "correct horse battery")
}

describe("RegisterForm", () => {
  it("renders the labelled fields and submit", () => {
    renderForm()
    expect(screen.getByLabelText("Name")).toBeTruthy()
    expect(screen.getByLabelText("Email")).toBeTruthy()
    expect(screen.getByLabelText("Password")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Create account" })).toBeTruthy()
  })

  it("shows validation errors and does not call signUp on invalid submit", async () => {
    const user = userEvent.setup()
    renderForm()

    await user.click(screen.getByRole("button", { name: "Create account" }))

    expect(await screen.findByText("Password must be at least 12 characters.")).toBeTruthy()
    expect(signUpEmail).not.toHaveBeenCalled()
  })

  it("maps a Better Auth error to a localized non-field message", async () => {
    signUpEmail.mockResolvedValue({ error: { code: "USER_ALREADY_EXISTS" } })
    const user = userEvent.setup()
    renderForm()

    await fillValid(user)
    await user.click(screen.getByRole("button", { name: "Create account" }))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("already exists")
  })

  it("shows the verify-email notice on success", async () => {
    signUpEmail.mockResolvedValue({ error: null })
    const user = userEvent.setup()
    renderForm()

    await fillValid(user)
    await user.click(screen.getByRole("button", { name: "Create account" }))

    await waitFor(() => expect(screen.getByText("Check your email")).toBeTruthy())
    expect(signUpEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Ada Lovelace",
        email: "ada@example.com",
        password: "correct horse battery",
        callbackURL: "http://localhost:3000/login?verified=1",
      }),
    )
  })
})
