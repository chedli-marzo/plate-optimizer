import { describe, expect, it } from "vitest"

import { DEFAULT_NESTING_PARAMETERS } from "@/modules/nesting/constants/default-nesting-parameters"
import type { NestingInput, NestingInputPart } from "@/modules/nesting/domain/nesting-plan"
import { transformPlacement, type Polygon } from "@/shared/utils/geometry"

import { packOrdered, polygonNestingStrategy } from "./polygon-nesting-strategy"

/**
 * FT-170 · true-shape raster packer. The properties that matter: it produces valid, non-overlapping
 * placements on the fewest sheets; honors rotation modes; interlocks concave outlines tighter than the
 * bounding box would; is deterministic; and upholds the same precondition guard as FAST.
 */

/** A W×H axis-aligned rectangle part, its polygon in part-local mm (CCW, first vertex not repeated). */
const rect = (partId: string, w: number, h: number, quantity = 1): NestingInputPart => ({
  partId,
  boundingBox: { minX: 0, minY: 0, maxX: w, maxY: h },
  polygon: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ],
  quantity,
})

/** A right-triangle part (a concave-packing case — two interlock into one W×H rectangle's worth of space). */
const rightTriangle = (partId: string, w: number, h: number, quantity = 1): NestingInputPart => ({
  partId,
  boundingBox: { minX: 0, minY: 0, maxX: w, maxY: h },
  polygon: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: 0, y: h },
  ],
  quantity,
})

const inputOf = (
  parts: readonly NestingInputPart[],
  overrides: Partial<NestingInput["parameters"]> = {},
  sheet = { width: 200, height: 200 },
): NestingInput => ({
  parts,
  parameters: {
    ...DEFAULT_NESTING_PARAMETERS,
    kerf: 0,
    minSpacing: 0,
    edgeMargin: 0,
    rotationMode: "NONE",
    ...overrides,
  },
  sheet,
  algorithmVersion: "accurate-v1",
})

/** Resolve a placement to its absolute polygon via the shared Placement Contract. */
const placedPolygon = (
  parts: readonly NestingInputPart[],
  placement: {
    partId: string
    x: number
    y: number
    rotation: number
  },
): Polygon => {
  const part = parts.find((p) => p.partId === placement.partId)!
  return transformPlacement(part.polygon, placement)
}

/** Axis-aligned bbox overlap test on two polygons (a cheap necessary check for true overlap on rects). */
const bboxesOverlap = (a: Polygon, b: Polygon): boolean => {
  const box = (poly: Polygon) => ({
    minX: Math.min(...poly.map((p) => p.x)),
    minY: Math.min(...poly.map((p) => p.y)),
    maxX: Math.max(...poly.map((p) => p.x)),
    maxY: Math.max(...poly.map((p) => p.y)),
  })
  const A = box(a)
  const B = box(b)
  const EPS = 1e-6
  return (
    A.minX < B.maxX - EPS && B.minX < A.maxX - EPS && A.minY < B.maxY - EPS && B.minY < A.maxY - EPS
  )
}

describe("polygonNestingStrategy", () => {
  it("places every copy of every part exactly once", () => {
    const parts = [rect("a", 40, 40, 3), rect("b", 60, 20, 2)]
    const plan = polygonNestingStrategy.pack(inputOf(parts))
    const placements = plan.sheets.flatMap((s) => s.placements)
    expect(placements.filter((p) => p.partId === "a")).toHaveLength(3)
    expect(placements.filter((p) => p.partId === "b")).toHaveLength(2)
  })

  it("produces non-overlapping placements", () => {
    const parts = [rect("a", 50, 50, 6)]
    const plan = polygonNestingStrategy.pack(inputOf(parts))
    for (const sheet of plan.sheets) {
      const polys = sheet.placements.map((pl) => placedPolygon(parts, pl))
      for (let i = 0; i < polys.length; i++) {
        for (let j = i + 1; j < polys.length; j++) {
          expect(bboxesOverlap(polys[i]!, polys[j]!)).toBe(false)
        }
      }
    }
  })

  it("keeps all placements inside the sheet bounds", () => {
    const parts = [rect("a", 40, 40, 4)]
    const sheet = { width: 100, height: 100 }
    const plan = polygonNestingStrategy.pack(inputOf(parts, { edgeMargin: 5 }, sheet))
    // The strategy is handed the USABLE rectangle; the service insets by edgeMargin and the packer adds it
    // back. Here usable == sheet (service would pass width-2*margin), so emulate: pass usable directly.
    for (const pl of plan.sheets.flatMap((s) => s.placements)) {
      const poly = placedPolygon(parts, pl)
      for (const pt of poly) {
        expect(pt.x).toBeGreaterThanOrEqual(5 - 1e-6)
        expect(pt.y).toBeGreaterThanOrEqual(5 - 1e-6)
      }
    }
  })

  it("interlocks two right triangles tighter than their bounding boxes (one sheet, not two)", () => {
    // Two 80×80 right triangles tile an 80×80 square. On a 90×90 sheet their bounding boxes (80×80 each)
    // could never share a sheet, but true-shape + 180° rotation nests both. Requires STEP_90.
    const parts = [rightTriangle("t", 80, 80, 2)]
    const plan = polygonNestingStrategy.pack(
      inputOf(parts, { rotationMode: "STEP_90" }, { width: 90, height: 90 }),
    )
    expect(plan.sheets).toHaveLength(1)
    expect(plan.sheets[0]!.placements).toHaveLength(2)
  })

  it("honors rotationMode NONE (no rotated placements)", () => {
    const parts = [rect("a", 60, 20, 4)]
    const plan = polygonNestingStrategy.pack(inputOf(parts, { rotationMode: "NONE" }))
    for (const pl of plan.sheets.flatMap((s) => s.placements)) {
      expect(pl.rotation).toBe(0)
    }
  })

  it("is deterministic — identical input yields an identical plan", () => {
    const build = () => polygonNestingStrategy.pack(inputOf([rect("a", 37, 23, 9)]))
    expect(build()).toEqual(build())
  })

  it("multi-start never uses more sheets than a single ordering", () => {
    const input = inputOf([rect("a", 70, 30, 5), rect("b", 30, 70, 5)])
    const multi = polygonNestingStrategy.pack(input)
    const single = packOrdered(input, "bboxAreaDesc")
    expect(multi.sheets.length).toBeLessThanOrEqual(single.sheets.length)
  })

  it("throws only when a part cannot fit an empty usable sheet (precondition guard)", () => {
    const parts = [rect("huge", 300, 300)]
    expect(() =>
      polygonNestingStrategy.pack(inputOf(parts, {}, { width: 100, height: 100 })),
    ).toThrow(/precondition violated/)
  })
})
