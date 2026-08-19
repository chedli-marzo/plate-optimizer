import { describe, expect, it } from "vitest"

import type { SheetLayoutView } from "@/shared/reporting/sheet-layout"
import { transformPlacement } from "@/shared/utils/geometry"

import { sheetPdfDrawing } from "./sheet-pdf-geometry"

/**
 * Golden geometry snapshot — a fixture sheet (a rect + a 90°-rotated L-shape, placed through the real
 * `transformPlacement`) → the PDF drawing commands. This is the deterministic guard for flipped axes,
 * wrong rotations, coordinate drift, and scaling bugs — it snapshots the draw ops, not the PDF bytes.
 */
const rect = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 50 },
  { x: 0, y: 50 },
]
const lShape = [
  { x: 0, y: 0 },
  { x: 60, y: 0 },
  { x: 60, y: 20 },
  { x: 20, y: 20 },
  { x: 20, y: 80 },
  { x: 0, y: 80 },
]

const sheet: SheetLayoutView = {
  index: 0,
  utilization: 0.4,
  parts: [
    { partId: "rect", polygon: transformPlacement(rect, { x: 20, y: 20, rotation: 0 }) },
    { partId: "ell", polygon: transformPlacement(lShape, { x: 200, y: 20, rotation: 90 }) },
  ],
}
const dims = { sheetWidth: 1000, sheetHeight: 500, edgeMargin: 10 }

describe("sheetPdfDrawing", () => {
  it("produces a stable viewBox + rects + Y-flipped path commands (golden)", () => {
    expect(sheetPdfDrawing(sheet, dims)).toMatchSnapshot()
  })

  it("omits the margin guide when edgeMargin is 0", () => {
    expect(sheetPdfDrawing(sheet, { ...dims, edgeMargin: 0 }).margin).toBeNull()
  })

  it("skips a degenerate (empty) part", () => {
    const withEmpty: SheetLayoutView = { ...sheet, parts: [{ partId: "empty", polygon: [] }] }
    expect(sheetPdfDrawing(withEmpty, dims).parts).toHaveLength(0)
  })
})
