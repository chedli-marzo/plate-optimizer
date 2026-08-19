import { describe, expect, it } from "vitest"

import type { Polygon } from "@/shared/utils/geometry"
import { rotatePolygon } from "./rotate-polygon"

describe("rotatePolygon", () => {
  const square: Polygon = [
    { x: 0, y: 0 },
    { x: 2, y: 0 },
    { x: 2, y: 1 },
    { x: 0, y: 1 },
  ]

  it("0° is identity", () => {
    expect(rotatePolygon(square, 0)).toEqual(square)
  })

  it("90° CCW maps (x,y) → (-y,x) exactly (no float dust)", () => {
    expect(rotatePolygon(square, 90)).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 2 },
      { x: -1, y: 2 },
      { x: -1, y: 0 },
    ])
  })

  it("180° and 270° are exact", () => {
    expect(rotatePolygon([{ x: 3, y: 4 }], 180)).toEqual([{ x: -3, y: -4 }])
    expect(rotatePolygon([{ x: 3, y: 4 }], 270)).toEqual([{ x: 4, y: -3 }])
  })

  it("normalizes negative / over-360 angles", () => {
    expect(rotatePolygon([{ x: 3, y: 4 }], -270)).toEqual(rotatePolygon([{ x: 3, y: 4 }], 90))
    expect(rotatePolygon([{ x: 3, y: 4 }], 450)).toEqual(rotatePolygon([{ x: 3, y: 4 }], 90))
  })

  it("supports arbitrary angles via trig (future FREE/ACCURATE)", () => {
    const [p] = rotatePolygon([{ x: 1, y: 0 }], 45)
    expect(p!.x).toBeCloseTo(Math.SQRT1_2, 10)
    expect(p!.y).toBeCloseTo(Math.SQRT1_2, 10)
  })

  it("empty polygon → empty", () => {
    expect(rotatePolygon([], 90)).toEqual([])
  })
})
