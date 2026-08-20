import type { Result } from "@/server/result"

/**
 * DXF parsing abstraction (FT-040 · R2) — the SDK-isolation seam (R10 pattern), parallel to
 * `StorageService`. The concrete `dxf-parser` library is reached ONLY through this port, in ONE
 * adapter file (`dxf-parser.ts`), so a later swap (another lib, a WASM parser) stays local.
 *
 * `parse` is **pure + synchronous**: bytes in → a normalized, library-agnostic {@link RawGeometry}
 * out (no I/O — the caller already read the object). It does faithful extraction + unit
 * normalization ONLY; part detection (closing rings, winding, bounding boxes, circle→polygon) is a
 * later, separate step (R3, `modules/parts`). No `dxf-parser` type ever crosses this boundary.
 */
export interface DxfParser {
  parse(bytes: Uint8Array): Result<RawGeometry, ParseError>
}

/** Injected caps (from validated env at the DI call site — the port never reads env itself). */
export interface DxfParserConfig {
  /** Total parsed-entity cap (supported + unsupported); over → `TOO_COMPLEX`. */
  readonly maxEntities: number
  /** Per-polyline vertex cap; over → `TOO_COMPLEX`. */
  readonly maxVertices: number
}

/** A 2D point in millimetres. R3 formalizes the shared geometry `Point`; this is the raw form. */
export type RawPoint = { readonly x: number; readonly y: number }

/**
 * A polyline vertex — a 2D mm point that may carry a `bulge` (DXF group 42): `tan(θ/4)` of the arc
 * segment that STARTS at this vertex, negative for a clockwise arc, absent/0 for a straight segment
 * (FT-120 · R3). Dimensionless, so it is NOT unit-scaled. R3 tessellates non-zero bulges into arcs.
 */
export interface RawPolylineVertex {
  readonly x: number
  readonly y: number
  readonly bulge?: number
}

export interface RawPolyline {
  readonly kind: "LWPOLYLINE" | "POLYLINE"
  readonly handle: string
  /** The DXF closed flag (`entity.shape`), AS REPORTED — R3 decides true closure within tolerance. */
  readonly closed: boolean
  /** mm, 2D (Z dropped). Order preserved exactly as read — R3 winding normalization relies on it. */
  readonly vertices: RawPolylineVertex[]
}

export interface RawCircle {
  readonly kind: "CIRCLE"
  readonly handle: string
  readonly center: RawPoint // mm
  readonly radius: number // mm
}

/**
 * A circular arc — an OPEN segment (never a part on its own); R3 tessellates it (`arcToPolyline`) and
 * the loop assembler (FT-120 · R2) may stitch it into a ring. Angles are **radians, CCW** — the
 * `dxf-parser` library already converts the file's group-50/51 degrees to radians (`arc.js`).
 */
export interface RawArc {
  readonly kind: "ARC"
  readonly handle: string
  readonly center: RawPoint // mm
  readonly radius: number // mm
  readonly startAngle: number // radians, CCW
  readonly endAngle: number // radians, CCW (may wrap past 2π relative to start)
}

/**
 * An ellipse or elliptical arc. A FULL ellipse (start 0 → end 2π) is closed → a part; a partial one is
 * an open segment. `majorAxis` is the major-axis endpoint **relative to `center`** (a vector, mm);
 * `axisRatio` = minor/major. `startAngle`/`endAngle` are the parametric angles in **radians** (DXF
 * group 41/42, native radians — NOT converted by the library).
 */
export interface RawEllipse {
  readonly kind: "ELLIPSE"
  readonly handle: string
  readonly center: RawPoint // mm
  readonly majorAxis: RawPoint // mm, relative to center
  readonly axisRatio: number // minor/major, 0 < r ≤ 1
  readonly startAngle: number // radians
  readonly endAngle: number // radians
}

/**
 * A B-spline, preserved AS THE LIBRARY EXPOSES IT — no evaluation here (R3 decides). ⚠️ Known gap:
 * `dxf-parser@1.1.2` does NOT parse control-point weights (group code 41), so a `rational` spline
 * arrives with the flag set but no weights and is therefore un-evaluable → R3 emits `SPLINE_UNSUPPORTED`.
 * `periodic` and fit-point-only splines are likewise unsupported in R1.
 */
export interface RawSpline {
  readonly kind: "SPLINE"
  readonly handle: string
  readonly controlPoints: RawPoint[] // mm (may be empty for a fit-point-only spline)
  readonly fitPoints: RawPoint[] // mm
  readonly knots: number[]
  readonly degree: number
  readonly closed: boolean
  readonly periodic: boolean
  readonly rational: boolean // weights unavailable from the library → R3 treats as unsupported
}

/**
 * A straight line segment — an OPEN segment, never a part on its own (FT-120 · R2). The loop
 * assembler stitches many `LINE`s (and `ARC`s) sharing endpoints into a closed ring. This is the most
 * common real-world outline shape: a drawing exported as loose segments rather than a closed polyline.
 */
export interface RawLine {
  readonly kind: "LINE"
  readonly handle: string
  readonly start: RawPoint // mm
  readonly end: RawPoint // mm
}

export type RawEntity = RawPolyline | RawCircle | RawArc | RawEllipse | RawSpline | RawLine

/** A DXF entity kind FT-040 does not turn into a part (LINE, ARC, SPLINE, TEXT, …). */
export interface RawUnsupportedEntity {
  readonly type: string
  readonly handle: string
}

/**
 * The normalized, library-agnostic output. `normalizedUnit` is a CONSTANT the adapter guarantees
 * AFTER scaling (it does NOT report what the file declared). `entities`/`unsupported` preserve
 * original DXF order (stable, aids debugging + R3's stable ordering).
 */
export interface RawGeometry {
  readonly normalizedUnit: "mm"
  readonly entities: RawEntity[]
  readonly unsupported: RawUnsupportedEntity[]
}

export type ParseErrorCode = "UNREADABLE" | "TOO_COMPLEX" | "PARSER_ERROR"

/**
 * Deliberately NO `message` (unlike `StorageError`/`DbError`): `ParseError` is internal to the
 * parts module; the transport maps `code` → `{ status, i18n key }` via the presentation map
 * (FT-020/030 pattern) — the single source of human-readable text. `code` doubles as the log key.
 *
 * - `UNREADABLE` — the library cannot parse the document (corrupt / truncated / non-DXF / UTF-16).
 * - `PARSER_ERROR` — parsing succeeded but the adapter hit an unexpected internal condition during
 *   extraction/normalization (an adapter bug or an unforeseen library shape). Distinct from
 *   `UNREADABLE`: the document was readable; our handling failed.
 * - `TOO_COMPLEX` — a deliberate cap trip, not an input-validity error.
 */
export interface ParseError {
  readonly code: ParseErrorCode
  readonly cause?: unknown // server-log only, never sent to a client
}

export const parseError = (code: ParseErrorCode, cause?: unknown): ParseError => ({ code, cause })
