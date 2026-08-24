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

/**
 * A modest **800 × 600** benchmark sheet (not the 3000 × 1500 default) with a shared price. The small
 * sheet is deliberate: every set is sized to **spill across several sheets**, so sheet count and
 * utilization actually respond to packing quality. On a sheet large enough to hold a whole set, utilization
 * collapses to area ÷ sheet-area — packing-independent — and the benchmark would be blind to the very
 * improvements (multi-start, true-shape) it exists to gate.
 */
const params = (over: Partial<NestingParametersValues> = {}): NestingParametersValues => ({
  ...DEFAULT_NESTING_PARAMETERS,
  sheetWidth: 800,
  sheetHeight: 600,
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

/**
 * A right-triangle part (legs along +x and +y from the origin) — a **concave-packing** case: its bounding
 * box is half air, so bbox (FAST) packing wastes ~50%, while true-shape (ACCURATE) interlocks two opposed
 * triangles into one bbox's worth of space. The FT-170 true-shape win lever.
 */
const rightTrianglePart = (
  id: string,
  w: number,
  h: number,
  quantity: number,
): NestingInputPart => ({
  partId: id,
  boundingBox: { minX: 0, minY: 0, maxX: w, maxY: h },
  polygon: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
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
    name: "small-plates",
    description: "60 identical 120×120 plates — dense small-part packing across sheets.",
    parts: [rectPart("plate", 120, 120, 60)],
    parameters: params(),
  },
  {
    name: "mixed-rectangles",
    description: "Assorted rectangles, varied aspect ratios and sizes — FFD-ordering sensitive.",
    parts: [
      rectPart("r-200x100", 200, 100, 12),
      rectPart("r-300x50", 300, 50, 10),
      rectPart("r-150x150", 150, 150, 8),
      rectPart("r-350x220", 350, 220, 6),
    ],
    parameters: params(),
  },
  {
    name: "large-plates",
    description: "10 large 380×280 plates — coarse packing, few per sheet.",
    parts: [rectPart("plate", 380, 280, 10)],
    parameters: params(),
  },
  {
    name: "tall-strips",
    description: "30 long 500×70 strips — rotation-sensitive placement.",
    parts: [rectPart("strip", 500, 70, 30)],
    parameters: params(),
  },
  {
    name: "circles",
    description: "30 tessellated r=80 circles — bbox packing wastes the corners.",
    parts: [circlePart("disc", 80, 30)],
    parameters: params(),
  },
  {
    name: "mixed-heterogeneous",
    description:
      "Four dissimilar part types (a tall strip among plates) — the ordering-sensitive case where " +
      "first-fit-decreasing is beaten by a height-first ordering (the multi-start target, FT-150).",
    parts: [
      rectPart("a", 300, 200, 4),
      rectPart("b", 250, 120, 6),
      rectPart("c", 180, 180, 5),
      rectPart("d", 90, 400, 3),
    ],
    parameters: params(),
  },
]

/**
 * A separate **true-shape comparison corpus** (FT-170) — concave (right-triangle) sets whose bounding
 * boxes are half air. FAST (bbox) packing cannot interlock them and spills onto extra sheets; ACCURATE
 * (true-shape) nests two opposed triangles into one rectangle's space and saves whole sheets. Kept apart
 * from {@link BENCHMARK_CORPUS} so the FAST baseline (and the FT-150 multi-start comparison) stay
 * undisturbed; the FT-170 benchmark test runs FAST vs ACCURATE over THIS corpus to prove the win. Every
 * part fits the usable sheet (the integrity test enforces it for this corpus too).
 */
export const TRUE_SHAPE_CORPUS: readonly BenchmarkSet[] = [
  {
    name: "triangles-large",
    description: "12 right triangles 380×280 — bbox packing spills to 3 sheets; true-shape fits 2.",
    parts: [rightTrianglePart("tri-l", 380, 280, 12)],
    parameters: params(),
  },
  {
    name: "triangles-small",
    description:
      "24 right triangles 250×190 — true-shape interlocks opposed pairs to save a sheet.",
    parts: [rightTrianglePart("tri-s", 250, 190, 24)],
    parameters: params(),
  },
]
