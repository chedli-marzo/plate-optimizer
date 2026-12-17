import type { NestingParametersValues } from "@/modules/nesting/constants/default-nesting-parameters"

/**
 * Cost as a **derived value** (Phase 2) — deliberately NOT stored on the immutable nesting job. The job
 * holds only the physical result (sheets / utilization / waste / weight / placements); cost is computed
 * at read time from that result and the project's **current** pricing, so editing the price updates the
 * displayed cost (screen + PDF) without re-nesting or consuming a run.
 *
 * Pure/total. The two modes price what a shop actually **consumes** (raw stock), not the finished parts:
 * - `PER_SHEET` → `sheetsRequired × pricePerSheet`
 * - `PER_KG`    → `stockWeight × pricePerKg` — the weight of the whole sheets used up (NOT the lighter
 *   `estimatedWeight` of the nested parts), so you pay per kg of stock bought regardless of nesting waste.
 *
 * `null` ("not computed") when the active mode's rate is unset. Price never affects geometry, so this is a
 * plain multiplier over the immutable nest result.
 */
export type CostPricing = Pick<
  NestingParametersValues,
  "pricingMode" | "pricePerSheet" | "pricePerKg"
>

export interface CostBasis {
  readonly sheetsRequired: number
  readonly stockWeight: number // kg — weight of the CONSUMED SHEETS (raw stock), the PER_KG basis
}

export const calculateCost = (pricing: CostPricing, basis: CostBasis): number | null =>
  pricing.pricingMode === "PER_KG"
    ? pricing.pricePerKg !== null
      ? basis.stockWeight * pricing.pricePerKg
      : null
    : pricing.pricePerSheet !== null
      ? basis.sheetsRequired * pricing.pricePerSheet
      : null
