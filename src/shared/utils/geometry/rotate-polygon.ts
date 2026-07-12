/**
 * Rotate a polygon about the origin by `degrees` (counter-clockwise, the CCW winding convention).
 * Pure/total/deterministic — no clock, no RNG. Shared geometry (FT-070): the nesting SVG layout and the
 * FT-080 PDF both place parts through {@link transformPlacement}, which composes this.
 *
 * The four right-angle turns (0/90/180/270) use EXACT integer maps so a `0`/`90`-only FAST layout
 * serializes to clean, snapshot-stable coordinates (no `6.1e-17` trig dust). Any other angle falls back to
 * a trig rotation — kept total so a future `FREE`/`ACCURATE` layout with arbitrary angles just works.
 */
import type { Point, Polygon } from "@/shared/utils/geometry"

/** Normalize `-0` → `0` so exact rotations compare cleanly and never serialize a `"-0"` coordinate. */
const nz = (n: number): number => (n === 0 ? 0 : n)

export function rotatePolygon(polygon: Polygon, degrees: number): Polygon {
  const norm = ((degrees % 360) + 360) % 360
  if (norm === 0) return polygon.map((p): Point => ({ x: p.x, y: p.y }))
  if (norm === 90) return polygon.map((p): Point => ({ x: nz(-p.y), y: nz(p.x) }))
  if (norm === 180) return polygon.map((p): Point => ({ x: nz(-p.x), y: nz(-p.y) }))
  if (norm === 270) return polygon.map((p): Point => ({ x: nz(p.y), y: nz(-p.x) }))
  const rad = (norm * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return polygon.map((p): Point => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos }))
}
