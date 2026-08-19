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
    })
    expect(m.sheetsRequired).toBe(2)
    expect(m.utilization).toBeCloseTo(0.25, 10)
    expect(m.perSheetUtilization).toEqual([expect.closeTo(0.25, 10), expect.closeTo(0.25, 10)])
  })

  it("computes weight as area × thickness × density ÷ 1e9 (mm³ → m³)", () => {
    // 10000 mm² × 3 mm × 7850 kg/m³ ÷ 1e9 = 0.2355 kg
    const m = computeMetrics({
      plan: planOf([["a"]]),
      parts: [part("a", 100)],
      parameters: params(),
    })
    expect(m.estimatedWeight).toBeCloseTo(0.2355, 10)
  })

  it("computes cost as sheetsRequired × pricePerSheet in PER_SHEET mode", () => {
    const m = computeMetrics({
      plan: planOf([["a"], ["a"]]),
      parts: [part("a", 100, 2)],
      parameters: params({ pricingMode: "PER_SHEET", pricePerSheet: 50 }),
    })
    expect(m.estimatedCost).toBe(100)
  })

  it("computes cost as estimatedWeight × pricePerKg in PER_KG mode", () => {
    // one 100×100 square → weight 0.2355 kg (see weight test); × 10 €/kg = 2.355
    const m = computeMetrics({
      plan: planOf([["a"]]),
      parts: [part("a", 100)],
      parameters: params({ pricingMode: "PER_KG", pricePerKg: 10 }),
    })
    expect(m.estimatedCost).toBeCloseTo(2.355, 10)
  })

  it("ignores pricePerSheet in PER_KG mode (uses weight rate only)", () => {
    const m = computeMetrics({
      plan: planOf([["a"], ["a"]]),
      parts: [part("a", 100, 2)],
      parameters: params({ pricingMode: "PER_KG", pricePerKg: 10, pricePerSheet: 999 }),
    })
    // 2 sheets × 0.2355 kg = 0.471 kg × 10 = 4.71 — NOT 2×999
    expect(m.estimatedCost).toBeCloseTo(4.71, 10)
  })

  it("returns null cost (not 0) when the active mode's rate is unset", () => {
    expect(
      computeMetrics({ plan: planOf([["a"]]), parts: [part("a", 100)], parameters: params() })
        .estimatedCost,
    ).toBeNull()
    // PER_KG selected but no pricePerKg → null even if pricePerSheet happens to be set
    const m = computeMetrics({
      plan: planOf([["a"]]),
      parts: [part("a", 100)],
      parameters: params({ pricingMode: "PER_KG", pricePerSheet: 50 }),
    })
    expect(m.estimatedCost).toBeNull()
  })

  it("counts a degenerate zero-area part as contributing nothing", () => {
    const m = computeMetrics({
      plan: planOf([["a", "dot"]]),
      parts: [part("a", 100), part("dot", 0)],
      parameters: params(),
    })
    // only the 100×100 square counts → 0.25, weight unchanged
    expect(m.utilization).toBeCloseTo(0.25, 10)
    expect(m.estimatedWeight).toBeCloseTo(0.2355, 10)
  })

  it("returns all-zero metrics for an empty plan without dividing by zero", () => {
    const m = computeMetrics({ plan: { sheets: [] }, parts: [], parameters: params() })
    expect(m).toEqual({
      utilization: 0,
      wastePercent: 100,
      sheetsRequired: 0,
      estimatedWeight: 0,
      estimatedCost: null,
      perSheetUtilization: [],
    })
  })

  it("yields cost 0 for an empty plan when priced (0 sheets × price)", () => {
    const m = computeMetrics({
      plan: { sheets: [] },
      parts: [],
      parameters: params({ pricePerSheet: 50 }),
    })
    expect(m.estimatedCost).toBe(0)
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
