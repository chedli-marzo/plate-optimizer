import { describe, expect, it } from "vitest"

import type { Polygon } from "@/shared/utils/geometry"
import { boundsOf } from "./bounds"

describe("boundsOf", () => {
  it("computes the axis-aligned extent", () => {
    const p: Polygon = [
      { x: 1, y: 2 },
      { x: 5, y: 2 },
      { x: 5, y: 9 },
      { x: 1, y: 9 },
    ]
    expect(boundsOf(p)).toEqual({ minX: 1, minY: 2, maxX: 5, maxY: 9 })
  })

  it("handles negative coordinates", () => {
    expect(
      boundsOf([
        { x: -3, y: -4 },
        { x: 2, y: 1 },
      ]),
    ).toEqual({
      minX: -3,
      minY: -4,
      maxX: 2,
      maxY: 1,
    })
  })

  it("empty polygon → zero box (never ±Infinity)", () => {
    expect(boundsOf([])).toEqual({ minX: 0, minY: 0, maxX: 0, maxY: 0 })
  })
})
