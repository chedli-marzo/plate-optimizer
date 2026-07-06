// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

// Async Server Component using getTranslations — mock to a synchronous translator.
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}))

// Stub the client form so the page test stays focused, and expose the received `next` prop.
vi.mock("@/modules/auth/components/login-form", () => ({
  LoginForm: ({ next }: { next?: string }) => <div data-testid="login-form">{next ?? "none"}</div>,
}))
vi.mock("@/modules/auth/components/verified-banner", () => ({
  VerifiedBanner: () => <div data-testid="verified-banner" />,
}))

const { default: LoginPage } = await import("./page")

afterEach(cleanup)

const nextProp = () => screen.getByTestId("login-form").textContent

describe("LoginPage", () => {
  it("forwards a safe internal next to the form", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ next: "/dashboard/settings" }) }))
    expect(nextProp()).toBe("/dashboard/settings")
  })

  it("drops an unsafe next (defense in depth) so the form receives none", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ next: "https://evil.com" }) }))
    expect(nextProp()).toBe("none")
  })

  it("renders the verified banner only when ?verified is present", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ verified: "1" }) }))
    expect(screen.queryByTestId("verified-banner")).toBeTruthy()
  })
})
