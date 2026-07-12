import { describe, expect, it } from "vitest"

import type { Polygon } from "@/shared/utils/geometry"
import { translatePolygon } from "./translate-polygon"

describe("translatePolygon", () => {
  it("shifts every vertex by (dx,dy)", () => {
    const p: Polygon = [
      { x: 0, y: 0 },
      { x: 10, y: 5 },
    ]
    expect(translatePolygon(p, 3, -2)).toEqual([
      { x: 3, y: -2 },
      { x: 13, y: 3 },
    ])
  })

  it("zero translation is identity in value", () => {
    const p: Polygon = [{ x: 1, y: 2 }]
    expect(translatePolygon(p, 0, 0)).toEqual(p)
  })

  it("empty polygon → empty", () => {
    expect(translatePolygon([], 5, 5)).toEqual([])
  })
})
