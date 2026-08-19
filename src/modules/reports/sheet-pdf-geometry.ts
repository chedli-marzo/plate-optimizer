/**
 * Turns one `SheetLayoutView` (absolute, Y-up geometry from `toSheetLayout`) into the **drawing commands**
 * a PDF `<Svg>` needs — a viewBox, the sheet + margin rectangles, and one path `d` per placed part
 * (FT-080 · R1). Pure/total/deterministic and **presentation-only**: it performs no placement/rotation
 * math (that is the shared geometry pipeline) — it just maps the finished geometry to draw ops.
 *
 * **Y-flip is baked into the coordinates** (`y' = sheetHeight - y`) rather than applied via an SVG
 * transform, so it does not depend on the PDF engine's transform support and stays byte-stable for the
 * golden snapshot. The sheet + margin rects are vertically symmetric within the sheet box, so their
 * `x,y,w,h` are unchanged by the flip. Same picture as the FT-070 on-screen SVG (which flips via a `<g>`
 * transform) — the geometry is identical; only the flip mechanism differs per medium.
 */
import { polygonToSvgPath } from "@/shared/utils/geometry"
import type { SheetLayoutView } from "@/shared/reporting/sheet-layout"
import { VIEWBOX_PAD_RATIO } from "@/shared/reporting/theme"

export interface RectDraw {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}
export interface SheetPdfDrawing {
  readonly viewBox: string
  readonly sheet: RectDraw
  readonly margin: RectDraw | null
  readonly parts: readonly { readonly partId: string; readonly d: string }[]
}

export function sheetPdfDrawing(
  sheet: SheetLayoutView,
  dims: { readonly sheetWidth: number; readonly sheetHeight: number; readonly edgeMargin: number },
): SheetPdfDrawing {
  const { sheetWidth, sheetHeight, edgeMargin } = dims
  const pad = Math.max(sheetWidth, sheetHeight) * VIEWBOX_PAD_RATIO

  const usableWidth = sheetWidth - 2 * edgeMargin
  const usableHeight = sheetHeight - 2 * edgeMargin
  const margin =
    edgeMargin > 0 && usableWidth > 0 && usableHeight > 0
      ? { x: edgeMargin, y: edgeMargin, width: usableWidth, height: usableHeight }
      : null

  const parts = sheet.parts
    .map((part) => ({
      partId: part.partId,
      // Bake the Y-flip: geometry is Y-up, PDF is Y-down.
      d: polygonToSvgPath(part.polygon.map((point) => ({ x: point.x, y: sheetHeight - point.y }))),
    }))
    .filter((part) => part.d !== "")

  return {
    viewBox: `${-pad} ${-pad} ${sheetWidth + 2 * pad} ${sheetHeight + 2 * pad}`,
    sheet: { x: 0, y: 0, width: sheetWidth, height: sheetHeight },
    margin,
    parts,
  }
}
