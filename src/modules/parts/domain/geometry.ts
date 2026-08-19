/**
 * The geometry contract for the parts domain (FT-040 · R3). The definitions now live in the shared home
 * `@/shared/utils/geometry` (arch §1 — reused by parts + nesting + reports); this module re-exports them
 * so every parts import path (`./domain/geometry`, `@/modules/parts`) resolves unchanged. Source of truth
 * + full invariants: `src/shared/utils/geometry/index.ts` and
 * `docs/features/04-dxf-parsing/04-dxf-parsing.md` § Geometry contract.
 *
 * All coordinates are millimetres; a `Polygon` is a single closed CCW outer ring (first vertex not
 * repeated, no duplicate-adjacent points) — established by the detector (R3).
 */
export type { BoundingBox, Point, Polygon } from "@/shared/utils/geometry"
