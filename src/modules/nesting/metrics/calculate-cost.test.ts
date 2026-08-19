import { describe, expect, it } from "vitest"

import { calculateCost } from "./calculate-cost"

/**
 * Cost is derived from the immutable nest result + the project's CURRENT pricing (Phase 2). Both modes
 * price the CONSUMED STOCK: per-sheet by sheet count, per-kg by the raw sheets' weight (`stockWeight`,
 * NOT the lighter finished-parts weight). "Rate unset → not computed" is pinned here too.
 */
describe("calculateCost", () => {
  // e.g. 2 sheets of 1500×600×3mm steel ≈ 42.4 kg of stock.
  const basis = { sheetsRequired: 2, stockWeight: 42.4 }

  it("PER_SHEET → sheets × pricePerSheet", () => {
    const cost = calculateCost(
      { pricingMode: "PER_SHEET", pricePerSheet: 60, pricePerKg: null },
      basis,
    )
    expect(cost).toBe(120)
  })

  it("PER_KG → consumed-stock weight × pricePerKg", () => {
    const cost = calculateCost({ pricingMode: "PER_KG", pricePerSheet: null, pricePerKg: 5 }, basis)
    expect(cost).toBeCloseTo(212, 10)
  })

  it("ignores the other mode's rate", () => {
    const cost = calculateCost({ pricingMode: "PER_KG", pricePerSheet: 999, pricePerKg: 5 }, basis)
    expect(cost).toBeCloseTo(212, 10)
  })

  it("returns null when the active mode's rate is unset", () => {
    expect(
      calculateCost({ pricingMode: "PER_SHEET", pricePerSheet: null, pricePerKg: 5 }, basis),
    ).toBeNull()
    expect(
      calculateCost({ pricingMode: "PER_KG", pricePerSheet: 60, pricePerKg: null }, basis),
    ).toBeNull()
  })

  it("yields 0 for a zero-quantity basis when priced", () => {
    expect(
      calculateCost(
        { pricingMode: "PER_KG", pricePerSheet: null, pricePerKg: 5 },
        { sheetsRequired: 0, stockWeight: 0 },
      ),
    ).toBe(0)
  })
})
