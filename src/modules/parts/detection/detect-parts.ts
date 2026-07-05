/**
 * Part detection (FT-040 · R3) — the pure algorithm turning normalized {@link RawGeometry} (R2's
 * output) into a {@link ParsedDrawing}: one {@link DetectedPartCandidate} per CLOSED entity, plus a
 * {@link ParseWarning} for everything that can't become a part. See `04-dxf-parsing.md` R3 § Design.
 *
 * Pure, synchronous, and **total — it never throws.** Every malformed entity becomes a warning, not an
 * exception, so a single bad shape can't fail a whole drawing (an empty result is still a success). No
 * I/O, no Prisma, no env: `circleSegments` is injected (R4 passes `DXF_CIRCLE_SEGMENTS`). It imports
 * only the `RawGeometry` *types* from `server/dxf` (the R2 contract), never the library or the adapter.
 */
import type { RawCircle, RawGeometry, RawPolyline } from "@/server/dxf"

import type { BoundingBox, Polygon } from "../domain/geometry"
import type { DetectedPartCandidate, ParsedDrawing, ParseWarning } from "../domain/parsed-drawing"
import { bySourceEntityHandle } from "../domain/part-order"
import {
  circleToPolygon,
  closesWithinTolerance,
  collapseDuplicatePoints,
  computeBoundingBox,
  ensureCcw,
  EPSILON,
  signedArea,
} from "./geometry-ops"

const candidate = (
  polygon: Polygon,
  boundingBox: BoundingBox,
  sourceEntityType: DetectedPartCandidate["sourceEntityType"],
  sourceEntityHandle: string,
): DetectedPartCandidate => ({ polygon, boundingBox, sourceEntityType, sourceEntityHandle })

const warning = (code: ParseWarning["code"], handle: string, entityType?: string): ParseWarning =>
  entityType === undefined ? { code, handle } : { code, entityType, handle }

/** A circle → a CCW candidate; a non-positive radius is the only degenerate case. */
const detectCircle = (
  c: RawCircle,
  circleSegments: number,
): DetectedPartCandidate | ParseWarning => {
  if (c.radius <= 0) return warning("DEGENERATE", c.handle)
  const polygon = ensureCcw(circleToPolygon(c.center, c.radius, circleSegments))
  return candidate(polygon, computeBoundingBox(polygon), "CIRCLE", c.handle)
}

/** A polyline → a candidate when it forms a valid closed ring, else an OPEN_LOOP / DEGENERATE warning. */
const detectPolyline = (p: RawPolyline): DetectedPartCandidate | ParseWarning => {
  const closed = p.closed || closesWithinTolerance(p.vertices)
  if (!closed) return warning("OPEN_LOOP", p.handle)

  const ring = collapseDuplicatePoints(p.vertices)
  // A valid outer ring needs ≥ 3 distinct vertices and a non-zero enclosed area.
  if (ring.length < 3 || Math.abs(signedArea(ring)) <= EPSILON)
    return warning("DEGENERATE", p.handle)

  const polygon = ensureCcw(ring)
  return candidate(polygon, computeBoundingBox(polygon), p.kind, p.handle)
}

const isCandidate = (r: DetectedPartCandidate | ParseWarning): r is DetectedPartCandidate =>
  "polygon" in r

/**
 * Warnings ordered like parts — by `handle` through the shared comparator (stable on equal handles).
 * Handle-less warnings (defensive; the current codes all carry one) sort last, keeping their order.
 */
const byWarningHandle = (a: ParseWarning, b: ParseWarning): number => {
  if (a.handle === undefined || b.handle === undefined) {
    return a.handle === undefined ? (b.handle === undefined ? 0 : 1) : -1
  }
  return bySourceEntityHandle({ sourceEntityHandle: a.handle }, { sourceEntityHandle: b.handle })
}

export function detectParts(
  geometry: RawGeometry,
  options: { readonly circleSegments: number },
): ParsedDrawing {
  const parts: DetectedPartCandidate[] = []
  const warnings: ParseWarning[] = geometry.unsupported.map((u) =>
    warning("UNSUPPORTED_ENTITY", u.handle, u.type),
  )

  for (const entity of geometry.entities) {
    const result =
      entity.kind === "CIRCLE"
        ? detectCircle(entity, options.circleSegments)
        : detectPolyline(entity)
    if (isCandidate(result)) parts.push(result)
    else warnings.push(result)
  }

  parts.sort(bySourceEntityHandle)
  warnings.sort(byWarningHandle)
  return { parts, warnings, normalizedUnit: geometry.normalizedUnit }
}
