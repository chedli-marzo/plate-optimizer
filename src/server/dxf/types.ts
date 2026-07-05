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

export interface RawPolyline {
  readonly kind: "LWPOLYLINE" | "POLYLINE"
  readonly handle: string
  /** The DXF closed flag (`entity.shape`), AS REPORTED — R3 decides true closure within tolerance. */
  readonly closed: boolean
  /** mm, 2D (Z dropped). Order preserved exactly as read — R3 winding normalization relies on it. */
  readonly vertices: RawPoint[]
}

export interface RawCircle {
  readonly kind: "CIRCLE"
  readonly handle: string
  readonly center: RawPoint // mm
  readonly radius: number // mm
}

export type RawEntity = RawPolyline | RawCircle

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
