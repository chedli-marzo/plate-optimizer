import "server-only"

import DxfParserLib, {
  type IArcEntity,
  type ICircleEntity,
  type IDxf,
  type IEllipseEntity,
  type IEntity,
  type ILineEntity,
  type ILwpolylineEntity,
  type IPoint,
  type IPolylineEntity,
  type ISplineEntity,
} from "dxf-parser"

import { err, ok } from "@/server/result"

import { insunitsToMm } from "./insunits"
import {
  type DxfParser,
  type DxfParserConfig,
  parseError,
  type RawArc,
  type RawEllipse,
  type RawEntity,
  type RawGeometry,
  type RawLine,
  type RawPoint,
  type RawSpline,
  type RawUnsupportedEntity,
} from "./types"

/**
 * The `DxfParser` adapter over `dxf-parser@1.1.2` (FT-040 · R2, extended FT-120 · R1) — the ONLY file
 * that imports the library. Bytes → normalized {@link RawGeometry}: decode, cap-check, extract the
 * geometry kinds (LWPOLYLINE / POLYLINE / CIRCLE / ARC / ELLIPSE / SPLINE / LINE), collect every other
 * kind as `unsupported`, coerce handles to strings, and scale all coordinates/radii to mm via `$INSUNITS`.
 * Faithful extraction only — NO geometry math (tessellation, closure, stitching are R3). Angles are
 * passed through as the library reports them (radians for ARC/ELLIPSE — see the type docs).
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
            vertices: poly.vertices.map((v) => {
              const point = toMm(v, scale)
              // `bulge` (group 42) is dimensionless (an angle tangent) — carried through unscaled;
              // absent/0 means a straight segment. R3 tessellates non-zero bulges into arcs.
              const bulge = (v as { bulge?: number }).bulge
              return bulge ? { ...point, bulge } : point
            }),
          })
        } else if (e.type === "CIRCLE") {
          const circle = e as ICircleEntity
          entities.push({
            kind: "CIRCLE",
            handle,
            center: toMm(circle.center, scale),
            radius: circle.radius * scale,
          })
        } else if (e.type === "ARC") {
          const arc = e as IArcEntity
          // Angles are radians (library pre-converts group 50/51); passed through untouched.
          entities.push({
            kind: "ARC",
            handle,
            center: toMm(arc.center, scale),
            radius: arc.radius * scale,
            startAngle: arc.startAngle,
            endAngle: arc.endAngle,
          } satisfies RawArc)
        } else if (e.type === "ELLIPSE") {
          const ellipse = e as IEllipseEntity
          // `majorAxisEndPoint` is a displacement from center → scale as a vector. Angles are the
          // parametric radians of group 41/42 (native radians, NOT converted); passed through.
          entities.push({
            kind: "ELLIPSE",
            handle,
            center: toMm(ellipse.center, scale),
            majorAxis: toMm(ellipse.majorAxisEndPoint, scale),
            axisRatio: ellipse.axisRatio,
            startAngle: ellipse.startAngle,
            endAngle: ellipse.endAngle,
          } satisfies RawEllipse)
        } else if (e.type === "LINE") {
          const seg = e as ILineEntity
          const [start, end] = seg.vertices
          // A well-formed LINE has exactly two vertices; a malformed one becomes `unsupported`.
          if (start === undefined || end === undefined) {
            unsupported.push({ type: e.type, handle })
          } else {
            entities.push({
              kind: "LINE",
              handle,
              start: toMm(start, scale),
              end: toMm(end, scale),
            } satisfies RawLine)
          }
        } else if (e.type === "SPLINE") {
          const spline = e as ISplineEntity
          const controlPoints = spline.controlPoints ?? []
          const fitPoints = spline.fitPoints ?? []
          // Cap the definition size (control + fit points) the same way polylines cap vertices — a
          // spline with a huge control set is the same DoS shape as a huge polyline.
          if (controlPoints.length + fitPoints.length > maxVertices)
            return err(parseError("TOO_COMPLEX"))
          entities.push({
            kind: "SPLINE",
            handle,
            controlPoints: controlPoints.map((p) => toMm(p, scale)),
            fitPoints: fitPoints.map((p) => toMm(p, scale)),
            knots: spline.knotValues ?? [],
            degree: spline.degreeOfSplineCurve,
            closed: Boolean(spline.closed),
            periodic: Boolean(spline.periodic),
            rational: Boolean(spline.rational),
          } satisfies RawSpline)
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
