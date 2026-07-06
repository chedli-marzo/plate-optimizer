// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"

const signInEmail = vi.fn()
vi.mock("@/lib/auth-client", () => ({
  signIn: { email: (...args: unknown[]) => signInEmail(...args) },
}))

const refresh = vi.fn()
const replace = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace }) }))

const { LoginForm } = await import("./login-form")

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const renderForm = (next?: string) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <LoginForm next={next} />
    </NextIntlClientProvider>,
  )

const fill = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByLabelText("Email"), "ada@example.com")
  await user.type(screen.getByLabelText("Password"), "correct horse battery")
}

describe("LoginForm", () => {
  it("renders fields, submit, and the forgot-password link", () => {
    renderForm()
    expect(screen.getByLabelText("Email")).toBeTruthy()
    expect(screen.getByLabelText("Password")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "Forgot your password?" })).toBeTruthy()
  })

  it("shows the same non-enumerating message for unknown email and wrong password", async () => {
    signInEmail.mockResolvedValue({ error: { code: "INVALID_EMAIL_OR_PASSWORD" } })
    const user = userEvent.setup()
    renderForm()

    await fill(user)
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Incorrect email or password.")
    expect(replace).not.toHaveBeenCalled()
  })

  it("shows the localized rate-limit message on a 429 (no error code)", async () => {
    // Better Auth returns 429 with no `code`; the status-aware mapper must catch it (R10).
    signInEmail.mockResolvedValue({ error: { status: 429 } })
    const user = userEvent.setup()
    renderForm()

    await fill(user)
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Too many attempts. Please wait a moment and try again.")
    expect(replace).not.toHaveBeenCalled()
  })

  it("offers a resend link when the account is unverified", async () => {
    signInEmail.mockResolvedValue({ error: { code: "EMAIL_NOT_VERIFIED" } })
    const user = userEvent.setup()
    renderForm()

    await fill(user)
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    const link = await screen.findByRole("link", { name: "Resend it" })
    expect(link.getAttribute("href")).toBe("/verify-email?email=ada%40example.com")
  })

  it("refreshes and navigates to the dashboard on success by default", async () => {
    signInEmail.mockResolvedValue({ error: null })
    const user = userEvent.setup()
    renderForm()

    await fill(user)
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard"))
    expect(refresh).toHaveBeenCalled()
  })

  it("navigates to a provided (server-validated) next on success", async () => {
    signInEmail.mockResolvedValue({ error: null })
    const user = userEvent.setup()
    renderForm("/dashboard/settings")

    await fill(user)
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard/settings"))
  })
})
