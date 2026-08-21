import { describe, expect, it } from "vitest"

import type { NestingInputPart } from "@/modules/nesting/domain/nesting-plan"
import type { BoundingBox, Polygon } from "@/shared/utils/geometry"

import { ORDERINGS, orderBy, orderParts, type OrderingName } from "./ordering"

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

  it("aliases the priority-0 ordering (bboxAreaDesc)", () => {
    const parts = [part("a", 40, 40, 1), part("b", 10, 10, 1)]
    expect(orderParts(parts)).toEqual(orderBy(parts, ORDERINGS[0]!))
  })
})

const ordering = (name: OrderingName) => ORDERINGS.find((o) => o.name === name)!

describe("ORDERINGS", () => {
  it("lists the four fixed orderings in priority order (index 0 wins ties)", () => {
    expect(ORDERINGS.map((o) => o.name)).toEqual([
      "bboxAreaDesc",
      "heightDesc",
      "widthDesc",
      "perimeterDesc",
    ])
  })

  it("orders by height descending", () => {
    // areas equal (400) so only height separates: tall(10×40) > mid(20×20) > wide(40×10 has h=10)
    const items = orderBy(
      [part("wide", 40, 10, 1), part("tall", 10, 40, 1), part("mid", 20, 20, 1)],
      ordering("heightDesc"),
    )
    expect(items.map((i) => i.partId)).toEqual(["tall", "mid", "wide"])
  })

  it("orders by width descending", () => {
    const items = orderBy(
      [part("wide", 40, 10, 1), part("tall", 10, 40, 1), part("mid", 20, 20, 1)],
      ordering("widthDesc"),
    )
    expect(items.map((i) => i.partId)).toEqual(["wide", "mid", "tall"])
  })

  it("orders by perimeter descending", () => {
    // perimeters: long 2*(90+10)=200 > square 2*(40+40)=160 > small 2*(20+20)=80
    const items = orderBy(
      [part("square", 40, 40, 1), part("long", 90, 10, 1), part("small", 20, 20, 1)],
      ordering("perimeterDesc"),
    )
    expect(items.map((i) => i.partId)).toEqual(["long", "square", "small"])
  })

  it("every ordering is total + deterministic (same input, same output)", () => {
    const parts = [part("z", 15, 25, 2), part("a", 30, 10, 1), part("m", 22, 18, 3)]
    for (const o of ORDERINGS) expect(orderBy(parts, o)).toEqual(orderBy(parts, o))
  })
})
