import { calculateCost, type CostBasis, type CostPricing } from "./calculate-cost"

/**
 * The single rule for a nesting job's displayed cost (FT-160). A **stock-format** job (`sheetStockId`
 * set) locks its cost to the price snapshotted at nest time — `sheetsRequired × chosenPricePerSheet` —
 * so a later library price edit or a deleted format never changes a past job's cost; an unpriced format
 * is "not computed" (`null`). A **fallback** job (`sheetStockId === null`) keeps the pre-FT-160 behaviour:
 * cost derives from the project's CURRENT pricing, so an edited project price is reflected without
 * re-nesting. Pure/total — a plain read-time multiplier over the immutable physical result.
 */
export interface JobCostInputs {
  readonly sheetStockId: string | null
  readonly chosenPricePerSheet: number | null
  readonly sheetsRequired: number
  readonly stockWeight: number
  /** The project's current pricing — used only for a fallback (non-stock) job. */
  readonly projectPricing: CostPricing
}

export const deriveJobCost = ({
  sheetStockId,
  chosenPricePerSheet,
  sheetsRequired,
  stockWeight,
  projectPricing,
}: JobCostInputs): number | null => {
  if (sheetStockId !== null) {
    return chosenPricePerSheet !== null ? sheetsRequired * chosenPricePerSheet : null
  }
  const basis: CostBasis = { sheetsRequired, stockWeight }
  return calculateCost(projectPricing, basis)
}
