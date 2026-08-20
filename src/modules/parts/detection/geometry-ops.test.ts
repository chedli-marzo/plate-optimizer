import { describe, expect, it } from "vitest"

import type { Point, Polygon } from "../domain/geometry"
import {
  arcToPolyline,
  bsplineToPolyline,
  circleToPolygon,
  closesWithinTolerance,
  collapseDuplicatePoints,
  computeBoundingBox,
  ellipseToPolygon,
  bulgeToArcPoints,
  ellipticalArcToPolyline,
  expandPolylineBulges,
  ensureCcw,
  EPSILON,
  isSimplePolygon,
  pointInPolygon,
  segmentsIntersect,
  signedArea,
} from "./geometry-ops"

// A unit-ish square wound counter-clockwise (Y-up), first vertex NOT repeated.
const ccwSquare: Polygon = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]
const cwSquare: Polygon = [...ccwSquare].reverse()

const radiusFrom = (c: Point, p: Point) => Math.hypot(p.x - c.x, p.y - c.y)

describe("signedArea", () => {
  it("is positive for a CCW ring and negative for its reverse (equal magnitude)", () => {
    expect(signedArea(ccwSquare)).toBe(10_000)
    expect(signedArea(cwSquare)).toBe(-10_000)
  })

  it("is ~0 for collinear points (zero enclosed area)", () => {
    const collinear: Polygon = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
    ]
    expect(Math.abs(signedArea(collinear))).toBeLessThanOrEqual(EPSILON)
  })
})

describe("ensureCcw", () => {
  it("reverses a CW ring to CCW", () => {
    const result = ensureCcw(cwSquare)
    expect(signedArea(result)).toBeGreaterThan(0)
  })

  it("returns an already-CCW ring unchanged (idempotent, same reference)", () => {
    expect(ensureCcw(ccwSquare)).toBe(ccwSquare)
  })

  it("preserves the vertex set (same points, order possibly reversed)", () => {
    const result = ensureCcw(cwSquare)
    expect([...result].sort((a, b) => a.x - b.x || a.y - b.y)).toEqual(
      [...ccwSquare].sort((a, b) => a.x - b.x || a.y - b.y),
    )
  })
})

describe("collapseDuplicatePoints", () => {
  it("collapses adjacent coincident points and drops a trailing copy of the first", () => {
    const raw: Point[] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 }, // adjacent duplicate
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
      { x: 0, y: 0 }, // trailing == first
    ]
    expect(collapseDuplicatePoints(raw)).toEqual(ccwSquare)
  })

  it("keeps points just outside EPSILON", () => {
    const raw: Point[] = [
      { x: 0, y: 0 },
      { x: 0, y: 2 * EPSILON }, // > EPSILON apart
    ]
    expect(collapseDuplicatePoints(raw)).toHaveLength(2)
  })

  it("returns a clean ring unchanged", () => {
    expect(collapseDuplicatePoints(ccwSquare)).toEqual(ccwSquare)
  })
})

describe("closesWithinTolerance", () => {
  it("is true when first ≈ last (within EPSILON)", () => {
    expect(
      closesWithinTolerance([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 0, y: 0 },
      ]),
    ).toBe(true)
    expect(
      closesWithinTolerance([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: EPSILON / 2, y: 0 },
      ]),
    ).toBe(true)
  })

  it("is false for a clearly open ring", () => {
    expect(
      closesWithinTolerance([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ]),
    ).toBe(false)
  })

  it("is false with fewer than 2 points", () => {
    expect(closesWithinTolerance([])).toBe(false)
    expect(closesWithinTolerance([{ x: 0, y: 0 }])).toBe(false)
  })
})

describe("computeBoundingBox", () => {
  it("computes min/max over a ring including negative coordinates", () => {
    const ring: Polygon = [
      { x: -10, y: -5 },
      { x: 20, y: -5 },
      { x: 20, y: 30 },
      { x: -10, y: 30 },
    ]
    expect(computeBoundingBox(ring)).toEqual({ minX: -10, minY: -5, maxX: 20, maxY: 30 })
  })
})

describe("circleToPolygon", () => {
  const center: Point = { x: 0, y: 0 }

  it("produces `segments` vertices with the first at angle 0 (+X), not repeated", () => {
    const poly = circleToPolygon(center, 10, 4)
    expect(poly).toHaveLength(4)
    expect(poly[0]!.x).toBeCloseTo(10)
    expect(poly[0]!.y).toBeCloseTo(0)
  })

  it("is CCW and every vertex sits at `radius` from the center", () => {
    const poly = circleToPolygon(center, 10, 32)
    expect(signedArea(poly)).toBeGreaterThan(0)
    for (const p of poly) expect(radiusFrom(center, p)).toBeCloseTo(10)
  })

  it("matches the expected 4-segment vertices", () => {
    const poly = circleToPolygon(center, 10, 4)
    expect(poly[1]!.x).toBeCloseTo(0)
    expect(poly[1]!.y).toBeCloseTo(10)
    expect(poly[2]!.x).toBeCloseTo(-10)
    expect(poly[2]!.y).toBeCloseTo(0)
    expect(poly[3]!.x).toBeCloseTo(0)
    expect(poly[3]!.y).toBeCloseTo(-10)
  })

  it("floors `segments` to 3 (a mis-set env can never yield a 1-/2-gon)", () => {
    expect(circleToPolygon(center, 10, 1)).toHaveLength(3)
    expect(circleToPolygon(center, 10, 2)).toHaveLength(3)
  })
})

describe("arcToPolyline", () => {
  const center: Point = { x: 0, y: 0 }

  it("keeps every point on the arc radius and preserves exact endpoints", () => {
    const chain = arcToPolyline(center, 10, 0, Math.PI / 2, 16)
    for (const p of chain) expect(radiusFrom(center, p)).toBeCloseTo(10)
    expect(chain[0]!.x).toBeCloseTo(10)
    expect(chain[0]!.y).toBeCloseTo(0)
    expect(chain[chain.length - 1]!.x).toBeCloseTo(0)
    expect(chain[chain.length - 1]!.y).toBeCloseTo(10)
  })

  it("takes the short CCW arc when the sweep wraps past 0", () => {
    // start ≈ 350°, end ≈ 10° → a 20° arc, never the 340° reflex.
    const chain = arcToPolyline(center, 10, (350 * Math.PI) / 180, (10 * Math.PI) / 180, 36)
    // A 20° arc chord stays in the +X half; no point should reach the −X side.
    for (const p of chain) expect(p.x).toBeGreaterThan(0)
    expect(chain[0]!.y).toBeCloseTo(10 * Math.sin((350 * Math.PI) / 180))
    expect(chain[chain.length - 1]!.y).toBeCloseTo(10 * Math.sin((10 * Math.PI) / 180))
  })

  it("floors the step count so even a tiny arc yields ≥ 2 segments (≥ 3 points)", () => {
    expect(arcToPolyline(center, 10, 0, 0.001, 4).length).toBeGreaterThanOrEqual(3)
  })
})

describe("ellipseToPolygon", () => {
  const center: Point = { x: 0, y: 0 }

  it("produces a CCW ring whose bbox matches the axes (2·major × 2·minor)", () => {
    const ring = ellipseToPolygon(center, { x: 20, y: 0 }, 0.5, 64)
    expect(signedArea(ring)).toBeGreaterThan(0)
    const bb = computeBoundingBox(ring)
    expect(bb.maxX - bb.minX).toBeCloseTo(40) // 2 × major (20)
    expect(bb.maxY - bb.minY).toBeCloseTo(20) // 2 × minor (20 × 0.5)
  })

  it("starts at the major-axis tip and returns `segments` vertices (no repeated first)", () => {
    const ring = ellipseToPolygon(center, { x: 20, y: 0 }, 0.5, 12)
    expect(ring).toHaveLength(12)
    expect(ring[0]!.x).toBeCloseTo(20)
    expect(ring[0]!.y).toBeCloseTo(0)
  })
})

describe("bsplineToPolyline (non-rational de Boor)", () => {
  // Degree-1 clamped B-spline interpolates its control polygon.
  const ctrl: Polygon = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
  ]
  const knots = [0, 0, 0.5, 1, 1] // length = n(3) + degree(1) + 1

  it("evaluates a degree-1 spline along its control polygon, endpoints pinned", () => {
    const chain = bsplineToPolyline(ctrl, knots, 1, 32)!
    expect(chain).not.toBeNull()
    expect(chain[0]!.x).toBeCloseTo(0)
    expect(chain[0]!.y).toBeCloseTo(0)
    const last = chain[chain.length - 1]!
    expect(last.x).toBeCloseTo(10)
    expect(last.y).toBeCloseTo(10)
  })

  it("returns null for a structurally invalid definition (bad knot count / low degree)", () => {
    expect(bsplineToPolyline(ctrl, [0, 0, 1, 1], 1, 8)).toBeNull() // wrong knot length
    expect(bsplineToPolyline(ctrl, knots, 0, 8)).toBeNull() // degree < 1
    expect(bsplineToPolyline([{ x: 0, y: 0 }], [0, 0], 1, 8)).toBeNull() // too few control points
  })
})

describe("segmentsIntersect", () => {
  it("detects a proper crossing", () => {
    expect(
      segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }),
    ).toBe(true)
  })
  it("is false for disjoint segments", () => {
    expect(segmentsIntersect({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 5 }, { x: 1, y: 5 })).toBe(
      false,
    )
  })
  it("detects a shared endpoint (touch)", () => {
    expect(segmentsIntersect({ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 })).toBe(
      true,
    )
  })
})

describe("isSimplePolygon", () => {
  it("accepts a convex square", () => {
    expect(
      isSimplePolygon([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ]),
    ).toBe(true)
  })
  it("rejects a self-intersecting bowtie", () => {
    expect(
      isSimplePolygon([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 0, y: 10 },
        { x: 10, y: 10 },
      ]),
    ).toBe(false)
  })
})

describe("pointInPolygon", () => {
  const square: Polygon = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ]
  it("is true for an interior point, false for an exterior one", () => {
    expect(pointInPolygon({ x: 5, y: 5 }, square)).toBe(true)
    expect(pointInPolygon({ x: 15, y: 5 }, square)).toBe(false)
  })
})

describe("ellipticalArcToPolyline", () => {
  it("returns an open chain with exact endpoints over the sweep", () => {
    const chain = ellipticalArcToPolyline({ x: 0, y: 0 }, { x: 20, y: 0 }, 0.5, 0, Math.PI, 32)
    expect(chain[0]!.x).toBeCloseTo(20) // t=0 → major-axis tip
    expect(chain[0]!.y).toBeCloseTo(0)
    expect(chain[chain.length - 1]!.x).toBeCloseTo(-20) // t=π → opposite tip
    expect(chain[chain.length - 1]!.y).toBeCloseTo(0)
  })
})

describe("bulgeToArcPoints (FT-120 · R3)", () => {
  const a: Point = { x: 0, y: 0 }
  const b: Point = { x: 10, y: 0 }

  it("pins exact endpoints and keeps points on the arc radius (semicircle, bulge 1)", () => {
    const pts = bulgeToArcPoints(a, b, 1, 32)
    const center: Point = { x: 5, y: 0 }
    for (const p of pts) expect(radiusFrom(center, p)).toBeCloseTo(5)
    expect(pts[pts.length - 1]).toEqual({ x: 10, y: 0 }) // exact end
  })

  it("bends BELOW the chord for a positive bulge (CCW start→end, DXF sign)", () => {
    const pts = bulgeToArcPoints(a, b, 1, 32)
    const minY = Math.min(...pts.map((p) => p.y))
    expect(minY).toBeCloseTo(-5) // sagitta downward
  })

  it("bends ABOVE the chord for a negative bulge (clockwise)", () => {
    const pts = bulgeToArcPoints(a, b, -1, 32)
    const maxY = Math.max(...pts.map((p) => p.y))
    expect(maxY).toBeCloseTo(5)
  })

  it("returns a straight step for a zero bulge", () => {
    expect(bulgeToArcPoints(a, b, 0, 32)).toEqual([{ x: 10, y: 0 }])
  })

  it("scales the point count with the arc's included angle", () => {
    const semicircle = bulgeToArcPoints(a, b, 1, 64) // θ = π → ~half the segments
    const shallow = bulgeToArcPoints(a, b, 0.1, 64) // small θ → few points
    expect(semicircle.length).toBeGreaterThan(shallow.length)
  })
})

describe("expandPolylineBulges (FT-120 · R3)", () => {
  it("expands a 2-vertex closed polyline of two semicircles into a full circle", () => {
    const ring = expandPolylineBulges(
      [
        { x: 0, y: 0, bulge: 1 },
        { x: 10, y: 0, bulge: 1 },
      ],
      true,
      64,
    )
    const bb = computeBoundingBox(ring)
    expect(bb.minX).toBeCloseTo(0)
    expect(bb.maxX).toBeCloseTo(10)
    expect(bb.minY).toBeCloseTo(-5)
    expect(bb.maxY).toBeCloseTo(5)
    // Area of a radius-5 circle ≈ 78.54.
    expect(Math.abs(signedArea(ring))).toBeCloseTo(78.54, 0)
  })

  it("leaves a straight (bulge-free) polyline unchanged", () => {
    const verts = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]
    expect(expandPolylineBulges(verts, false, 64)).toEqual(verts)
  })
})
