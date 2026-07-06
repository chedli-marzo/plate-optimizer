/**
 * Pure geometry primitives (FT-040 · R3) — the low-level operations `detectParts` composes: winding,
 * de-duplication, closure testing, bounding box, and circle tessellation. Each is independently
 * unit-tested. No I/O, no env, no Prisma. See `04-dxf-parsing.md` R3 § Design.
 */
import type { BoundingBox, Point, Polygon } from "../domain/geometry"

/**
 * `EPSILON` compensates ONLY for floating-point representation error — it is NOT a fabrication
 * tolerance nor a geometry-repair threshold. 1e-6 mm (1 nanometre) sits far below any real
 * manufacturing tolerance yet safely above the float noise introduced by the `$INSUNITS` → mm scaling
 * (R2). Used for duplicate-point collapse and ring-closure testing. Deliberately a module constant,
 * never env (it is part of the numerical algorithm, not an operator-tunable policy).
 */
export const EPSILON = 1e-6

/** Euclidean "same point within float tolerance". */
const pointsClose = (a: Point, b: Point): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= EPSILON

/**
 * Signed area via the shoelace formula (points treated as a ring; the closing edge is implicit).
 * `> 0` = counter-clockwise, `< 0` = clockwise, `≈ 0` = degenerate (collinear / zero area).
 */
export const signedArea = (polygon: Polygon): number => {
  const n = polygon.length
  let sum = 0
  for (let i = 0; i < n; i++) {
    const a = polygon[i]!
    const b = polygon[(i + 1) % n]!
    sum += a.x * b.y - b.x * a.y
  }
  return sum / 2
}

/** Return the ring wound counter-clockwise — reversed iff currently clockwise. Idempotent. */
export const ensureCcw = (polygon: Polygon): Polygon =>
  signedArea(polygon) < 0 ? [...polygon].reverse() : polygon

/**
 * Drop adjacent points that coincide within `EPSILON`, and drop a trailing point equal to the first
 * (the contract forbids a repeated first vertex — the ring is closed implicitly). Order preserved.
 */
export const collapseDuplicatePoints = (points: readonly Point[]): Point[] => {
  const out: Point[] = []
  for (const p of points) {
    const last = out[out.length - 1]
    if (last === undefined || !pointsClose(last, p)) out.push(p)
  }
  const first = out[0]
  const tail = out[out.length - 1]
  if (out.length > 1 && first !== undefined && tail !== undefined && pointsClose(first, tail)) {
    out.pop()
  }
  return out
}

/** True when the ring closes geometrically — first ≈ last within `EPSILON` (needs ≥ 2 points). */
export const closesWithinTolerance = (points: readonly Point[]): boolean => {
  if (points.length < 2) return false
  return pointsClose(points[0]!, points[points.length - 1]!)
}

/** Axis-aligned bounds over the ring's points. Assumes a non-empty polygon (detector guarantees ≥ 3). */
export const computeBoundingBox = (polygon: Polygon): BoundingBox => {
  const first = polygon[0]!
  let minX = first.x
  let minY = first.y
  let maxX = first.x
  let maxY = first.y
  for (const p of polygon) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return { minX, minY, maxX, maxY }
}

/**
 * Approximate a circle as a regular polygon: `segments` vertices at angles `2πk/n` (k = 0..n-1), the
 * first at angle 0 (the +X axis), proceeding CCW. Deterministic start angle → reproducible output.
 * `segments` is floored to 3 so a mis-set `DXF_CIRCLE_SEGMENTS` can never yield a degenerate 1-/2-gon.
 * The first vertex is NOT repeated (the closing edge `v[n-1] → v[0]` is implicit).
 */
export const circleToPolygon = (center: Point, radius: number, segments: number): Polygon => {
  const n = Math.max(3, Math.floor(segments))
  const points: Point[] = []
  for (let k = 0; k < n; k++) {
    const angle = (2 * Math.PI * k) / n
    points.push({ x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) })
  }
  return points
}
