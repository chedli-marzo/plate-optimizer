/**
 * The pure metrics step (FT-060 · R2) — turns a {@link NestingPlan} + the input parts + the snapshotted
 * parameters into the persisted job/sheet numbers. Kept SEPARATE from the packer: the packer places
 * bounding boxes, but utilization/weight use the **true polygon area** (shoelace) — the honest
 * material-usage number. Pure: no I/O, no Prisma, no clock, no RNG. See the parent § Metrics (P3 / P3b).
 */
import type { NestingParametersValues } from "@/modules/nesting/constants/default-nesting-parameters"
import type { NestingInputPart, NestingPlan } from "@/modules/nesting/domain/nesting-plan"
import { polygonArea } from "@/shared/utils/geometry"

/**
 * The computed **physical** metrics for a run — the shape the service (R3) writes onto `NestingJob` +
 * `Sheet`. Cost is deliberately absent: it is a derived value (see {@link calculateCost}) computed at read
 * time from these numbers + the project's current pricing, never stored on the immutable job.
 */
export interface NestingMetrics {
  readonly utilization: number // 0–1 — Σ(part polygon area) / (sheetsRequired × sheet area)
  readonly wastePercent: number // (1 − utilization) × 100
  readonly sheetsRequired: number
  readonly estimatedWeight: number // kg — weight of the nested PARTS (Σ part area × t × ρ)
  readonly stockWeight: number // kg — weight of the CONSUMED SHEETS (sheets × full-sheet area × t × ρ)
  readonly perSheetUtilization: readonly number[] // one ratio per sheet → Sheet.utilization (R3)
}

export interface ComputeMetricsInput {
  readonly plan: NestingPlan
  readonly parts: readonly NestingInputPart[]
  readonly parameters: NestingParametersValues
  /**
   * The **parts'** stock thickness (mm), used for both part and stock weight (FT-130). The engine
   * guarantees all confirmed parts share one thickness before nesting, so this is that single value —
   * NOT `parameters.sheetThickness`, which is the process default and can silently disagree with the
   * geometry. Density stays project-level (`parameters.materialDensity`).
   */
  readonly thickness: number
}

/**
 * Utilization/weight measure TRUE polygon area (not the packed bbox); the denominator is the FULL
 * purchased sheet (`sheetWidth × sheetHeight`), not the margin-inset usable rect — utilization is the
 * fraction of bought material used. Weight converts mm³ → m³ (÷ 1e9) since density is kg/m³ (FT-050).
 * Cost is NOT computed here — it is derived from these physical metrics + current pricing at read time
 * ({@link calculateCost}). An empty plan yields all-zero metrics (no divide-by-zero).
 */
export const computeMetrics = ({
  plan,
  parts,
  parameters,
  thickness,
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

  // kg = area(mm²) × thickness(mm) × density(kg/m³) ÷ 1e9 (mm³ → m³). Parts weight uses the true placed
  // part area; stock weight uses the FULL sheets consumed (what a shop actually buys → the PER_KG basis).
  const weightOf = (areaMm2: number): number =>
    (areaMm2 * thickness * parameters.materialDensity) / 1e9
  const estimatedWeight = weightOf(totalUsedArea)
  const stockWeight = weightOf(sheetsRequired * sheetArea)

  return {
    utilization,
    wastePercent,
    sheetsRequired,
    estimatedWeight,
    stockWeight,
    perSheetUtilization,
  }
}
