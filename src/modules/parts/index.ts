/**
 * Public surface of the parts domain module (FT-040 · R3) — the pure detection algorithm + render
 * helper + the geometry/parse contract types. R4's `ParseService` consumes `detectParts` (injecting
 * `DXF_CIRCLE_SEGMENTS`) and reuses `bySourceEntityHandle` for `listDetected`; R6 consumes
 * `polygonToSvgPath`. Not wired into `server/di.ts` here — nothing consumes it until R4.
 */
export type { BoundingBox, Point, Polygon } from "./domain/geometry"
export type {
  DetectedEntityKind,
  DetectedPartCandidate,
  ParsedDrawing,
  ParseWarning,
} from "./domain/parsed-drawing"
export { bySourceEntityHandle } from "./domain/part-order"
export { detectParts } from "./detection/detect-parts"
export { polygonToSvgPath } from "./svg/polygon-to-svg-path"
