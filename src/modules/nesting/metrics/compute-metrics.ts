/**
 * The pure metrics step (FT-060 · R2) — turns a {@link NestingPlan} + the input parts + the snapshotted
 * parameters into the persisted job/sheet numbers. Kept SEPARATE from the packer: the packer places
 * bounding boxes, but utilization/weight use the **true polygon area** (shoelace) — the honest
 * material-usage number. Pure: no I/O, no Prisma, no clock, no RNG. See the parent § Metrics (P3 / P3b).
 */
import type { NestingParametersValues } from "@/modules/nesting/constants/default-nesting-parameters"
import type { NestingInputPart, NestingPlan } from "@/modules/nesting/domain/nesting-plan"
import { polygonArea } from "@/shared/utils/geometry"

/** The computed metrics for a run — the shape the service (R3) writes onto `NestingJob` + `Sheet`. */
export interface NestingMetrics {
  readonly utilization: number // 0–1 — Σ(part polygon area) / (sheetsRequired × sheet area)
  readonly wastePercent: number // (1 − utilization) × 100
  readonly sheetsRequired: number
  readonly estimatedWeight: number // kg
  readonly estimatedCost: number | null // null when the active pricing mode's rate is unset
  readonly perSheetUtilization: readonly number[] // one ratio per sheet → Sheet.utilization (R3)
}

export interface ComputeMetricsInput {
  readonly plan: NestingPlan
  readonly parts: readonly NestingInputPart[]
  readonly parameters: NestingParametersValues
}

/**
 * Utilization/weight measure TRUE polygon area (not the packed bbox); the denominator is the FULL
 * purchased sheet (`sheetWidth × sheetHeight`), not the margin-inset usable rect — utilization is the
 * fraction of bought material used. Weight converts mm³ → m³ (÷ 1e9) since density is kg/m³ (FT-050).
 * Cost depends on the project's `pricingMode`: `PER_SHEET` → `sheetsRequired × pricePerSheet`,
 * `PER_KG` → `estimatedWeight × pricePerKg`; `null` when the active mode's rate is unset. An empty plan
 * yields all-zero metrics (no divide-by-zero).
 */
export const computeMetrics = ({
  plan,
  parts,
  parameters,
}: ComputeMetricsInput): NestingMetrics => {
  const areaByPart = new Map<string, number>()
  for (const part of parts) areaByPart.set(part.partId, polygonArea(part.polygon))

  const areaOf = (partId: string): number => areaByPart.get(partId) ?? 0
  const sheetArea = parameters.sheetWidth * parameters.sheetHeight
  const sheetsRequired = plan.sheets.length

  const perSheetUsedArea = plan.sheets.map((sheet) =>
    sheet.placements.reduce((sum, placement) => sum + areaOf(placement.partId), 0),
  )
  const totalUsedArea = perSheetUsedArea.reduce((sum, area) => sum + area, 0)

  const perSheetUtilization =
    sheetArea > 0 ? perSheetUsedArea.map((used) => used / sheetArea) : perSheetUsedArea.map(() => 0)

  const utilization =
    sheetsRequired > 0 && sheetArea > 0 ? totalUsedArea / (sheetsRequired * sheetArea) : 0
  const wastePercent = (1 - utilization) * 100

  // kg = area(mm²) × thickness(mm) × density(kg/m³) ÷ 1e9 (mm³ → m³)
  const estimatedWeight =
    (totalUsedArea * parameters.sheetThickness * parameters.materialDensity) / 1e9

  // Cost basis is chosen per project. Each mode multiplies its own rate by its own base quantity;
  // an unset rate for the active mode leaves cost `null` ("not computed").
  const estimatedCost =
    parameters.pricingMode === "PER_KG"
      ? parameters.pricePerKg !== null
        ? estimatedWeight * parameters.pricePerKg
        : null
      : parameters.pricePerSheet !== null
        ? sheetsRequired * parameters.pricePerSheet
        : null

  return {
    utilization,
    wastePercent,
    sheetsRequired,
    estimatedWeight,
    estimatedCost,
    perSheetUtilization,
  }
}
