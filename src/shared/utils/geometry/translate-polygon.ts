/**
 * Shift every vertex of a polygon by `(dx, dy)` (shared geometry, FT-070). Pure/total — an empty ring
 * returns empty. Composed by {@link transformPlacement} to move a rotated part into sheet space.
 */
import type { Point, Polygon } from "@/shared/utils/geometry"

export function translatePolygon(polygon: Polygon, dx: number, dy: number): Polygon {
  return polygon.map((p): Point => ({ x: p.x + dx, y: p.y + dy }))
}
