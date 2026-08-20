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
export type DetectedEntityKind =
  "LWPOLYLINE" | "POLYLINE" | "CIRCLE" | "ELLIPSE" | "SPLINE" | "STITCHED"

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
  /**
   * The primary DXF handle — the deterministic ordering/diff key. For a single-entity part it is that
   * entity's handle; for a `STITCHED` part it is the **min** handle among the stitched segments.
   */
  readonly sourceEntityHandle: string
  /**
   * Every contributing DXF handle (FT-120 · R2). For a single-entity part this is `[sourceEntityHandle]`;
   * for a `STITCHED` part it lists all segments the loop was assembled from — the provenance an operator
   * needs to explain why a part was (or was not) detected from a loose-segment drawing.
   */
  readonly sourceEntityHandles: readonly string[]
}

/**
 * A per-entity diagnostic, i18n-keyed and user-safe. TRANSIENT — R4 returns warnings in the parse
 * response for the UI to render, but never persists them (an empty parse is still a success).
 *
 * - `UNSUPPORTED_ENTITY` — a DXF kind detection does not handle at all (TEXT, HATCH, INSERT, …);
 *   reported, never stitched, never silently dropped.
 * - `OPEN_LOOP` — an entity that does not enclose area on its own: a polyline that is neither flagged
 *   closed nor closes within tolerance, or an open segment (ARC / elliptical arc / open SPLINE) that
 *   the FT-120 · R2 loop assembler may later stitch into a ring.
 * - `DEGENERATE` — a closed entity that cannot form a valid outer ring (< 3 points, zero area, a
 *   non-positive circle/ellipse dimension, or a structurally invalid spline definition).
 * - `SPLINE_UNSUPPORTED` (FT-120 · R1) — a SPLINE representation R1 cannot evaluate: rational (the
 *   parser cannot supply control-point weights), periodic, or fit-point-only. A deliberate,
 *   non-silent limitation — never approximated into a wrong part.
 * - `AMBIGUOUS_JUNCTION` (FT-120 · R2) — a stitching node where more than two segments meet, so the
 *   loop path is not deterministic. The assembler never guesses an edge — the touching segments are
 *   reported instead of building a wrong part.
 * - `INNER_LOOP_UNSUPPORTED` (FT-120 · R2) — a stitched ring fully contained by another (a hole /
 *   inner loop). Holes are not a manufacturing feature yet, so the inner ring is reported, not passed
 *   downstream; the containing ring still becomes the part.
 * - `TOO_COMPLEX` (FT-120 · R4) — a detected part exceeds the per-entity tessellation-vertex ceiling,
 *   or the drawing exceeds the per-drawing total. The part is reported instead of returning an
 *   oversized polygon to persistence/rendering — a deliberate DoS bound, never a silent drop.
 */
export interface ParseWarning {
  readonly code:
    | "UNSUPPORTED_ENTITY"
    | "OPEN_LOOP"
    | "DEGENERATE"
    | "SPLINE_UNSUPPORTED"
    | "AMBIGUOUS_JUNCTION"
    | "INNER_LOOP_UNSUPPORTED"
    | "TOO_COMPLEX"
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
