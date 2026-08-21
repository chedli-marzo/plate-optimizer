import { describe, expect, it } from "vitest"

import { ACCURATE_ALGORITHM_VERSION } from "@/modules/nesting/constants/nesting-algorithm"
import { polygonNestingStrategy } from "@/modules/nesting/strategy/polygon-nesting-strategy"
import { rectanglePackingStrategy } from "@/modules/nesting/strategy/rectangle-packing-strategy"

import { TRUE_SHAPE_CORPUS } from "./corpus"
import { formatReport, runBenchmark } from "./run-benchmark"

/**
 * The FT-170 evidence gate — the mandatory FT-140 proof that ACCURATE true-shape nesting is **useful**,
 * not just present. Both packers run over the concave {@link TRUE_SHAPE_CORPUS}; ACCURATE must save whole
 * sheets and lift utilization vs FAST (bbox), with no per-set regression. The ACCURATE report is pinned by
 * a committed snapshot (deterministic — same corpus + `accurate-v1` ⇒ identical numbers), the `accurate-v1`
 * baseline. `pnpm bench:nesting` prints both scoreboards below.
 */
const fast = () => runBenchmark(TRUE_SHAPE_CORPUS, rectanglePackingStrategy)
const accurate = () =>
  runBenchmark(TRUE_SHAPE_CORPUS, polygonNestingStrategy, ACCURATE_ALGORITHM_VERSION)

describe("true-shape (ACCURATE) benchmark", () => {
  it("prints the FAST vs ACCURATE scoreboards (visible under `pnpm bench:nesting`)", () => {
    // eslint-disable-next-line no-console
    console.log(`\n${formatReport(fast())}\n\n${formatReport(accurate())}\n`)
  })

  it("uses strictly fewer total sheets than FAST on the concave corpus", () => {
    expect(accurate().aggregate.totalSheets).toBeLessThan(fast().aggregate.totalSheets)
  })

  it("lifts mean utilization above FAST", () => {
    expect(accurate().aggregate.meanUtilization).toBeGreaterThan(fast().aggregate.meanUtilization)
  })

  it("never regresses a set — every set uses at most FAST's sheet count", () => {
    const f = fast().sets
    const a = accurate().sets
    a.forEach((set, i) => expect(set.sheets).toBeLessThanOrEqual(f[i]!.sheets))
  })

  it("is deterministic — same corpus + version ⇒ identical report", () => {
    expect(accurate()).toEqual(accurate())
  })

  it("matches the committed accurate-v1 baseline", () => {
    expect(accurate()).toMatchSnapshot()
  })
})
