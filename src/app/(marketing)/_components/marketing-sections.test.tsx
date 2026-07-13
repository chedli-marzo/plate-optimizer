// @vitest-environment jsdom
import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { FAQ_ITEMS } from "../_config/content"
import { FaqSection } from "./faq-section"
import { PricingSection } from "./pricing-section"

/**
 * Marketing section render tests (FT-110). Translations are mocked to echo their key (structure over
 * copy), so these assert the wiring that matters: both pricing CTAs route to sign-up, and the FAQ renders
 * one native `<details>` per configured item (the zero-JS, accessible pattern).
 */
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
  getFormatter: vi.fn(async () => ({ number: (n: number) => String(n) })),
}))

describe("PricingSection", () => {
  it("routes both plan CTAs to sign-up", async () => {
    render(await PricingSection({}))
    const registerLinks = screen
      .getAllByRole("link")
      .filter((el) => el.getAttribute("href") === "/register")
    expect(registerLinks).toHaveLength(2)
  })
})

describe("FaqSection", () => {
  it("renders one disclosure per FAQ item", async () => {
    const { container } = render(await FaqSection({}))
    expect(container.querySelectorAll("details")).toHaveLength(FAQ_ITEMS.length)
  })
})
