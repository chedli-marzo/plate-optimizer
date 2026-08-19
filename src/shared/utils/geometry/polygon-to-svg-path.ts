/**
 * Polygon → SVG path `d` string — a pure render helper in the shared geometry home (arch §1: the polygon
 * math is reused by parts + nesting + reports). Introduced in FT-040 (`modules/parts`), moved here in
 * FT-070 so `modules/nesting` (the sheet-layout renderer) can use it without importing `modules/parts`
 * (the module-boundary rule). Returns ONLY the `d` attribute (e.g. `"M0 0L100 0L100 50Z"`), not `<svg>`
 * markup and not a component; the consuming component supplies the `viewBox` and owns all markup.
 *
 * Y-axis: coordinates are emitted UNTOUCHED. DXF/geometry is Y-up, SVG is Y-down, so the consuming
 * component must handle screen orientation (a flipped `viewBox` or `transform="scale(1,-1)"`) — this
 * helper stays a pure coordinate serializer with no rendering policy.
 *
 * Precision: coordinates are rounded to 3 decimals to keep the path compact and snapshot-stable. This
 * rounds ONLY the emitted string — the caller's `polygon` keeps full float precision (the SVG is a
 * derived, non-persisted preview).
 */
import type { Polygon } from "@/shared/utils/geometry"

const round = (n: number): number => Math.round(n * 1000) / 1000

export function polygonToSvgPath(polygon: Polygon): string {
  if (polygon.length === 0) return ""
  const [first, ...rest] = polygon
  const move = `M${round(first!.x)} ${round(first!.y)}`
  const lines = rest.map((p) => `L${round(p.x)} ${round(p.y)}`).join("")
  return `${move}${lines}Z`
}
