import { transformPlacement } from "@/shared/utils/geometry"

import type { LayoutView } from "@/shared/reporting/sheet-layout"

/**
 * A tiny, deterministic layout for the golden SVG snapshot (FT-070 · R2). One 1000×500 sheet with a
 * 100×50 rectangle at the origin and an L-shape rotated 90° — enough to exercise the full pipeline
 * (placement transform → path serialize → markup). Coordinates are built through the real
 * `transformPlacement` so the fixture stays honest: if the transform changes, the snapshot changes.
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

export const SIMPLE_LAYOUT: LayoutView = {
  sheetWidth: 1000,
  sheetHeight: 500,
  edgeMargin: 10,
  sheets: [
    {
      index: 0,
      utilization: 0.4,
      parts: [
        { partId: "rect", polygon: transformPlacement(rect, { x: 20, y: 20, rotation: 0 }) },
        { partId: "ell", polygon: transformPlacement(lShape, { x: 200, y: 20, rotation: 90 }) },
      ],
    },
  ],
}
