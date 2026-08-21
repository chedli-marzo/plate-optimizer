/**
 * The nesting benchmark runner (FT-140) — a **pure, deterministic** function that nests every
 * {@link BenchmarkSet} through the shipped engine and reports the quality numbers, tagged by
 * `ALGORITHM_VERSION`. It drives the same pure pipeline the service does — inset the sheet by
 * `edgeMargin`, `rectanglePackingStrategy.pack`, `computeMetrics`, `calculateCost` — but with **no I/O**
 * (no DB, no clock, no RNG), so the same corpus + version always yields identical numbers. That is what
 * makes the committed baseline a meaningful regression gate for FT-150/170/190.
 *
 * **Run time is deliberately absent** from this report: timing is machine-dependent and would break the
 * "identical numbers" guarantee. The CLI wrapper prints wall-clock separately; the baseline snapshot holds
 * only the deterministic quality metrics.
 */
import { ALGORITHM_VERSION } from "@/modules/nesting/constants/nesting-algorithm"
import type { NestingStrategy } from "@/modules/nesting/domain/nesting-plan"
import { calculateCost } from "@/modules/nesting/metrics/calculate-cost"
import { computeMetrics } from "@/modules/nesting/metrics/compute-metrics"
import { rectanglePackingStrategy } from "@/modules/nesting/strategy/rectangle-packing-strategy"

import { BENCHMARK_CORPUS, type BenchmarkSet } from "./corpus"

/** Per-set quality result — the row the scoreboard prints and the baseline pins. */
export interface BenchmarkSetResult {
  readonly name: string
  readonly parts: number // distinct part types in the set
  readonly placements: number // Σ quantity — how many pieces were nested
  readonly sheets: number
  readonly utilization: number // 0–1, true polygon area / consumed sheet area
  readonly wastePercent: number
  readonly cost: number | null // PER_SHEET/PER_KG material cost, or null when unpriced
}

/** The whole scoreboard for one corpus run, tagged by the packer version that produced it. */
export interface BenchmarkReport {
  readonly algorithmVersion: string
  readonly sets: readonly BenchmarkSetResult[]
  readonly aggregate: {
    readonly totalSheets: number
    readonly meanUtilization: number // simple mean of per-set utilization
    readonly totalCost: number | null // Σ set cost (null if every set is unpriced)
  }
}

/** Round to `d` decimals so the baseline stays clean and stable (avoids long float tails). */
const round = (n: number, d: number): number => {
  const f = 10 ** d
  return Math.round(n * f) / f
}

/** Nest one set through the pure pipeline — mirrors `NestingService.run`'s pack/measure steps exactly. */
const runSet = (
  set: BenchmarkSet,
  strategy: NestingStrategy,
  algorithmVersion: string,
): BenchmarkSetResult => {
  const { parameters: p } = set
  // The packer receives the USABLE rect (service insets by edgeMargin); metrics divide by the FULL sheet.
  const usableW = p.sheetWidth - 2 * p.edgeMargin
  const usableH = p.sheetHeight - 2 * p.edgeMargin

  const plan = strategy.pack({
    parts: set.parts,
    parameters: p,
    sheet: { width: usableW, height: usableH },
    algorithmVersion,
  })

  const metrics = computeMetrics({
    plan,
    parts: set.parts,
    parameters: p,
    thickness: p.sheetThickness, // corpus sets are single-stock, so the sheet thickness is the part thickness
  })

  const cost = calculateCost(
    { pricingMode: p.pricingMode, pricePerSheet: p.pricePerSheet, pricePerKg: p.pricePerKg },
    { sheetsRequired: metrics.sheetsRequired, stockWeight: metrics.stockWeight },
  )

  return {
    name: set.name,
    parts: set.parts.length,
    placements: set.parts.reduce((sum, part) => sum + part.quantity, 0),
    sheets: metrics.sheetsRequired,
    utilization: round(metrics.utilization, 4),
    wastePercent: round(metrics.wastePercent, 2),
    cost: cost === null ? null : round(cost, 2),
  }
}

/**
 * Run the whole corpus into a versioned, deterministic report. `strategy` defaults to the shipped
 * `rectanglePackingStrategy` (multi-start, `fast-v2`); passing a single-ordering strategy lets a test
 * compare it against the `fast-v1` behaviour (the FT-150 usefulness proof), and passing
 * `polygonNestingStrategy` + `ACCURATE_ALGORITHM_VERSION` measures ACCURATE true-shape (FT-170). The
 * report is tagged with `algorithmVersion` so each packer's baseline is self-describing.
 */
export const runBenchmark = (
  corpus: readonly BenchmarkSet[] = BENCHMARK_CORPUS,
  strategy: NestingStrategy = rectanglePackingStrategy,
  algorithmVersion: string = ALGORITHM_VERSION,
): BenchmarkReport => {
  const sets = corpus.map((set) => runSet(set, strategy, algorithmVersion))
  const totalSheets = sets.reduce((sum, s) => sum + s.sheets, 0)
  const meanUtilization =
    sets.length > 0 ? round(sets.reduce((sum, s) => sum + s.utilization, 0) / sets.length, 4) : 0
  const priced = sets.filter((s): s is BenchmarkSetResult & { cost: number } => s.cost !== null)
  const totalCost =
    priced.length > 0
      ? round(
          priced.reduce((sum, s) => sum + s.cost, 0),
          2,
        )
      : null

  return {
    algorithmVersion,
    sets,
    aggregate: { totalSheets, meanUtilization, totalCost },
  }
}

const pct = (ratio: number): string => `${(ratio * 100).toFixed(1)}%`
const pad = (s: string | number, n: number): string => String(s).padEnd(n)
const padStart = (s: string | number, n: number): string => String(s).padStart(n)

/**
 * Render a report as a human-readable scoreboard: a one-line aggregate summary (easy to diff between two
 * runs) followed by a per-set table. Pure — the CLI wrapper prints the returned string.
 */
export const formatReport = (report: BenchmarkReport): string => {
  const { aggregate: a } = report
  const summary =
    `[${report.algorithmVersion}] ${report.sets.length} sets · ` +
    `${a.totalSheets} sheets · ${pct(a.meanUtilization)} mean util · ` +
    `${a.totalCost === null ? "—" : a.totalCost} cost`

  const header =
    `${pad("set", 22)}${padStart("pieces", 8)}${padStart("sheets", 8)}` +
    `${padStart("util", 9)}${padStart("waste", 9)}${padStart("cost", 10)}`
  const rows = report.sets.map(
    (s) =>
      `${pad(s.name, 22)}${padStart(s.placements, 8)}${padStart(s.sheets, 8)}` +
      `${padStart(pct(s.utilization), 9)}${padStart(pct(s.wastePercent / 100), 9)}` +
      `${padStart(s.cost === null ? "—" : s.cost, 10)}`,
  )

  return [summary, "", header, ...rows].join("\n")
}
