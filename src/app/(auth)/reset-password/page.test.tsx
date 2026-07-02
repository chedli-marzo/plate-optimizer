// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

// Async Server Component using getTranslations — mock to a synchronous translator.
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(
    async () => (key: string) =>
      (
        ({
          "resetPassword.title": "Set a new password",
          "resetPassword.description": "Choose a new password for your account.",
          "resetPassword.invalidTitle": "Link expired or invalid",
          "resetPassword.invalidDescription": "This link is no longer valid.",
          "resetPassword.requestNew": "Request a new link",
        }) as Record<string, string>
      )[key] ?? key,
  ),
}))

// The form is a client component with its own deps; stub it so the page test stays focused.
vi.mock("@/modules/auth/components/reset-password-form", () => ({
  ResetPasswordForm: ({ token }: { token: string }) => <div data-testid="reset-form">{token}</div>,
}))

const { default: ResetPasswordPage } = await import("./page")

afterEach(cleanup)

describe("ResetPasswordPage", () => {
  it("renders the invalid-link state when the token is missing", async () => {
    render(await ResetPasswordPage({ searchParams: Promise.resolve({}) }))

    expect(screen.getByText("Link expired or invalid")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Request a new link" })).toBeTruthy()
    expect(screen.queryByTestId("reset-form")).toBeNull()
  })

  it("renders the invalid-link state on ?error=INVALID_TOKEN", async () => {
    render(await ResetPasswordPage({ searchParams: Promise.resolve({ error: "INVALID_TOKEN" }) }))

    expect(screen.getByText("Link expired or invalid")).toBeTruthy()
    expect(screen.queryByTestId("reset-form")).toBeNull()
  })

  it("renders the form when a token is present", async () => {
    render(await ResetPasswordPage({ searchParams: Promise.resolve({ token: "abc" }) }))

    expect(screen.getByTestId("reset-form").textContent).toBe("abc")
  })
})
