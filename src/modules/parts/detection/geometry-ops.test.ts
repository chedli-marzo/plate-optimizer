import { describe, expect, it } from "vitest"

import type { Point, Polygon } from "../domain/geometry"
import {
  circleToPolygon,
  closesWithinTolerance,
  collapseDuplicatePoints,
  computeBoundingBox,
  ensureCcw,
  EPSILON,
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
