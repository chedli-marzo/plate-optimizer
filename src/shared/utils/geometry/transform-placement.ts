/**
 * The **Placement Contract** composite (shared geometry, FT-070) — put a part-local polygon exactly where
 * a packer placed it. The contract (docs/features/06-nesting-engine § Domain Model, FT-070 § Placement
 * Contract): **`placement.x,y` is the sheet-space position of the placed part's ROTATED bounding-box
 * minimum corner**, with `rotation` applied first. So:
 *
 *   1. rotate the polygon by `placement.rotation` about the origin,
 *   2. compute the rotated ring's bounding box,
 *   3. translate so that bbox's min corner lands at `(placement.x, placement.y)`.
 *
 * Pure/total/deterministic and renderer-agnostic: the nesting SVG layout (FT-070) and the PDF report
 * (FT-080) both call this, so the two never drift. An empty polygon returns empty (the renderer's
 * degenerate guard handles it). FAST emits `rotation` `0`/`90`; arbitrary angles work too (future
 * `FREE`/`ACCURATE`).
 */
import { boundsOf } from "./bounds"
import { rotatePolygon } from "./rotate-polygon"
import { translatePolygon } from "./translate-polygon"
import type { Polygon } from "@/shared/utils/geometry"

export interface PlacementTransform {
  readonly x: number // mm — sheet-space target for the rotated bbox min corner
  readonly y: number
  readonly rotation: number // degrees, CCW
}

export function transformPlacement(polygon: Polygon, placement: PlacementTransform): Polygon {
  if (polygon.length === 0) return []
  const rotated = rotatePolygon(polygon, placement.rotation)
  const box = boundsOf(rotated)
  return translatePolygon(rotated, placement.x - box.minX, placement.y - box.minY)
}
