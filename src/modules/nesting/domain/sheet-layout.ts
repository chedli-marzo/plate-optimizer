/**
 * The layout view-model (FT-070 · R1) — the SINGLE adapter between a persisted nesting job and the
 * renderers. It joins each placement with its corresponding immutable part geometry carried on the job,
 * transforms it into absolute sheet space (the Placement Contract, via the shared {@link transformPlacement}),
 * and hands back a {@link LayoutView}: sheet dimensions + per-sheet placed polygons + utilization.
 *
 * This is the only place that reads the job's stored shape; the SVG leaf (R2), the viewer (R2), and the
 * FT-080 PDF all consume `LayoutView` and never touch the job again — so the render pipeline is
 * **renderer-agnostic** and decoupled from persistence. Pure/total/deterministic: no Prisma, no clock, no
 * I/O; a placement whose geometry is missing (impossible for a service-written job) is skipped, keeping
 * the view total rather than throwing.
 */
import { transformPlacement } from "@/shared/utils/geometry"
import type { Polygon } from "@/shared/utils/geometry"

import type { NestingResult } from "../services/nesting.service"

/** One placed part, already in absolute sheet space (mm) — ready for `polygonToSvgPath`. */
export interface PlacedPart {
  readonly partId: string
  readonly polygon: Polygon
}

/** One sheet's worth of placed geometry + its used-area ratio. */
export interface SheetLayoutView {
  readonly index: number
  readonly utilization: number
  readonly parts: readonly PlacedPart[]
}

/** The full drawable layout — full sheet dimensions (mm) + the edge-margin inset guide + every sheet. */
export interface LayoutView {
  readonly sheetWidth: number
  readonly sheetHeight: number
  readonly edgeMargin: number
  readonly sheets: readonly SheetLayoutView[]
}

export function toSheetLayout(job: NestingResult): LayoutView {
  const { snapshot } = job.job
  const geometryByPartId = new Map<string, Polygon>(
    snapshot.parts.map((part) => [part.partId, part.polygon]),
  )

  const sheets: SheetLayoutView[] = job.sheets.map((sheet) => ({
    index: sheet.index,
    utilization: sheet.utilization,
    parts: sheet.placements.flatMap((placement): PlacedPart[] => {
      const polygon = geometryByPartId.get(placement.partId)
      if (!polygon) return [] // unreachable for a service-written job; keep the view total
      return [{ partId: placement.partId, polygon: transformPlacement(polygon, placement) }]
    }),
  }))

  return {
    sheetWidth: snapshot.parameters.sheetWidth,
    sheetHeight: snapshot.parameters.sheetHeight,
    edgeMargin: snapshot.parameters.edgeMargin,
    sheets,
  }
}
