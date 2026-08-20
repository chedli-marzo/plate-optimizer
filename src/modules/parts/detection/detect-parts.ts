/**
 * Part detection (FT-040 · R3, extended FT-120 · R1/R2) — the pure algorithm turning normalized
 * {@link RawGeometry} (R2's output) into a {@link ParsedDrawing}: a {@link DetectedPartCandidate} per
 * closed loop, plus a {@link ParseWarning} for everything that can't become a part.
 *
 * It is a **router**: each entity is either a *closed* shape (CIRCLE / full ELLIPSE / closed SPLINE /
 * closed POLYLINE) tessellated straight to a ring, or an *open segment* (LINE / ARC / elliptical arc /
 * open SPLINE / open POLYLINE) handed to {@link assembleLoops}, which stitches segments sharing
 * endpoints into rings (FT-120 · R2). See `docs/features/12-shape-support/12-shape-support.md`.
 *
 * Pure, synchronous, and **total — it never throws.** No I/O, no Prisma, no env: `circleSegments` and
 * `loopTolerance` are injected (R4 passes `DXF_CIRCLE_SEGMENTS` / `LOOP_TOLERANCE`). It imports only
 * the `RawGeometry` *types* from `server/dxf` (the R2 contract), never the library or the adapter.
 */
import type {
  RawArc,
  RawCircle,
  RawEllipse,
  RawGeometry,
  RawLine,
  RawPolyline,
  RawSpline,
} from "@/server/dxf"

import type { BoundingBox, Polygon } from "../domain/geometry"
import type { DetectedPartCandidate, ParsedDrawing, ParseWarning } from "../domain/parsed-drawing"
import { bySourceEntityHandle } from "../domain/part-order"
import { assembleLoops, type OpenSegment } from "./assemble-loops"
import {
  arcToPolyline,
  bsplineToPolyline,
  circleToPolygon,
  closesWithinTolerance,
  collapseDuplicatePoints,
  computeBoundingBox,
  ellipseToPolygon,
  ellipticalArcToPolyline,
  ensureCcw,
  EPSILON,
  expandPolylineBulges,
  signedArea,
} from "./geometry-ops"

const TWO_PI = 2 * Math.PI

/** How a routed entity resolves: a finished part, a warning, or an open segment for the assembler. */
type Routed =
  | { readonly part: DetectedPartCandidate }
  | { readonly warn: ParseWarning }
  | { readonly segment: OpenSegment }

/** Normalize an angular span to `(0, 2π]`, CCW — a full sweep (start ≈ end) maps to 2π, not 0. */
const normalizeSweep = (startAngle: number, endAngle: number): number => {
  let sweep = endAngle - startAngle
  while (sweep <= 0) sweep += TWO_PI
  while (sweep > TWO_PI) sweep -= TWO_PI
  return sweep
}

const candidate = (
  polygon: Polygon,
  boundingBox: BoundingBox,
  sourceEntityType: DetectedPartCandidate["sourceEntityType"],
  sourceEntityHandle: string,
): DetectedPartCandidate => ({
  polygon,
  boundingBox,
  sourceEntityType,
  sourceEntityHandle,
  sourceEntityHandles: [sourceEntityHandle],
})

const warning = (code: ParseWarning["code"], handle: string, entityType?: string): ParseWarning =>
  entityType === undefined ? { code, handle } : { code, entityType, handle }

/** Winding-normalize a ring, then accept it as a single-entity candidate or reject it as DEGENERATE. */
const ringToCandidate = (
  ring: Polygon,
  sourceEntityType: DetectedPartCandidate["sourceEntityType"],
  handle: string,
): Routed => {
  const collapsed = collapseDuplicatePoints(ring)
  if (collapsed.length < 3 || Math.abs(signedArea(collapsed)) <= EPSILON)
    return { warn: warning("DEGENERATE", handle) }
  const polygon = ensureCcw(collapsed)
  return { part: candidate(polygon, computeBoundingBox(polygon), sourceEntityType, handle) }
}

/** A circle → a CCW candidate; a non-positive radius is the only degenerate case. */
const detectCircle = (c: RawCircle, circleSegments: number): Routed => {
  if (c.radius <= 0) return { warn: warning("DEGENERATE", c.handle) }
  const polygon = ensureCcw(circleToPolygon(c.center, c.radius, circleSegments))
  return { part: candidate(polygon, computeBoundingBox(polygon), "CIRCLE", c.handle) }
}

/** A polyline → a closed candidate, or (when open) an open segment for the assembler. Bulged segments
 *  (DXF group 42) are tessellated into arcs first (FT-120 · R3). */
const detectPolyline = (p: RawPolyline, circleSegments: number): Routed => {
  const closed = p.closed || closesWithinTolerance(p.vertices)
  const hasBulge = p.vertices.some((v) => (v.bulge ?? 0) !== 0)
  const points = hasBulge ? expandPolylineBulges(p.vertices, closed, circleSegments) : p.vertices
  if (closed) return ringToCandidate(collapseDuplicatePoints(points), p.kind, p.handle)
  if (points.length < 2) return { warn: warning("DEGENERATE", p.handle) }
  return { segment: { handle: p.handle, points: [...points] } }
}

/** An ellipse → a part when FULL; a partial elliptical arc becomes an open segment for the assembler. */
const detectEllipse = (e: RawEllipse, circleSegments: number): Routed => {
  if (e.axisRatio <= 0) return { warn: warning("DEGENERATE", e.handle) }
  if (normalizeSweep(e.startAngle, e.endAngle) < TWO_PI - EPSILON)
    return {
      segment: {
        handle: e.handle,
        points: ellipticalArcToPolyline(
          e.center,
          e.majorAxis,
          e.axisRatio,
          e.startAngle,
          e.endAngle,
          circleSegments,
        ),
      },
    }
  return ringToCandidate(
    ellipseToPolygon(e.center, e.majorAxis, e.axisRatio, circleSegments),
    "ELLIPSE",
    e.handle,
  )
}

/** A spline → a closed part, an open segment, or a warning (unsupported representation / invalid). */
const detectSpline = (s: RawSpline, circleSegments: number): Routed => {
  if (s.rational || s.periodic || s.controlPoints.length === 0)
    return { warn: warning("SPLINE_UNSUPPORTED", s.handle) }
  const chain = bsplineToPolyline(s.controlPoints, s.knots, s.degree, circleSegments)
  if (chain === null) return { warn: warning("DEGENERATE", s.handle) }
  if (s.closed || closesWithinTolerance(chain)) return ringToCandidate(chain, "SPLINE", s.handle)
  return { segment: { handle: s.handle, points: chain } }
}

/** An arc → an open segment (its tessellated chain) for the assembler; never a part on its own. */
const detectArc = (a: RawArc, circleSegments: number): Routed => ({
  segment: {
    handle: a.handle,
    points: arcToPolyline(a.center, a.radius, a.startAngle, a.endAngle, circleSegments),
  },
})

/** A line → an open segment (its two endpoints) for the assembler. */
const detectLine = (l: RawLine): Routed => ({
  segment: { handle: l.handle, points: [l.start, l.end] },
})

/** Route one raw entity. Total over the `RawEntity` union. */
const routeEntity = (entity: RawGeometry["entities"][number], circleSegments: number): Routed => {
  switch (entity.kind) {
    case "CIRCLE":
      return detectCircle(entity, circleSegments)
    case "LWPOLYLINE":
    case "POLYLINE":
      return detectPolyline(entity, circleSegments)
    case "ELLIPSE":
      return detectEllipse(entity, circleSegments)
    case "SPLINE":
      return detectSpline(entity, circleSegments)
    case "ARC":
      return detectArc(entity, circleSegments)
    case "LINE":
      return detectLine(entity)
  }
}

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

export interface DetectPartsOptions {
  readonly circleSegments: number
  readonly loopTolerance: number
  /** Max tessellated vertices for a single part; over → `TOO_COMPLEX` (FT-120 · R4). */
  readonly maxVerticesPerEntity: number
  /** Max total tessellated vertices returned for the whole drawing; over → `TOO_COMPLEX`. */
  readonly maxVerticesPerDrawing: number
}

export function detectParts(geometry: RawGeometry, options: DetectPartsOptions): ParsedDrawing {
  const rawParts: DetectedPartCandidate[] = []
  const warnings: ParseWarning[] = geometry.unsupported.map((u) =>
    warning("UNSUPPORTED_ENTITY", u.handle, u.type),
  )
  const openSegments: OpenSegment[] = []

  for (const entity of geometry.entities) {
    const routed = routeEntity(entity, options.circleSegments)
    if ("part" in routed) rawParts.push(routed.part)
    else if ("warn" in routed) warnings.push(routed.warn)
    else openSegments.push(routed.segment)
  }

  // Stitch every open segment into whatever closed rings it can form (FT-120 · R2).
  const assembled = assembleLoops(openSegments, { loopTolerance: options.loopTolerance })
  rawParts.push(...assembled.parts)
  warnings.push(...assembled.warnings)

  // Bound the polygon vertices we return (FT-120 · R4): drop a part over the per-entity ceiling or
  // once the drawing total is spent, reporting it as TOO_COMPLEX rather than shipping a huge polygon
  // to persistence/rendering. Applied after sorting so the accept/drop decision is deterministic.
  rawParts.sort(bySourceEntityHandle)
  const parts: DetectedPartCandidate[] = []
  let drawingVertices = 0
  for (const part of rawParts) {
    const count = part.polygon.length
    if (
      count > options.maxVerticesPerEntity ||
      drawingVertices + count > options.maxVerticesPerDrawing
    ) {
      warnings.push(warning("TOO_COMPLEX", part.sourceEntityHandle))
      continue
    }
    parts.push(part)
    drawingVertices += count
  }

  warnings.sort(byWarningHandle)
  return { parts, warnings, normalizedUnit: geometry.normalizedUnit }
}
