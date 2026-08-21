import { describe, expect, it } from "vitest"

import type { NestingInput, NestingStrategy } from "@/modules/nesting/domain/nesting-plan"
import { packOrdered } from "@/modules/nesting/strategy/rectangle-packing-strategy"

import { BENCHMARK_CORPUS } from "./corpus"
import { runBenchmark } from "./run-benchmark"

/**
 * FT-150 usefulness proof + runtime gate. The crafted strategy tests prove multi-start *selects* the best
 * ordering; THIS proves the feature is actually worth its cost on the corpus: fewer sheets, higher
 * utilization, no per-set regression, and a bounded runtime multiplier (multi-start deliberately trades
 * ~4× computation for better layouts, so we guard that the trade stays reasonable).
 */

/** The pre-FT-150 behaviour: a single-start packer under the priority-0 ordering (fast-v1 equivalent). */
const singleStart: NestingStrategy = {
  pack: (input: NestingInput) => packOrdered(input, "bboxAreaDesc"),
}

const single = runBenchmark(BENCHMARK_CORPUS, singleStart)
const multi = runBenchmark() // shipped multi-start (fast-v2)

describe("multi-start vs single-start on the corpus (FT-150)", () => {
  it("uses no more sheets on any set (no regression)", () => {
    for (const m of multi.sets) {
      const s = single.sets.find((x) => x.name === m.name)!
      expect(m.sheets, `${m.name} must not regress`).toBeLessThanOrEqual(s.sheets)
    }
  })

  it("cuts total sheets and lifts mean utilization overall", () => {
    expect(multi.aggregate.totalSheets).toBeLessThan(single.aggregate.totalSheets)
    expect(multi.aggregate.meanUtilization).toBeGreaterThanOrEqual(single.aggregate.meanUtilization)
  })

  it("wins the whole sheet on the ordering-sensitive set (3 → 2)", () => {
    const name = "mixed-heterogeneous"
    expect(single.sets.find((s) => s.name === name)!.sheets).toBe(3)
    expect(multi.sets.find((s) => s.name === name)!.sheets).toBe(2)
  })
})

describe("multi-start runtime gate (FT-150)", () => {
  const time = (strategy?: NestingStrategy): number => {
    const ITER = 200
    for (let i = 0; i < 20; i++) runBenchmark(BENCHMARK_CORPUS, strategy) // warmup
    const t0 = performance.now()
    for (let i = 0; i < ITER; i++) runBenchmark(BENCHMARK_CORPUS, strategy)
    return (performance.now() - t0) / ITER // ms per whole-corpus run
  }

  it("keeps the runtime multiplier bounded (~4 orderings; generous ceiling to avoid CI flake)", () => {
    const singleMs = time(singleStart)
    const multiMs = time() // default multi-start
    const ratio = multiMs / singleMs
    // eslint-disable-next-line no-console
    console.log(
      `\n[FT-150 runtime] single=${singleMs.toFixed(3)}ms/run multi=${multiMs.toFixed(3)}ms/run ratio=${ratio.toFixed(2)}×\n`,
    )
    // Structural bound is exactly ORDERINGS.length packs (~4×); assert a generous 10× so a pathological
    // regression fails while normal timing noise does not. Absolute ceiling catches a catastrophic blowup.
    expect(ratio).toBeLessThan(10)
    expect(multiMs).toBeLessThan(50)
  })
})
