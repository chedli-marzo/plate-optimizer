import "server-only"

// The DXF parsing seam (FT-040 · R2). Consumers import the port + `RawGeometry` contract from here,
// never the `dxf-parser` library directly (R10 isolation). Wired into `server/di.ts` in R4, where
// the env caps are injected — nothing consumes it before `ParseService`.
export type {
  DxfParser,
  DxfParserConfig,
  RawGeometry,
  RawEntity,
  RawPolyline,
  RawPolylineVertex,
  RawCircle,
  RawArc,
  RawEllipse,
  RawSpline,
  RawLine,
  RawUnsupportedEntity,
  RawPoint,
  ParseError,
  ParseErrorCode,
} from "./types"
export { parseError } from "./types"
export { createDxfParser } from "./dxf-parser"
