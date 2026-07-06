/**
 * Polygon → SVG path `d` string (FT-040 · R3) — a pure render helper for the review UI (R6). Returns
 * ONLY the `d` attribute (e.g. `"M0 0L100 0L100 50Z"`), not `<svg>` markup and not a component; the R6
 * component supplies the `viewBox` from the stored `boundingBox` and owns all markup.
 *
 * Y-axis: coordinates are emitted UNTOUCHED. DXF/geometry is Y-up, SVG is Y-down, so the consuming
 * component must handle screen orientation (a flipped `viewBox` or `transform="scale(1,-1)"`) — this
 * helper stays a pure coordinate serializer with no rendering policy.
 *
 * Precision: coordinates are rounded to 3 decimals to keep the path compact and snapshot-stable. This
 * rounds ONLY the emitted string — the stored `polygon`/`boundingBox` keep full float precision (the
 * SVG is a derived, non-persisted preview).
 */
import type { Polygon } from "../domain/geometry"

const round = (n: number): number => Math.round(n * 1000) / 1000

export function polygonToSvgPath(polygon: Polygon): string {
  if (polygon.length === 0) return ""
  const [first, ...rest] = polygon
  const move = `M${round(first!.x)} ${round(first!.y)}`
  const lines = rest.map((p) => `L${round(p.x)} ${round(p.y)}`).join("")
  return `${move}${lines}Z`
}
