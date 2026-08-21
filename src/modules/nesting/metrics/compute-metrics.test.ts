import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import { DEFAULT_NESTING_PARAMETERS } from "@/modules/nesting/constants/default-nesting-parameters"
import type { NestingParametersValues } from "@/modules/nesting/constants/default-nesting-parameters"
import type {
  NestingInputPart,
  NestingPlan,
  Placement,
} from "@/modules/nesting/domain/nesting-plan"
import type { Polygon } from "@/shared/utils/geometry"

import { computeMetrics } from "./compute-metrics"

const squarePoly = (side: number): Polygon => [
  { x: 0, y: 0 },
  { x: side, y: 0 },
  { x: side, y: side },
  { x: 0, y: side },
]

const part = (partId: string, side: number, quantity = 1): NestingInputPart => ({
  partId,
  boundingBox: { minX: 0, minY: 0, maxX: side, maxY: side },
  polygon: squarePoly(side),
  quantity,
})

const placement = (partId: string): Placement => ({ partId, x: 0, y: 0, rotation: 0 })

const planOf = (sheets: readonly (readonly string[])[]): NestingPlan => ({
  sheets: sheets.map((partIds, index) => ({ index, placements: partIds.map(placement) })),
  ordering: "bboxAreaDesc",
})

const params = (over: Partial<NestingParametersValues> = {}): NestingParametersValues => ({
  ...DEFAULT_NESTING_PARAMETERS,
  sheetWidth: 200,
  sheetHeight: 200,
  sheetThickness: 3,
  materialDensity: 7850,
  pricePerSheet: null,
  ...over,
})

describe("computeMetrics", () => {
  it("computes utilization + waste from true polygon area against the full sheet", () => {
    // one 100×100 square (area 10000) on a 200×200 sheet (area 40000) → 0.25
    const m = computeMetrics({
      plan: planOf([["a"]]),
      parts: [part("a", 100)],
      parameters: params(),
      thickness: 3,
    })
    expect(m.sheetsRequired).toBe(1)
    expect(m.utilization).toBeCloseTo(0.25, 10)
    expect(m.wastePercent).toBeCloseTo(75, 10)
    expect(m.perSheetUtilization).toHaveLength(1)
    expect(m.perSheetUtilization[0]).toBeCloseTo(0.25, 10)
  })

  it("uses sheetsRequired × sheetArea as the utilization denominator across sheets", () => {
    // two sheets, one 100×100 square each → total 20000 / (2 × 40000) = 0.25
    const m = computeMetrics({
      plan: planOf([["a"], ["a"]]),
      parts: [part("a", 100, 2)],
      parameters: params(),
      thickness: 3,
    })
    expect(m.sheetsRequired).toBe(2)
    expect(m.utilization).toBeCloseTo(0.25, 10)
    expect(m.perSheetUtilization).toEqual([expect.closeTo(0.25, 10), expect.closeTo(0.25, 10)])
  })

  it("computes parts weight + consumed-stock weight (area × thickness × density ÷ 1e9)", () => {
    // parts: 10000 mm² × 3 × 7850 ÷ 1e9 = 0.2355 kg
    // stock: 1 sheet × (200×200) mm² × 3 × 7850 ÷ 1e9 = 0.942 kg
    const m = computeMetrics({
      plan: planOf([["a"]]),
      parts: [part("a", 100)],
      parameters: params(),
      thickness: 3,
    })
    expect(m.estimatedWeight).toBeCloseTo(0.2355, 10)
    expect(m.stockWeight).toBeCloseTo(0.942, 10)
  })

  it("weighs by the passed thickness, ignoring parameters.sheetThickness (FT-130)", () => {
    // params.sheetThickness is 3, but the part's own thickness is 6 → weight must use 6.
    const m = computeMetrics({
      plan: planOf([["a"]]),
      parts: [part("a", 100)],
      parameters: params({ sheetThickness: 3 }),
      thickness: 6,
    })
    // 10000 mm² × 6 × 7850 ÷ 1e9 = 0.471 kg (NOT the 0.2355 that sheetThickness=3 would give)
    expect(m.estimatedWeight).toBeCloseTo(0.471, 10)
    expect(m.stockWeight).toBeCloseTo(1.884, 10)
  })

  it("counts a degenerate zero-area part as contributing nothing", () => {
    const m = computeMetrics({
      plan: planOf([["a", "dot"]]),
      parts: [part("a", 100), part("dot", 0)],
      parameters: params(),
      thickness: 3,
    })
    // only the 100×100 square counts → 0.25, weight unchanged
    expect(m.utilization).toBeCloseTo(0.25, 10)
    expect(m.estimatedWeight).toBeCloseTo(0.2355, 10)
  })

  it("returns all-zero metrics for an empty plan without dividing by zero", () => {
    const m = computeMetrics({
      plan: { sheets: [], ordering: "bboxAreaDesc" },
      parts: [],
      parameters: params(),
      thickness: 3,
    })
    expect(m).toEqual({
      utilization: 0,
      wastePercent: 100,
      sheetsRequired: 0,
      estimatedWeight: 0,
      stockWeight: 0,
      perSheetUtilization: [],
    })
  })
})

describe("purity — computeMetrics touches no I/O", () => {
  const forbidden = [
    /from\s+["'][^"']*prisma/i,
    /from\s+["'][^"']*server\/di/,
    /process\.env/,
    /Date\.now/,
    /Math\.random/,
  ]

  it("compute-metrics.ts contains no Prisma / DI / env / clock / RNG", () => {
    const src = readFileSync(
      fileURLToPath(new URL("./compute-metrics.ts", import.meta.url)),
      "utf8",
    )
    for (const pattern of forbidden) expect(src).not.toMatch(pattern)
  })
})
