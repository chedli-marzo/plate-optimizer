import { describe, expect, it } from "vitest"

import { polygonArea, type Polygon } from "."

describe("polygonArea", () => {
  it("returns the area of a unit square (1×1 = 1)", () => {
    const square: Polygon = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ]
    expect(polygonArea(square)).toBe(1)
  })

  it("returns the area of a rectangle (10×4 = 40)", () => {
    const rect: Polygon = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 4 },
      { x: 0, y: 4 },
    ]
    expect(polygonArea(rect)).toBe(40)
  })

  it("returns the area of a right triangle (base 4 × height 3 / 2 = 6)", () => {
    const triangle: Polygon = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 0, y: 3 },
    ]
    expect(polygonArea(triangle)).toBe(6)
  })

  it("is winding-independent — CW and CCW rings give the same magnitude", () => {
    const ccw: Polygon = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 0, y: 2 },
    ]
    const cw: Polygon = [...ccw].reverse()
    expect(polygonArea(cw)).toBe(polygonArea(ccw))
    expect(polygonArea(cw)).toBe(4)
  })

  it("returns 0 for a degenerate ring (fewer than 3 vertices)", () => {
    expect(polygonArea([])).toBe(0)
    expect(polygonArea([{ x: 0, y: 0 }])).toBe(0)
    expect(
      polygonArea([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ]),
    ).toBe(0)
  })

  it("returns 0 for collinear points (zero area)", () => {
    const collinear: Polygon = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ]
    expect(polygonArea(collinear)).toBe(0)
  })
})
