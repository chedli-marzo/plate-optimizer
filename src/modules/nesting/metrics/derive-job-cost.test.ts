import { describe, expect, it } from "vitest"

import { deriveJobCost } from "./derive-job-cost"

const projectPricing = { pricingMode: "PER_SHEET", pricePerSheet: 10, pricePerKg: null } as const

describe("deriveJobCost", () => {
  it("prices a stock-format job from its snapshotted price (not the project's)", () => {
    expect(
      deriveJobCost({
        sheetStockId: "stk_1",
        chosenPricePerSheet: 8,
        sheetsRequired: 3,
        stockWeight: 42,
        projectPricing,
      }),
    ).toBe(24) // 3 × 8, ignoring the €10 project price
  })

  it("is 'not computed' for an unpriced stock format", () => {
    expect(
      deriveJobCost({
        sheetStockId: "stk_1",
        chosenPricePerSheet: null,
        sheetsRequired: 3,
        stockWeight: 42,
        projectPricing,
      }),
    ).toBeNull()
  })

  it("prices a fallback job (no stock) from the project's current pricing", () => {
    expect(
      deriveJobCost({
        sheetStockId: null,
        chosenPricePerSheet: null,
        sheetsRequired: 3,
        stockWeight: 42,
        projectPricing,
      }),
    ).toBe(30) // 3 × 10 from the project price
  })

  it("honors PER_KG for a fallback job", () => {
    expect(
      deriveJobCost({
        sheetStockId: null,
        chosenPricePerSheet: null,
        sheetsRequired: 3,
        stockWeight: 42,
        projectPricing: { pricingMode: "PER_KG", pricePerSheet: null, pricePerKg: 2 },
      }),
    ).toBe(84) // 42 kg × 2
  })
})
