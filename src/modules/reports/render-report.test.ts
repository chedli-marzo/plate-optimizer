import { describe, expect, it } from "vitest"

import { renderReportPdf } from "./render-report"
import type { ReportLabels } from "./report-labels"
import type { ReportModel } from "./report-model"

const LABELS: ReportLabels = {
  title: "Cutting report",
  projectHeading: "Project",
  status: "Status",
  runAt: "Run date",
  mode: "Mode",
  metricsHeading: "Utilization",
  utilization: "Utilization",
  waste: "Waste",
  sheetsRequired: "Sheets required",
  materialHeading: "Material",
  materialName: "Material",
  sheetSize: "Sheet size",
  thickness: "Thickness",
  density: "Density",
  weight: "Weight",
  costHeading: "Cost",
  pricePerSheet: "Price per sheet",
  pricePerKg: "Price per kg",
  totalCost: "Total cost",
  notComputed: "Not computed",
  notSpecified: "—",
  sheetsHeading: "Sheets",
  sheet: (n) => `Sheet ${n}`,
  sheetUtilization: "Utilization",
}

const model = (over: Partial<ReportModel["cost"]> = {}): ReportModel => ({
  summary: {
    projectName: "Bracket batch",
    status: "NESTED",
    runAt: new Date("2026-07-12T09:30:00.000Z"),
    mode: "FAST",
    algorithmVersion: "fast-v1",
  },
  metrics: { utilization: 0.42, wastePercent: 58, sheetsRequired: 1 },
  material: {
    material: "Steel S235",
    sheetWidth: 1500,
    sheetHeight: 600,
    sheetThickness: 3,
    materialDensity: 7850,
    estimatedWeight: 3.5,
  },
  cost: {
    pricingMode: "PER_SHEET",
    pricePerSheet: 60,
    pricePerKg: null,
    sheetsRequired: 1,
    estimatedWeight: 3.5,
    estimatedCost: 120,
    ...over,
  },
  layout: {
    sheetWidth: 1500,
    sheetHeight: 600,
    edgeMargin: 10,
    sheets: [
      {
        index: 0,
        utilization: 0.42,
        parts: [
          {
            partId: "a",
            polygon: [
              { x: 200, y: 100 },
              { x: 300, y: 100 },
              { x: 300, y: 150 },
              { x: 200, y: 150 },
            ],
          },
        ],
      },
    ],
  },
})

describe("renderReportPdf", () => {
  it("renders a non-empty %PDF- buffer", async () => {
    const buf = await renderReportPdf(model(), LABELS)
    expect(buf.length).toBeGreaterThan(1000)
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-")
  })

  it("renders an unpriced report (cost not computed) without throwing", async () => {
    const buf = await renderReportPdf(model({ pricePerSheet: null, estimatedCost: null }), LABELS)
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-")
  })
})
