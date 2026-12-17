import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import { DEFAULT_NESTING_PARAMETERS } from "@/modules/nesting/constants/default-nesting-parameters"
import type {
  NestingInput,
  NestingInputPart,
  Placement,
} from "@/modules/nesting/domain/nesting-plan"
import type { NestingParametersValues } from "@/modules/nesting/constants/default-nesting-parameters"
import type { BoundingBox, Polygon } from "@/shared/utils/geometry"

import { ORDERINGS } from "./ordering"
import { packOrdered, rectanglePackingStrategy } from "./rectangle-packing-strategy"

const { pack } = rectanglePackingStrategy

const bbox = (w: number, h: number): BoundingBox => ({ minX: 0, minY: 0, maxX: w, maxY: h })
const poly = (w: number, h: number): Polygon => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
]
const part = (partId: string, w: number, h: number, quantity: number): NestingInputPart => ({
  partId,
  boundingBox: bbox(w, h),
  polygon: poly(w, h),
  quantity,
})

const params = (over: Partial<NestingParametersValues> = {}): NestingParametersValues => ({
  ...DEFAULT_NESTING_PARAMETERS,
  kerf: 0,
  minSpacing: 0,
  edgeMargin: 0,
  rotationMode: "NONE",
  ...over,
})

const input = (
  parts: readonly NestingInputPart[],
  over: Partial<NestingParametersValues> & { usableW?: number; usableH?: number } = {},
): NestingInput => {
  const { usableW = 200, usableH = 200, ...paramOver } = over
  return {
    parts,
    parameters: params(paramOver),
    sheet: { width: usableW, height: usableH },
    algorithmVersion: "fast-v1",
  }
}

/** The axis-aligned footprint of a placement given the part's un-rotated dimensions. */
const rectOf = (p: Placement, w: number, h: number) => {
  const [pw, ph] = p.rotation === 90 ? [h, w] : [w, h]
  return { x0: p.x, y0: p.y, x1: p.x + pw, y1: p.y + ph }
}

const EPS = 1e-6

/** Do two axis-aligned rects overlap by more than EPS? (Touching edges is not an overlap.) */
const overlaps = (a: ReturnType<typeof rectOf>, b: ReturnType<typeof rectOf>): boolean =>
  a.x0 < b.x1 - EPS && b.x0 < a.x1 - EPS && a.y0 < b.y1 - EPS && b.y0 < a.y1 - EPS

const allPlacements = (plan: {
  sheets: readonly { placements: readonly Placement[] }[]
}): Placement[] => plan.sheets.flatMap((s) => [...s.placements])

describe("rectanglePackingStrategy", () => {
  it("places every part on one sheet when they all fit, without overlap and inside the sheet", () => {
    const plan = pack(input([part("a", 50, 50, 4)]))
    expect(plan.sheets).toHaveLength(1)
    const placements = allPlacements(plan)
    expect(placements).toHaveLength(4)
    for (const p of placements) {
      const r = rectOf(p, 50, 50)
      expect(r.x0).toBeGreaterThanOrEqual(-EPS)
      expect(r.y0).toBeGreaterThanOrEqual(-EPS)
      expect(r.x1).toBeLessThanOrEqual(200 + EPS)
      expect(r.y1).toBeLessThanOrEqual(200 + EPS)
    }
    for (let i = 0; i < placements.length; i++) {
      for (let j = i + 1; j < placements.length; j++) {
        expect(overlaps(rectOf(placements[i]!, 50, 50), rectOf(placements[j]!, 50, 50))).toBe(false)
      }
    }
  })

  it("keeps parts ≥ (kerf + minSpacing) apart via the gutter", () => {
    const gap = 5 // kerf 2 + minSpacing 3
    const plan = pack(input([part("a", 50, 50, 4)], { kerf: 2, minSpacing: 3 }))
    const placements = allPlacements(plan)
    // Grow each part rect by `gap` on the right/top (the footprint) — footprints must not overlap.
    const grown = placements.map((p) => {
      const r = rectOf(p, 50, 50)
      return { x0: r.x0, y0: r.y0, x1: r.x1 + gap, y1: r.y1 + gap }
    })
    for (let i = 0; i < grown.length; i++) {
      for (let j = i + 1; j < grown.length; j++) {
        expect(overlaps(grown[i]!, grown[j]!)).toBe(false)
      }
    }
  })

  it("insets every placement by edgeMargin (usable rect offset back into sheet space)", () => {
    // sheetWidth/Height 200, edgeMargin 10 → usable 180; caller passes usable dims.
    const plan = pack(input([part("a", 40, 40, 2)], { edgeMargin: 10, usableW: 180, usableH: 180 }))
    for (const p of allPlacements(plan)) {
      const r = rectOf(p, 40, 40)
      expect(r.x0).toBeGreaterThanOrEqual(10 - EPS) // ≥ edgeMargin from the left/bottom edge
      expect(r.y0).toBeGreaterThanOrEqual(10 - EPS)
      expect(r.x1).toBeLessThanOrEqual(190 + EPS) // ≤ sheetWidth - edgeMargin
      expect(r.y1).toBeLessThanOrEqual(190 + EPS)
    }
  })

  it("never rotates when rotationMode is NONE", () => {
    const plan = pack(input([part("a", 30, 60, 3)], { rotationMode: "NONE" }))
    expect(allPlacements(plan).every((p) => p.rotation === 0)).toBe(true)
  })

  it("rotates a part 90° when STEP_90 is needed to fit a narrow sheet", () => {
    // 150×40 part cannot fit width 100 un-rotated; a 90° swap (40×150) fits.
    const plan = pack(
      input([part("bar", 150, 40, 1)], { rotationMode: "STEP_90", usableW: 100, usableH: 500 }),
    )
    const placements = allPlacements(plan)
    expect(placements).toHaveLength(1)
    expect(placements[0]!.rotation).toBe(90)
  })

  it("treats FREE like STEP_90 in the MVP (90° swap available)", () => {
    const plan = pack(
      input([part("bar", 150, 40, 1)], { rotationMode: "FREE", usableW: 100, usableH: 500 }),
    )
    expect(allPlacements(plan)[0]!.rotation).toBe(90)
  })

  it("overflows onto multiple sheets when parts exceed one sheet's capacity", () => {
    // usable 130×60 holds two 60×60 parts per sheet → 3 parts ⇒ 2 sheets.
    const plan = pack(input([part("a", 60, 60, 3)], { usableW: 130, usableH: 60 }))
    expect(plan.sheets).toHaveLength(2)
    expect(plan.sheets[0]!.placements).toHaveLength(2)
    expect(plan.sheets[1]!.placements).toHaveLength(1)
    expect(plan.sheets.map((s) => s.index)).toEqual([0, 1])
  })

  it("is deterministic — the same input yields a deep-equal plan", () => {
    const parts = [part("z", 40, 20, 2), part("a", 80, 30, 1), part("m", 25, 25, 3)]
    expect(pack(input(parts))).toEqual(pack(input(parts)))
  })

  it("produces the expected layout for a known small case (snapshot of coordinates)", () => {
    const plan = pack(input([part("a", 50, 50, 2)], { usableW: 100, usableH: 100 }))
    expect(plan.sheets).toHaveLength(1)
    expect(plan.sheets[0]!.placements).toEqual([
      { partId: "a", x: 0, y: 0, rotation: 0 },
      { partId: "a", x: 50, y: 0, rotation: 0 },
    ])
  })

  it("places a degenerate zero-area part rather than dropping it", () => {
    const plan = pack(input([part("dot", 0, 0, 1)]))
    expect(allPlacements(plan)).toHaveLength(1)
    expect(allPlacements(plan)[0]).toEqual({ partId: "dot", x: 0, y: 0, rotation: 0 })
  })

  it("throws a defensive precondition error when a part cannot fit an empty sheet", () => {
    expect(() =>
      pack(input([part("huge", 5000, 5000, 1)], { usableW: 100, usableH: 100 })),
    ).toThrow(/precondition violated/)
  })

  it("returns an empty plan for zero parts", () => {
    expect(pack(input([]))).toEqual({ sheets: [], ordering: "bboxAreaDesc" })
  })
})

describe("multi-start (FT-150)", () => {
  const heterogeneous = [
    part("a", 200, 100, 3),
    part("b", 300, 50, 4),
    part("c", 150, 150, 2),
    part("d", 90, 90, 5),
  ]
  const inp = input(heterogeneous, { usableW: 500, usableH: 400 })

  it("keeps the fewest-sheets plan across all orderings", () => {
    const counts = ORDERINGS.map((o) => packOrdered(inp, o.name).sheets.length)
    expect(pack(inp).sheets.length).toBe(Math.min(...counts))
  })

  it("never does worse than the default bboxAreaDesc ordering", () => {
    expect(pack(inp).sheets.length).toBeLessThanOrEqual(
      packOrdered(inp, "bboxAreaDesc").sheets.length,
    )
  })

  it("returns exactly one of the per-ordering candidate plans (no extra work)", () => {
    const candidates = ORDERINGS.map((o) => packOrdered(inp, o.name))
    expect(candidates).toContainEqual(pack(inp))
  })

  it("records a winning ordering drawn from ORDERINGS", () => {
    expect(ORDERINGS.map((o) => o.name)).toContain(pack(inp).ordering)
  })

  it("breaks sheet-count ties by priority — identical parts keep bboxAreaDesc (index 0)", () => {
    const identical = input([part("sq", 50, 50, 12)], { usableW: 200, usableH: 200 })
    expect(pack(identical).ordering).toBe("bboxAreaDesc")
  })

  it("is deterministic — same input yields an identical plan", () => {
    expect(pack(inp)).toEqual(pack(inp))
  })

  it("bounds the work multiplier to the fixed ordering set (≤ 4 packs)", () => {
    expect(ORDERINGS.length).toBeLessThanOrEqual(4)
  })
})

describe("purity — the pure packing layer touches no I/O", () => {
  const sources = [
    "./rectangle-packing-strategy.ts",
    "./ordering.ts",
    "./polygon-nesting-strategy.ts",
    "../domain/nesting-plan.ts",
  ]
  // Match real usage (imports + calls), not the word appearing in a "this layer is pure" comment.
  const forbidden = [
    /from\s+["'][^"']*prisma/i,
    /from\s+["'][^"']*server\/di/,
    /process\.env/,
    /Date\.now/,
    /Math\.random/,
  ]

  it.each(sources)("%s contains no Prisma / DI / env / clock / RNG", (rel) => {
    const src = readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8")
    for (const pattern of forbidden) {
      expect(src).not.toMatch(pattern)
    }
  })
})
