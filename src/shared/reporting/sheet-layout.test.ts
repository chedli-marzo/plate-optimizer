import { describe, expect, it } from "vitest"

import { boundsOf } from "@/shared/utils/geometry"
import type { Polygon } from "@/shared/utils/geometry"

import { toSheetLayout, type LayoutSource } from "./sheet-layout"

const rect = (w: number, h: number): Polygon => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
]

const source = (
  parts: readonly { partId: string; polygon: Polygon }[],
  sheets: LayoutSource["sheets"],
  parameters = { sheetWidth: 1000, sheetHeight: 500, edgeMargin: 10 },
): LayoutSource => ({ job: { snapshot: { parameters, parts } }, sheets })

const place = (partId: string, x: number, y: number, rotation = 0) => ({ partId, x, y, rotation })

describe("toSheetLayout", () => {
  it("carries sheet dimensions + margin from the source parameters", () => {
    const layout = toSheetLayout(
      source(
        [{ partId: "a", polygon: rect(100, 50) }],
        [{ index: 0, utilization: 0.1, placements: [place("a", 0, 0)] }],
      ),
    )
    expect(layout).toMatchObject({ sheetWidth: 1000, sheetHeight: 500, edgeMargin: 10 })
    expect(layout.sheets).toHaveLength(1)
  })

  it("joins each placement with its part geometry, transformed into absolute sheet space", () => {
    const layout = toSheetLayout(
      source(
        [{ partId: "a", polygon: rect(100, 50) }],
        [{ index: 0, utilization: 0.2, placements: [place("a", 200, 300)] }],
      ),
    )
    const parts = layout.sheets[0]!.parts
    expect(parts).toHaveLength(1)
    expect(parts[0]!.partId).toBe("a")
    expect(boundsOf(parts[0]!.polygon)).toEqual({ minX: 200, minY: 300, maxX: 300, maxY: 350 })
  })

  it("expands multiple sheets, preserving per-sheet index + utilization", () => {
    const layout = toSheetLayout(
      source(
        [
          { partId: "a", polygon: rect(10, 10) },
          { partId: "b", polygon: rect(20, 20) },
        ],
        [
          { index: 0, utilization: 0.3, placements: [place("a", 0, 0)] },
          { index: 1, utilization: 0.4, placements: [place("b", 5, 5)] },
        ],
      ),
    )
    expect(layout.sheets.map((s) => s.index)).toEqual([0, 1])
    expect(layout.sheets.map((s) => s.utilization)).toEqual([0.3, 0.4])
    expect(layout.sheets[1]!.parts[0]!.partId).toBe("b")
  })

  it("skips a placement whose geometry is missing (keeps the view total)", () => {
    const layout = toSheetLayout(
      source(
        [{ partId: "a", polygon: rect(10, 10) }],
        [{ index: 0, utilization: 0.1, placements: [place("a", 0, 0), place("ghost", 5, 5)] }],
      ),
    )
    expect(layout.sheets[0]!.parts.map((p) => p.partId)).toEqual(["a"])
  })

  it("a job with no sheets yields zero sheets", () => {
    const layout = toSheetLayout(source([{ partId: "a", polygon: rect(10, 10) }], []))
    expect(layout.sheets).toEqual([])
  })
})
