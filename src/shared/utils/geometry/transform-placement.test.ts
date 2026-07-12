import { describe, expect, it } from "vitest"

import { boundsOf } from "./bounds"
import { transformPlacement } from "./transform-placement"
import type { Polygon } from "@/shared/utils/geometry"

/**
 * The Placement-Contract fixture. An L-shape whose bbox min corner is NOT the origin (min at (10,20)), so
 * the "translate bbox-min → (x,y)" step is actually exercised (a polygon already at the origin would hide
 * a translate bug). The direction of the 90° rotation is pinned so the on-screen orientation can never
 * silently flip.
 */
const lShape: Polygon = [
  { x: 10, y: 20 }, // bbox min corner
  { x: 40, y: 20 },
  { x: 40, y: 30 },
  { x: 20, y: 30 },
  { x: 20, y: 50 },
  { x: 10, y: 50 },
]

describe("transformPlacement", () => {
  it("rotation 0: translates the bbox min corner onto (x,y)", () => {
    const out = transformPlacement(lShape, { x: 100, y: 200, rotation: 0 })
    // shift = (100-10, 200-20) = (+90, +180)
    expect(out[0]).toEqual({ x: 100, y: 200 })
    expect(boundsOf(out)).toEqual({ minX: 100, minY: 200, maxX: 130, maxY: 230 })
  })

  it("rotation 90: swaps width/height and still lands the rotated bbox min at (x,y)", () => {
    const src = boundsOf(lShape) // 30 wide (x), 30 tall (y)
    const out = transformPlacement(lShape, { x: 100, y: 200, rotation: 90 })
    const box = boundsOf(out)
    // rotated bbox min corner sits exactly on the placement
    expect(box.minX).toBe(100)
    expect(box.minY).toBe(200)
    // 90° swaps the extents: rotated width == original height, rotated height == original width
    const srcW = src.maxX - src.minX
    const srcH = src.maxY - src.minY
    expect(box.maxX - box.minX).toBe(srcH)
    expect(box.maxY - box.minY).toBe(srcW)
  })

  it("pins the 90° orientation (direction fixture)", () => {
    // A single edge from (0,0)→(2,0): 90° CCW makes it point +y, min corner re-anchored to (5,5).
    expect(
      transformPlacement(
        [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
        ],
        { x: 5, y: 5, rotation: 90 },
      ),
    ).toEqual([
      { x: 5, y: 5 },
      { x: 5, y: 7 },
    ])
  })

  it("empty polygon → empty", () => {
    expect(transformPlacement([], { x: 1, y: 1, rotation: 0 })).toEqual([])
  })
})
