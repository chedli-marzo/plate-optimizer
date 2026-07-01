// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

// not-found.tsx is an async Server Component using getTranslations — mock it to a
// synchronous translator over test copy.
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(
    async () => (key: string) =>
      (
        ({
          title: "Page not found",
          description: "The page you're looking for doesn't exist.",
          backHome: "Back to home",
        }) as Record<string, string>
      )[key] ?? key,
  ),
}))

import NotFound from "./not-found"

afterEach(cleanup)

describe("not-found page", () => {
  it("renders localized copy and a home link", async () => {
    render(await NotFound())

    expect(screen.getByText("Page not found")).toBeTruthy()
    expect(screen.getByText("The page you're looking for doesn't exist.")).toBeTruthy()

    const link = screen.getByRole("link", { name: /back to home/i })
    expect(link.getAttribute("href")).toBe("/")
  })
})
