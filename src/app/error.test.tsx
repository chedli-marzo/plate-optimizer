// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

import ErrorPage from "./error"

const messages = {
  error: {
    title: "Something went wrong",
    description: "An unexpected error occurred.",
    tryAgain: "Try again",
  },
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const renderErrorPage = (reset = vi.fn()) => {
  // Silence the logger.error(...) fired from the boundary's effect.
  vi.spyOn(console, "error").mockImplementation(() => {})
  const error = new Error("sensitive internal detail")
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ErrorPage error={error} reset={reset} />
    </NextIntlClientProvider>,
  )
  return { reset }
}

describe("error boundary", () => {
  it("renders the localized fallback and never leaks the error detail", () => {
    renderErrorPage()

    expect(screen.getByText("Something went wrong")).toBeTruthy()
    expect(screen.queryByText(/sensitive internal detail/)).toBeNull()
  })

  it("calls reset() when Try again is clicked", async () => {
    const { reset } = renderErrorPage()

    await userEvent.click(screen.getByRole("button", { name: /try again/i }))

    expect(reset).toHaveBeenCalledOnce()
  })
})
