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

const TWO_PI = 2 * Math.PI

/**
 * Tessellate a circular arc into an **open** point chain (FT-120 · R1). Angles are radians, CCW; the
 * sweep is normalized to `(0, 2π]` so a wrap like `start = 2π−0.17, end = 0.17` is the short ~20° arc,
 * never the reflex. `segments` is the full-circle count (`DXF_CIRCLE_SEGMENTS`); the step count is
 * that fraction of it, floored to 2 so even a tiny arc yields a real segment. The first and last
 * points are the exact arc endpoints (adjacency for the R2 stitcher depends on it). Output size is
 * bounded by `segments + 1` — never input-driven.
 */
export const arcToPolyline = (
  center: Point,
  radius: number,
  startAngle: number,
  endAngle: number,
  segments: number,
): Polygon => {
  let sweep = endAngle - startAngle
  while (sweep <= 0) sweep += TWO_PI
  while (sweep > TWO_PI) sweep -= TWO_PI
  const full = Math.max(3, Math.floor(segments))
  const steps = Math.max(2, Math.round((full * sweep) / TWO_PI))
  const points: Point[] = []
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + (sweep * i) / steps
    points.push({ x: center.x + radius * Math.cos(a), y: center.y + radius * Math.sin(a) })
  }
  return points
}

/**
 * Tessellate a **full** ellipse into a closed CCW ring (FT-120 · R1). `majorAxis` is the major-axis
 * endpoint relative to `center`; the minor axis is its +90° perpendicular scaled by `axisRatio`. The
 * first vertex is at parametric angle 0 (the major-axis tip); the closing edge is implicit (no
 * repeated first vertex). Partial elliptical arcs are open segments — handled by the R2 stitcher, not
 * here.
 */
export const ellipseToPolygon = (
  center: Point,
  majorAxis: Point,
  axisRatio: number,
  segments: number,
): Polygon => {
  const n = Math.max(3, Math.floor(segments))
  // minor = major rotated +90° CCW, scaled by the ratio → cross(major, minor) > 0 ⇒ CCW winding.
  const minor: Point = { x: -majorAxis.y * axisRatio, y: majorAxis.x * axisRatio }
  const points: Point[] = []
  for (let k = 0; k < n; k++) {
    const t = (TWO_PI * k) / n
    const c = Math.cos(t)
    const s = Math.sin(t)
    points.push({
      x: center.x + c * majorAxis.x + s * minor.x,
      y: center.y + c * majorAxis.y + s * minor.y,
    })
  }
  return points
}

/**
 * Evaluate a **non-rational** B-spline into an open point chain via de Boor's algorithm (FT-120 · R1).
 * Returns `null` for a structurally invalid definition (degree < 1, too few control points, or a knot
 * vector whose length ≠ `controlPoints + degree + 1`) — the caller maps `null` to a `DEGENERATE`
 * warning. Rational/periodic splines are rejected BY THE CALLER before reaching here (this evaluator
 * ignores weights, which the parser cannot supply anyway). Sample count is the fixed `segments`
 * config — never derived from control-point count — so output is bounded regardless of input.
 */
export const bsplineToPolyline = (
  controlPoints: readonly Point[],
  knots: readonly number[],
  degree: number,
  segments: number,
): Polygon | null => {
  const n = controlPoints.length
  const p = Math.floor(degree)
  if (p < 1 || n < p + 1) return null
  if (knots.length !== n + p + 1) return null

  const domainStart = knots[p]!
  const domainEnd = knots[n]!
  if (!(domainEnd > domainStart)) return null

  const deBoor = (u: number): Point => {
    // Knot span k with knots[k] ≤ u < knots[k+1], clamped to the valid range [p, n-1].
    let k = n - 1
    for (let i = p; i < n; i++) {
      if (u >= knots[i]! && u < knots[i + 1]!) {
        k = i
        break
      }
    }
    const d: Point[] = []
    for (let j = 0; j <= p; j++) {
      const cp = controlPoints[j + k - p]!
      d.push({ x: cp.x, y: cp.y })
    }
    for (let r = 1; r <= p; r++) {
      for (let j = p; j >= r; j--) {
        const left = knots[j + k - p]!
        const denom = knots[j + 1 + k - r]! - left
        const alpha = denom === 0 ? 0 : (u - left) / denom
        const a = d[j - 1]!
        const b = d[j]!
        d[j] = { x: (1 - alpha) * a.x + alpha * b.x, y: (1 - alpha) * a.y + alpha * b.y }
      }
    }
    return d[p]!
  }

  const samples = Math.max(2, Math.floor(segments))
  const points: Point[] = []
  for (let i = 0; i <= samples; i++) {
    // Stay inside the half-open domain at the top end so span-finding always resolves.
    const u = Math.min(domainStart + ((domainEnd - domainStart) * i) / samples, domainEnd - EPSILON)
    points.push(deBoor(u))
  }
  return points
}

/**
 * Tessellate an elliptical ARC (a partial ellipse) into an **open** point chain (FT-120 · R2), the
 * elliptical analogue of {@link arcToPolyline}. `majorAxis`/`axisRatio` as in {@link ellipseToPolygon};
 * the sweep runs CCW from `startAngle` to `endAngle`, normalized to `(0, 2π]`. First/last points are
 * the exact arc endpoints (the loop assembler matches on them).
 */
export const ellipticalArcToPolyline = (
  center: Point,
  majorAxis: Point,
  axisRatio: number,
  startAngle: number,
  endAngle: number,
  segments: number,
): Polygon => {
  const minor: Point = { x: -majorAxis.y * axisRatio, y: majorAxis.x * axisRatio }
  let sweep = endAngle - startAngle
  while (sweep <= 0) sweep += TWO_PI
  while (sweep > TWO_PI) sweep -= TWO_PI
  const full = Math.max(3, Math.floor(segments))
  const steps = Math.max(2, Math.round((full * sweep) / TWO_PI))
  const points: Point[] = []
  for (let i = 0; i <= steps; i++) {
    const t = startAngle + (sweep * i) / steps
    const c = Math.cos(t)
    const s = Math.sin(t)
    points.push({
      x: center.x + c * majorAxis.x + s * minor.x,
      y: center.y + c * majorAxis.y + s * minor.y,
    })
  }
  return points
}

/** Orientation of the ordered triple (a, b, c): +1 CCW, −1 CW, 0 collinear (within `EPSILON`). */
const orientation = (a: Point, b: Point, c: Point): number => {
  const v = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  if (v > EPSILON) return 1
  if (v < -EPSILON) return -1
  return 0
}

/** True when point `p` lies on segment `[a,b]`, assuming the three are collinear. */
const onSegment = (a: Point, b: Point, p: Point): boolean =>
  Math.min(a.x, b.x) - EPSILON <= p.x &&
  p.x <= Math.max(a.x, b.x) + EPSILON &&
  Math.min(a.y, b.y) - EPSILON <= p.y &&
  p.y <= Math.max(a.y, b.y) + EPSILON

/** True when segments `[p1,p2]` and `[p3,p4]` intersect at all (proper crossing, touch, or overlap). */
export const segmentsIntersect = (p1: Point, p2: Point, p3: Point, p4: Point): boolean => {
  const o1 = orientation(p1, p2, p3)
  const o2 = orientation(p1, p2, p4)
  const o3 = orientation(p3, p4, p1)
  const o4 = orientation(p3, p4, p2)
  if (o1 !== o2 && o3 !== o4) return true
  if (o1 === 0 && onSegment(p1, p2, p3)) return true
  if (o2 === 0 && onSegment(p1, p2, p4)) return true
  if (o3 === 0 && onSegment(p3, p4, p1)) return true
  if (o4 === 0 && onSegment(p3, p4, p2)) return true
  return false
}

/**
 * True when a closed ring is **simple** (no self-intersection). Tests every pair of non-adjacent edges
 * (the closing edge `v[n-1]→v[0]` included); adjacent edges legitimately share a vertex and are
 * skipped. O(n²) over the ring's points — bounded by the tessellation caps. The assembler rejects a
 * non-simple stitched ring as `DEGENERATE` rather than passing bad geometry to nesting.
 */
export const isSimplePolygon = (polygon: Polygon): boolean => {
  const n = polygon.length
  if (n < 3) return false
  for (let i = 0; i < n; i++) {
    const a1 = polygon[i]!
    const a2 = polygon[(i + 1) % n]!
    for (let j = i + 1; j < n; j++) {
      // Skip edges adjacent to edge i (share a vertex): j === i+1, and the wrap pair (0, n-1).
      if (j === i + 1) continue
      if (i === 0 && j === n - 1) continue
      const b1 = polygon[j]!
      const b2 = polygon[(j + 1) % n]!
      if (segmentsIntersect(a1, a2, b1, b2)) return false
    }
  }
  return true
}

/** Ray-casting point-in-polygon test (ring is implicitly closed; boundary result is unspecified). */
export const pointInPolygon = (p: Point, polygon: Polygon): boolean => {
  let inside = false
  const n = polygon.length
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = polygon[i]!
    const b = polygon[j]!
    const straddles = a.y > p.y !== b.y > p.y
    if (straddles && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}
