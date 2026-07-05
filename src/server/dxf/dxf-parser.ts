import "server-only"

import DxfParserLib, {
  type ICircleEntity,
  type IDxf,
  type IEntity,
  type ILwpolylineEntity,
  type IPoint,
  type IPolylineEntity,
} from "dxf-parser"

import { err, ok } from "@/server/result"

import { insunitsToMm } from "./insunits"
import {
  type DxfParser,
  type DxfParserConfig,
  parseError,
  type RawEntity,
  type RawGeometry,
  type RawPoint,
  type RawUnsupportedEntity,
} from "./types"

/**
 * The `DxfParser` adapter over `dxf-parser@1.1.2` (FT-040 · R2) — the ONLY file that imports the
 * library. Bytes → normalized {@link RawGeometry}: decode, cap-check, extract the closed-capable
 * kinds (LWPOLYLINE / POLYLINE / CIRCLE), collect every other kind as `unsupported`, coerce handles
 * to strings, and scale all coordinates/radii to mm via `$INSUNITS`. No detection here (R3).
 */

/**
 * Scale a point to a 2D mm point — Z is ignored (projected away), never validated. Takes the
 * minimal `{ x, y }` shape so it accepts both polyline vertex kinds and header points alike.
 */
const toMm = (p: { readonly x: number; readonly y: number }, scale: number): RawPoint => ({
  x: p.x * scale,
  y: p.y * scale,
})

/** The `$INSUNITS` header value if numeric, else undefined (→ assume mm). */
const readInsunits = (header: Record<string, IPoint | number>): number | undefined => {
  const u = header["$INSUNITS"]
  return typeof u === "number" ? u : undefined
}

export const createDxfParser = ({ maxEntities, maxVertices }: DxfParserConfig): DxfParser => ({
  parse(bytes) {
    let dxf: IDxf | null
    try {
      // DXF is historically ASCII; modern exports are UTF-8 (an ASCII superset). UTF-16 exports are
      // NOT supported in the MVP — they fail to parse below and surface as UNREADABLE, not garbage.
      const text = new TextDecoder("utf-8").decode(bytes)
      dxf = new DxfParserLib().parseSync(text)
    } catch (cause) {
      return err(parseError("UNREADABLE", cause))
    }
    if (!dxf) return err(parseError("UNREADABLE"))

    const all: IEntity[] = dxf.entities
    // Cap on TOTAL parsed entities (supported + unsupported) — the DoS cost is parsing them all,
    // regardless of kind. Checked before extraction so a huge file fails fast.
    if (all.length > maxEntities) return err(parseError("TOO_COMPLEX"))

    try {
      const scale = insunitsToMm(readInsunits(dxf.header))
      const entities: RawEntity[] = []
      const unsupported: RawUnsupportedEntity[] = []

      for (const e of all) {
        const handle = String(e.handle) // runtime handle is a string ("2A"); numeric fallback if absent
        if (e.type === "LWPOLYLINE" || e.type === "POLYLINE") {
          const poly = e as ILwpolylineEntity | IPolylineEntity
          if (poly.vertices.length > maxVertices) return err(parseError("TOO_COMPLEX"))
          entities.push({
            kind: e.type,
            handle,
            closed: Boolean(poly.shape), // DXF group-70 bit 1, same field on both kinds (R1 · C2)
            vertices: poly.vertices.map((v) => toMm(v, scale)),
          })
        } else if (e.type === "CIRCLE") {
          const circle = e as ICircleEntity
          entities.push({
            kind: "CIRCLE",
            handle,
            center: toMm(circle.center, scale),
            radius: circle.radius * scale,
          })
        } else {
          unsupported.push({ type: e.type, handle })
        }
      }

      return ok<RawGeometry>({ normalizedUnit: "mm", entities, unsupported })
    } catch (cause) {
      // Parsed fine, but extraction/normalization hit an unexpected shape → adapter-level fault.
      return err(parseError("PARSER_ERROR", cause))
    }
  },
})
