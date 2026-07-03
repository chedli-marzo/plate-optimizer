// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"

const replace = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn() }) }))

const { VerifiedBanner } = await import("./verified-banner")

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("VerifiedBanner", () => {
  it("shows the message and strips the query by replacing to /login", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <VerifiedBanner />
      </NextIntlClientProvider>,
    )

    expect(screen.getByText("Email verified — please sign in.")).toBeTruthy()
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"))
  })
})
