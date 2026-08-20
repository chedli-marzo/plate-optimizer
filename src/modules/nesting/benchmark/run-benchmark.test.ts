import { describe, expect, it } from "vitest"

import { ALGORITHM_VERSION } from "@/modules/nesting/constants/nesting-algorithm"
import { DEFAULT_NESTING_PARAMETERS } from "@/modules/nesting/constants/default-nesting-parameters"

import type { BenchmarkSet } from "./corpus"
import { formatReport, runBenchmark } from "./run-benchmark"

/**
 * FT-140 runner. Load-bearing: the report is a pure, deterministic function of (corpus, ALGORITHM_VERSION)
 * — same input ⇒ identical numbers — and the per-set numbers match the pure pack + metrics pipeline.
 */
const tinySet: BenchmarkSet = {
  name: "one-square",
  description: "a single 100×100 on a 200×200 sheet, no margins/kerf",
  parts: [
    {
      partId: "sq",
      boundingBox: { minX: 0, minY: 0, maxX: 100, maxY: 100 },
      polygon: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      quantity: 1,
    },
  ],
  parameters: {
    ...DEFAULT_NESTING_PARAMETERS,
    sheetWidth: 200,
    sheetHeight: 200,
    edgeMargin: 0,
    kerf: 0,
    minSpacing: 0,
    pricePerSheet: 10,
  },
}

describe("runBenchmark", () => {
  it("is deterministic — the same corpus yields identical numbers", () => {
    expect(runBenchmark()).toEqual(runBenchmark())
  })

  it("tags the report with the current ALGORITHM_VERSION", () => {
    expect(runBenchmark().algorithmVersion).toBe(ALGORITHM_VERSION)
  })

  it("computes per-set + aggregate numbers from the pure pipeline", () => {
    // 100×100 (area 10000) on a 200×200 sheet (area 40000) → 1 sheet, 0.25 util, 75% waste, 1×€10 cost.
    const report = runBenchmark([tinySet])
    expect(report.sets).toEqual([
      {
        name: "one-square",
        parts: 1,
        placements: 1,
        sheets: 1,
        utilization: 0.25,
        wastePercent: 75,
        cost: 10,
      },
    ])
    expect(report.aggregate).toEqual({ totalSheets: 1, meanUtilization: 0.25, totalCost: 10 })
  })
})

describe("formatReport", () => {
  it("renders a versioned one-line summary and a row per set", () => {
    const out = formatReport(runBenchmark([tinySet]))
    expect(out).toContain(`[${ALGORITHM_VERSION}]`)
    expect(out).toContain("1 sets")
    expect(out).toContain("one-square")
    expect(out).toContain("25.0%")
  })
})
