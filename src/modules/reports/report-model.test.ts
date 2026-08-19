import { describe, expect, it } from "vitest"

import { boundsOf } from "@/shared/utils/geometry"
import type { Polygon } from "@/shared/utils/geometry"

import { toReportModel, type ReportPricing, type ReportSource } from "./report-model"

const rect = (w: number, h: number): Polygon => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
]

const RUN_AT = new Date("2026-07-12T09:30:00.000Z")

const source = (
  over: {
    parameters?: Partial<ReportSource["job"]["snapshot"]["parameters"]>
    estimatedWeight?: number | null
    stockWeight?: number | null
  } = {},
): ReportSource => ({
  job: {
    status: "DONE",
    projectId: "proj1",
    createdAt: RUN_AT,
    utilization: 0.42,
    wastePercent: 58,
    sheetsRequired: 2,
    estimatedWeight: "estimatedWeight" in over ? (over.estimatedWeight ?? null) : 3.5,
    stockWeight: "stockWeight" in over ? (over.stockWeight ?? null) : 42.4,
    snapshot: {
      strategy: "FAST",
      algorithmVersion: "fast-v1",
      parameters: {
        sheetWidth: 1500,
        sheetHeight: 600,
        sheetThickness: 3,
        material: "Steel S235",
        materialDensity: 7850,
        edgeMargin: 10,
        ...over.parameters,
      },
      parts: [{ partId: "a", polygon: rect(100, 50) }],
    },
  },
  sheets: [
    { index: 0, utilization: 0.5, placements: [{ partId: "a", x: 200, y: 100, rotation: 0 }] },
    { index: 1, utilization: 0.34, placements: [{ partId: "a", x: 0, y: 0, rotation: 90 }] },
  ],
})

// Cost is derived from the CURRENT pricing passed by the service (not the as-nested snapshot).
const pricing = (over: Partial<ReportPricing> = {}): ReportPricing => ({
  pricingMode: "PER_SHEET",
  pricePerSheet: 60,
  pricePerKg: null,
  ...over,
})

const project = { name: "Bracket batch", status: "NESTED" }

describe("toReportModel", () => {
  it("maps the project + job summary (runAt is the job's createdAt, never 'now')", () => {
    const m = toReportModel(source(), project, pricing())
    expect(m.summary).toEqual({
      projectName: "Bracket batch",
      status: "NESTED",
      runAt: RUN_AT,
      mode: "FAST",
      algorithmVersion: "fast-v1",
    })
  })

  it("maps metrics + material + derives per-sheet cost from current pricing", () => {
    const m = toReportModel(source(), project, pricing())
    expect(m.metrics).toEqual({ utilization: 0.42, wastePercent: 58, sheetsRequired: 2 })
    expect(m.material).toMatchObject({
      material: "Steel S235",
      sheetWidth: 1500,
      sheetHeight: 600,
      sheetThickness: 3,
      materialDensity: 7850,
      estimatedWeight: 3.5,
    })
    // 2 sheets × €60 = €120
    expect(m.cost).toEqual({
      pricingMode: "PER_SHEET",
      pricePerSheet: 60,
      pricePerKg: null,
      sheetsRequired: 2,
      stockWeight: 42.4,
      estimatedCost: 120,
    })
  })

  it("derives per-kg cost from the consumed-stock weight × rate", () => {
    const m = toReportModel(
      source(),
      project,
      pricing({ pricingMode: "PER_KG", pricePerSheet: null, pricePerKg: 10 }),
    )
    // 42.4 kg stock × €10 = €424
    expect(m.cost.estimatedCost).toBe(424)
    expect(m.cost.pricingMode).toBe("PER_KG")
  })

  it("cost is 'not computed' when the active rate is unset; null material stays null", () => {
    const m = toReportModel(
      source({ parameters: { material: null } }),
      project,
      pricing({ pricePerSheet: null }),
    )
    expect(m.cost.estimatedCost).toBeNull()
    expect(m.material.material).toBeNull()
  })

  it("reuses toSheetLayout for the geometry (absolute, multi-sheet)", () => {
    const m = toReportModel(source(), project, pricing())
    expect(m.layout).toMatchObject({ sheetWidth: 1500, sheetHeight: 600, edgeMargin: 10 })
    expect(m.layout.sheets).toHaveLength(2)
    // sheet 0: rect placed with bbox-min at (200,100)
    expect(boundsOf(m.layout.sheets[0]!.parts[0]!.polygon)).toEqual({
      minX: 200,
      minY: 100,
      maxX: 300,
      maxY: 150,
    })
  })
})
