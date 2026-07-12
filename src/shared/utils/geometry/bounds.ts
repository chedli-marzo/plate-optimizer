/**
 * Axis-aligned bounding box of a polygon (shared geometry, FT-070). Pure/total: an empty ring returns a
 * zero box `{0,0,0,0}` rather than `±Infinity`, so callers never propagate `NaN`. Used by
 * {@link transformPlacement} to re-anchor a rotated part on its min corner, and available to any renderer
 * that needs a ring's extent without re-reading a stored `BoundingBox`.
 */
import type { BoundingBox, Polygon } from "@/shared/utils/geometry"

export function boundsOf(polygon: Polygon): BoundingBox {
  if (polygon.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of polygon) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return { minX, minY, maxX, maxY }
}
