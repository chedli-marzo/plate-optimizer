/**
 * The layout view-model — the SINGLE adapter from a persisted nesting job to a **renderer-agnostic**
 * drawable layout. It joins each placement with its part geometry and transforms it into absolute sheet
 * space (the Placement Contract, via the shared {@link transformPlacement}), returning a {@link LayoutView}:
 * sheet dimensions + per-sheet placed polygons + utilization.
 *
 * Introduced in FT-070 (on-screen SVG); moved to `shared/reporting` in FT-080 so the **PDF report** can
 * consume the exact same geometry without a cross-module import (ADR-012 boundaries). It takes a
 * **structural** {@link LayoutSource} — any object shaped like the nesting aggregate satisfies it, so a
 * `NestingResult` passes unchanged and `modules/reports` can build one from its own port data. Both
 * renderers (SVG leaf, react-pdf document) consume `LayoutView` and never touch the job again.
 *
 * Pure/total/deterministic: no Prisma, no clock, no I/O; a placement whose geometry is missing (impossible
 * for a service-written job) is skipped, keeping the view total rather than throwing.
 */
import { transformPlacement } from "@/shared/utils/geometry"
import type { Polygon } from "@/shared/utils/geometry"

/** The minimal, structural slice a layout needs — the nesting aggregate is assignable to it verbatim. */
export interface LayoutSource {
  readonly job: {
    readonly snapshot: {
      readonly parameters: {
        readonly sheetWidth: number
        readonly sheetHeight: number
        readonly edgeMargin: number
      }
      readonly parts: readonly { readonly partId: string; readonly polygon: Polygon }[]
    }
  }
  readonly sheets: readonly {
    readonly index: number
    readonly utilization: number
    readonly placements: readonly {
      readonly partId: string
      readonly x: number
      readonly y: number
      readonly rotation: number
    }[]
  }[]
}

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

export function toSheetLayout(source: LayoutSource): LayoutView {
  const { snapshot } = source.job
  const geometryByPartId = new Map<string, Polygon>(
    snapshot.parts.map((part) => [part.partId, part.polygon]),
  )

  const sheets: SheetLayoutView[] = source.sheets.map((sheet) => ({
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
