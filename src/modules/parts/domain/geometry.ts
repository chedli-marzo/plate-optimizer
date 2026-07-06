/**
 * The shared geometry contract (FT-040 · R3) — the SINGLE definition every helper, the R4 repository
 * mapping, the R6 render, and FT-050 nesting point at. Source of truth:
 * `docs/features/04-dxf-parsing/04-dxf-parsing.md` § Geometry contract.
 *
 * All coordinates are millimetres (parsing normalizes `$INSUNITS` → mm in R2). A polygon is a single
 * closed OUTER ring (no holes in the MVP): the first vertex is NOT repeated at the end, winding is
 * normalized to counter-clockwise (CCW), and adjacent duplicate points are collapsed — invariants the
 * detector (R3) establishes so downstream code never re-derives them.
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
