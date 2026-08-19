/**
 * The report view-model (FT-080 · R1) — the single pure adapter from a persisted nesting job + its project
 * to the data the PDF draws. Reuses the shared {@link toSheetLayout} for the sheet geometry (the exact
 * `LayoutView` FT-070 renders on screen), so the report matches the viewer by construction.
 *
 * **Pure/total/deterministic:** no I/O, no clock, no RNG. `runAt` is the job's own `createdAt` (when
 * nesting ran) — never "now" — so the report is a pure function of the immutable job (reproducible bytes).
 * No formatting here (percent/currency/units + i18n live in the document/route); the model is raw numbers
 * + geometry. **FT-080 performs no geometry** — all coordinate work is `toSheetLayout` / shared transforms.
 *
 * `ReportSource` is a **structural** slice of the nesting aggregate — a `NestingResult` is assignable to it
 * verbatim (no cross-module import; the service's port supplies it). The `DONE`-job precondition (metrics
 * populated) is enforced by the service; the `?? 0` fallbacks keep the model total if ever called otherwise.
 */
import { toSheetLayout, type LayoutView } from "@/shared/reporting/sheet-layout"
import type { Polygon } from "@/shared/utils/geometry"

export interface ReportSource {
  readonly job: {
    readonly status: string
    readonly projectId: string
    readonly createdAt: Date
    readonly utilization: number | null
    readonly wastePercent: number | null
    readonly sheetsRequired: number | null
    readonly estimatedWeight: number | null // parts weight (Material section)
    readonly stockWeight: number | null // consumed-sheets weight (PER_KG cost basis)
    readonly snapshot: {
      readonly strategy: string
      readonly algorithmVersion: string
      readonly parameters: {
        readonly sheetWidth: number
        readonly sheetHeight: number
        readonly sheetThickness: number
        readonly material: string | null
        readonly materialDensity: number
        readonly edgeMargin: number
      }
      readonly parts: readonly { readonly partId: string; readonly polygon: Polygon }[]
    }
  }
  readonly sheets: readonly {
    readonly index: number
    readonly utilization: number
    readonly placements: readonly {
      readonly partId: string
      readonly x: number
      readonly y: number
      readonly rotation: number
    }[]
  }[]
}

export interface ReportSummary {
  readonly projectName: string
  readonly status: string
  readonly runAt: Date // job.createdAt — NOT "now" (keeps the PDF deterministic)
  readonly mode: string
  readonly algorithmVersion: string
}
export interface ReportMetrics {
  readonly utilization: number // 0–1
  readonly wastePercent: number
  readonly sheetsRequired: number
}
export interface ReportMaterial {
  readonly material: string | null // null → "not specified"
  readonly sheetWidth: number
  readonly sheetHeight: number
  readonly sheetThickness: number
  readonly materialDensity: number
  readonly estimatedWeight: number // kg
}
export interface ReportCost {
  readonly pricingMode: "PER_SHEET" | "PER_KG" // which rate/base the document shows
  readonly pricePerSheet: number | null // null → "not computed" (PER_SHEET basis)
  readonly pricePerKg: number | null // null → "not computed" (PER_KG basis)
  readonly sheetsRequired: number // PER_SHEET base quantity
  readonly stockWeight: number // kg — PER_KG base quantity (consumed-sheets weight)
  readonly estimatedCost: number | null // null → "not computed"
}
export interface ReportModel {
  readonly summary: ReportSummary
  readonly metrics: ReportMetrics
  readonly material: ReportMaterial
  readonly cost: ReportCost
  readonly layout: LayoutView // reused from FT-070 (toSheetLayout) — the vector sheet geometry
}

/**
 * The project's CURRENT pricing (not the as-nested snapshot), passed in by the service so the report's
 * cost reflects the latest saved price. Cost is derived from the immutable physical result + this pricing,
 * mirroring the on-screen behavior. The formula is inlined here (rather than importing `modules/nesting`)
 * to keep `modules/reports` decoupled — the boundary trade-off (ADR-012).
 */
export interface ReportPricing {
  readonly pricingMode: "PER_SHEET" | "PER_KG"
  readonly pricePerSheet: number | null
  readonly pricePerKg: number | null
}

export function toReportModel(
  source: ReportSource,
  project: { readonly name: string; readonly status: string },
  pricing: ReportPricing,
): ReportModel {
  const { job } = source
  const p = job.snapshot.parameters
  const sheetsRequired = job.sheetsRequired ?? 0
  const stockWeight = job.stockWeight ?? 0
  const estimatedCost =
    pricing.pricingMode === "PER_KG"
      ? pricing.pricePerKg !== null
        ? stockWeight * pricing.pricePerKg
        : null
      : pricing.pricePerSheet !== null
        ? sheetsRequired * pricing.pricePerSheet
        : null
  return {
    summary: {
      projectName: project.name,
      status: project.status,
      runAt: job.createdAt,
      mode: job.snapshot.strategy,
      algorithmVersion: job.snapshot.algorithmVersion,
    },
    metrics: {
      utilization: job.utilization ?? 0,
      wastePercent: job.wastePercent ?? 0,
      sheetsRequired: job.sheetsRequired ?? 0,
    },
    material: {
      material: p.material,
      sheetWidth: p.sheetWidth,
      sheetHeight: p.sheetHeight,
      sheetThickness: p.sheetThickness,
      materialDensity: p.materialDensity,
      estimatedWeight: job.estimatedWeight ?? 0,
    },
    cost: {
      pricingMode: pricing.pricingMode,
      pricePerSheet: pricing.pricePerSheet,
      pricePerKg: pricing.pricePerKg,
      sheetsRequired,
      stockWeight,
      estimatedCost,
    },
    layout: toSheetLayout(source),
  }
}
