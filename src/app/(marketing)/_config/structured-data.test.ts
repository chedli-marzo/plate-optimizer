import { describe, expect, it } from "vitest"

import { breadcrumbLd, faqPageLd, organizationLd, softwareApplicationLd } from "./structured-data"

/**
 * JSON-LD builder tests (FT-110). Verify each builder emits the right schema.org `@type` and shape, with
 * absolute URLs — so the rendered structured data is valid for rich results.
 */

describe("structured data", () => {
  it("softwareApplicationLd reflects the real Free/Pro offers", () => {
    const ld = softwareApplicationLd({
      name: "Plate Optimizer",
      description: "desc",
      proPrice: 24,
      currency: "EUR",
    })
    expect(ld["@type"]).toBe("SoftwareApplication")
    const offers = ld.offers as { price: string; name: string }[]
    expect(offers).toHaveLength(2)
    expect(offers[0]?.price).toBe("0")
    expect(offers[1]?.price).toBe("24")
    expect(offers[1]?.name).toBe("Pro")
  })

  it("organizationLd has an absolute url + logo", () => {
    const ld = organizationLd()
    expect(ld["@type"]).toBe("Organization")
    expect(String(ld.url)).toMatch(/^https?:\/\//)
    expect(String(ld.logo)).toMatch(/^https?:\/\//)
  })

  it("breadcrumbLd numbers positions from 1 with absolute items", () => {
    const ld = breadcrumbLd([
      { name: "Home", path: "/" },
      { name: "Pricing", path: "/pricing" },
    ])
    expect(ld["@type"]).toBe("BreadcrumbList")
    const items = ld.itemListElement as { position: number; item: string }[]
    expect(items[0]?.position).toBe(1)
    expect(items[1]?.position).toBe(2)
    expect(items[1]?.item).toMatch(/\/pricing$/)
  })

  it("faqPageLd maps questions to Answer entities", () => {
    const ld = faqPageLd([{ question: "Q?", answer: "A." }])
    expect(ld["@type"]).toBe("FAQPage")
    const entities = ld.mainEntity as { "@type": string; acceptedAnswer: { text: string } }[]
    expect(entities[0]?.["@type"]).toBe("Question")
    expect(entities[0]?.acceptedAnswer.text).toBe("A.")
  })
})
