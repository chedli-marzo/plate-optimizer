import { describe, expect, it } from "vitest"

import type { NestingInputPart } from "@/modules/nesting/domain/nesting-plan"
import type { BoundingBox, Polygon } from "@/shared/utils/geometry"

import { orderParts } from "./ordering"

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

describe("orderParts", () => {
  it("expands each part to `quantity` items", () => {
    const items = orderParts([part("a", 10, 10, 3)])
    expect(items).toHaveLength(3)
    expect(items.map((i) => i.expansionIndex)).toEqual([0, 1, 2])
    expect(items.every((i) => i.partId === "a")).toBe(true)
  })

  it("sorts by bounding-box area descending", () => {
    const items = orderParts([
      part("small", 10, 10, 1),
      part("big", 40, 40, 1),
      part("mid", 20, 20, 1),
    ])
    expect(items.map((i) => i.partId)).toEqual(["big", "mid", "small"])
  })

  it("breaks area ties by partId in UTF-16 code-unit order", () => {
    // same area (400) — ordered by partId ascending: "a" < "b" < "c"
    const items = orderParts([part("c", 20, 20, 1), part("a", 20, 20, 1), part("b", 20, 20, 1)])
    expect(items.map((i) => i.partId)).toEqual(["a", "b", "c"])
  })

  it("keeps a part's own copies in expansionIndex order after the partId tie-break", () => {
    const items = orderParts([part("b", 20, 20, 2), part("a", 20, 20, 2)])
    expect(items.map((i) => `${i.partId}#${i.expansionIndex}`)).toEqual([
      "a#0",
      "a#1",
      "b#0",
      "b#1",
    ])
  })

  it("is deterministic — identical input yields an identical order", () => {
    const parts = [part("z", 15, 15, 2), part("a", 30, 10, 1), part("m", 30, 10, 3)]
    expect(orderParts(parts)).toEqual(orderParts(parts))
  })
})
