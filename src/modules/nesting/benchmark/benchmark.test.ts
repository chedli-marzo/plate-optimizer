import { describe, expect, it } from "vitest"

import { formatReport, runBenchmark } from "./run-benchmark"

/**
 * The nesting baseline gate (FT-140). `runBenchmark` is deterministic, so its report is pinned by a
 * committed snapshot: any change to the packer/metrics that moves the numbers shows up as a snapshot diff
 * here (update it deliberately, with an `ALGORITHM_VERSION` bump, when an optimization is meant to improve
 * them). `pnpm bench:nesting` runs this folder and prints the scoreboard below.
 */
describe("nesting benchmark baseline", () => {
  it("prints the scoreboard (visible under `pnpm bench:nesting`)", () => {
    // eslint-disable-next-line no-console
    console.log(`\n${formatReport(runBenchmark())}\n`)
  })

  it("matches the committed baseline (same input + ALGORITHM_VERSION ⇒ identical numbers)", () => {
    expect(runBenchmark()).toMatchSnapshot()
  })
})
