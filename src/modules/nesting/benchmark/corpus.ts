/**
 * The nesting benchmark corpus (FT-140) — a fixed, deterministic set of representative part-sets the
 * harness runs the engine over to produce a versioned quality scoreboard. **Internal tooling only**: no
 * DB, no UI, no product surface. Geometry is **synthesized** (not DXF-derived) on purpose — it is
 * self-contained and byte-reproducible, so "same input + `ALGORITHM_VERSION` ⇒ identical numbers" holds
 * without coupling to the parser or object storage. DXF-derived sets can be added later behind the same
 * `BenchmarkSet` shape.
 *
 * Each set is a plain {@link NestingInputPart}[] + the {@link NestingParametersValues} to nest under —
 * exactly the pure inputs `rectanglePackingStrategy.pack` + `computeMetrics` consume, so the harness needs
 * no service/repository. Every part is authored to fit the usable sheet (sheet minus `2 × edgeMargin`) so
 * a set never trips `PART_TOO_LARGE`; the corpus integrity test enforces this.
 */
import { DEFAULT_NESTING_PARAMETERS } from "@/modules/nesting/constants/default-nesting-parameters"
import type { NestingParametersValues } from "@/modules/nesting/constants/default-nesting-parameters"
import type { NestingInputPart } from "@/modules/nesting/domain/nesting-plan"
import type { Polygon } from "@/shared/utils/geometry"

export interface BenchmarkSet {
  readonly name: string
  readonly description: string
  readonly parts: readonly NestingInputPart[]
  readonly parameters: NestingParametersValues
}

/** A shared price so PER_SHEET material cost is a meaningful, comparable number across the corpus. */
const params = (over: Partial<NestingParametersValues> = {}): NestingParametersValues => ({
  ...DEFAULT_NESTING_PARAMETERS,
  pricePerSheet: 50,
  ...over,
})

/** An axis-aligned rectangle part at the origin — the simplest representative shape. */
const rectPart = (id: string, w: number, h: number, quantity: number): NestingInputPart => ({
  partId: id,
  boundingBox: { minX: 0, minY: 0, maxX: w, maxY: h },
  polygon: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ],
  quantity,
})

/** A tessellated circle part (CCW, first vertex not repeated), min-corner anchored at the origin. */
const circlePart = (id: string, r: number, quantity: number, segments = 64): NestingInputPart => {
  const polygon: Polygon = Array.from({ length: segments }, (_, i) => {
    const a = (2 * Math.PI * i) / segments
    return { x: r + r * Math.cos(a), y: r + r * Math.sin(a) }
  })
  return {
    partId: id,
    boundingBox: { minX: 0, minY: 0, maxX: 2 * r, maxY: 2 * r },
    polygon,
    quantity,
  }
}

/**
 * The corpus — ordered, names unique. Chosen to exercise distinct packing regimes: dense small parts,
 * mixed aspect ratios, a few large plates, long thin strips, and round parts (where bbox packing wastes
 * the corners — the set true-shape nesting will later have to beat).
 */
export const BENCHMARK_CORPUS: readonly BenchmarkSet[] = [
  {
    name: "many-small-squares",
    description: "40 identical 50×50 squares — dense small-part packing.",
    parts: [rectPart("sq", 50, 50, 40)],
    parameters: params(),
  },
  {
    name: "mixed-rectangles",
    description: "Assorted rectangles, varied aspect ratios and sizes.",
    parts: [
      rectPart("r-200x100", 200, 100, 10),
      rectPart("r-300x50", 300, 50, 8),
      rectPart("r-120x120", 120, 120, 6),
      rectPart("r-400x250", 400, 250, 4),
    ],
    parameters: params(),
  },
  {
    name: "few-large-plates",
    description: "6 large 900×600 plates — coarse packing, few per sheet.",
    parts: [rectPart("plate", 900, 600, 6)],
    parameters: params(),
  },
  {
    name: "tall-strips",
    description: "20 long 1000×80 strips — rotation-sensitive placement.",
    parts: [rectPart("strip", 1000, 80, 20)],
    parameters: params(),
  },
  {
    name: "circles",
    description: "24 tessellated r=90 circles — bbox packing wastes the corners.",
    parts: [circlePart("disc", 90, 24)],
    parameters: params(),
  },
]
