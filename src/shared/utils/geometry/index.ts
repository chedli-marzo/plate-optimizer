/**
 * The shared 2D geometry contract — the SINGLE definition every feature points at (arch §1: "the `Part`
 * polygon math … is pure and reused by parts + nesting + reports. It lives in `shared/utils/geometry/`,
 * not in any single module"). Introduced when nesting (FT-060) became the second consumer; `modules/parts`
 * (FT-040) re-exports the three types from here so its own import paths are unchanged.
 *
 * All coordinates are millimetres. A polygon is a single closed OUTER ring (no holes in the MVP): the
 * first vertex is NOT repeated at the end, winding is normalized to counter-clockwise (CCW), and adjacent
 * duplicate points are collapsed — invariants the parts detector (FT-040 · R3) establishes so downstream
 * code never re-derives them.
 */

/** A 2D point in millimetres. */
export type Point = { readonly x: number; readonly y: number }

/** A closed outer ring in mm — first vertex NOT repeated; CCW; no duplicate-adjacent points. */
export type Polygon = readonly Point[]

/** Axis-aligned bounds in mm — derived once at detection, never recomputed on read. */
export type BoundingBox = {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

/**
 * True (unsigned) polygon area in mm² via the shoelace formula (the closing edge is implicit). Winding-
 * independent — a CW and a CCW ring of the same shape return the same magnitude. A degenerate ring
 * (collinear / fewer than 3 distinct vertices) returns `0`. This is the honest material-area number used
 * by nesting metrics (FT-060); it is sign-free by design — the winding-carrying `signedArea` used for CCW
 * normalization stays in `modules/parts/detection` (a detection concern, not the shared contract).
 */
export const polygonArea = (polygon: Polygon): number => {
  const n = polygon.length
  if (n < 3) return 0
  let sum = 0
  for (let i = 0; i < n; i++) {
    const a = polygon[i]!
    const b = polygon[(i + 1) % n]!
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum) / 2
}

/**
 * Pure geometry helpers reused by every renderer (parts preview, nesting SVG layout, FT-080 PDF). Kept in
 * `shared` (arch §1) so `modules/nesting` can render without importing `modules/parts`. Each is a small
 * total function of polygons in → polygons/strings out; none touches Prisma, a clock, or an RNG.
 */
export { polygonToSvgPath } from "./polygon-to-svg-path"
export { boundsOf } from "./bounds"
export { rotatePolygon } from "./rotate-polygon"
export { translatePolygon } from "./translate-polygon"
export { transformPlacement, type PlacementTransform } from "./transform-placement"
