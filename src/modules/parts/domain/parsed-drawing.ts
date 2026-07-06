/**
 * The pure parse output (FT-040 · R3) — the value object `detectParts` returns and R4's `ParseService`
 * maps to rows. Source of truth: `04-dxf-parsing.md` § Parse output. Deliberately Prisma-free and
 * I/O-free so parsing stays unit-testable, re-runnable, and library-swappable.
 */
import type { BoundingBox, Polygon } from "./geometry"

/**
 * The DXF entity kinds FT-040 turns into a part. Hand-kept mirror of the Prisma `DetectedEntityType`
 * enum values (the domain stays framework-free — no `@/generated/prisma` import); R4's row mapping is
 * a same-named pass-through, guarded by that mapping being total over this union.
 */
export type DetectedEntityKind = "LWPOLYLINE" | "POLYLINE" | "CIRCLE"

/**
 * Geometry + provenance only — NO `id`, NO `uploadedFileId`, NO persistence concern. R4's
 * `ParseService` is what turns a candidate into a `DetectedPart` row (adding `id`/`uploadedFileId`).
 */
export interface DetectedPartCandidate {
  /** mm, normalized: CCW, no repeated first vertex, no duplicate-adjacent points. */
  readonly polygon: Polygon
  /** mm, derived once here from the final (winding-normalized) polygon — never recomputed on read. */
  readonly boundingBox: BoundingBox
  readonly sourceEntityType: DetectedEntityKind
  /** The DXF handle — provenance, UI diffing, and deterministic ordering only. */
  readonly sourceEntityHandle: string
}

/**
 * A per-entity diagnostic, i18n-keyed and user-safe. TRANSIENT — R4 returns warnings in the parse
 * response for the UI to render, but never persists them (an empty parse is still a success).
 *
 * - `UNSUPPORTED_ENTITY` — a DXF kind FT-040 does not detect (LINE, ARC, SPLINE, TEXT, …); reported,
 *   never stitched, never silently dropped.
 * - `OPEN_LOOP` — a polyline that is neither flagged closed nor closes within tolerance.
 * - `DEGENERATE` — a closed entity that cannot form a valid outer ring (< 3 points, zero area, or a
 *   non-positive circle radius).
 */
export interface ParseWarning {
  readonly code: "UNSUPPORTED_ENTITY" | "OPEN_LOOP" | "DEGENERATE"
  /** The DXF kind — present for `UNSUPPORTED_ENTITY`, otherwise absent. */
  readonly entityType?: string
  /** The source entity handle, when one exists. */
  readonly handle?: string
}

export interface ParsedDrawing {
  /** Detection output, sorted by `sourceEntityHandle` (stable). NOT DB rows. */
  readonly parts: DetectedPartCandidate[]
  /** TRANSIENT diagnostics (see {@link ParseWarning}) — returned in the response, never persisted. */
  readonly warnings: ParseWarning[]
  /**
   * A CONSTANT the pipeline guarantees AFTER normalization — carried from `RawGeometry.normalizedUnit`.
   * Named `normalizedUnit` (not `sourceUnit`) because it does NOT report what the file declared.
   */
  readonly normalizedUnit: "mm"
}
