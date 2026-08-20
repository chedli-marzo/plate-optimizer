import { describe, expect, it } from "vitest"

import type {
  RawArc,
  RawCircle,
  RawEllipse,
  RawEntity,
  RawGeometry,
  RawPolyline,
  RawSpline,
  RawUnsupportedEntity,
} from "@/server/dxf"

import { signedArea } from "./geometry-ops"
import { detectParts } from "./detect-parts"

const OPTS = {
  circleSegments: 8,
  loopTolerance: 0.01,
  maxVerticesPerEntity: 10_000,
  maxVerticesPerDrawing: 200_000,
}

const geometry = (
  entities: RawEntity[],
  unsupported: RawUnsupportedEntity[] = [],
): RawGeometry => ({ normalizedUnit: "mm", entities, unsupported })

const ccwSquareVerts = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

const polyline = (over: Partial<RawPolyline> = {}): RawPolyline => ({
  kind: "LWPOLYLINE",
  handle: "2A",
  closed: true,
  vertices: ccwSquareVerts,
  ...over,
})

const circle = (over: Partial<RawCircle> = {}): RawCircle => ({
  kind: "CIRCLE",
  handle: "2B",
  center: { x: 0, y: 0 },
  radius: 10,
  ...over,
})

describe("detectParts", () => {
  it("turns a closed CCW LWPOLYLINE into one CCW candidate with the right bbox + handle", () => {
    const { parts, warnings } = detectParts(geometry([polyline()]), OPTS)

    expect(warnings).toEqual([])
    expect(parts).toHaveLength(1)
    const [part] = parts
    expect(part!.sourceEntityType).toBe("LWPOLYLINE")
    expect(part!.sourceEntityHandle).toBe("2A")
    expect(signedArea(part!.polygon)).toBeGreaterThan(0)
    expect(part!.boundingBox).toEqual({ minX: 0, minY: 0, maxX: 100, maxY: 100 })
  })

  it("normalizes a CW polyline to CCW", () => {
    const { parts } = detectParts(
      geometry([polyline({ vertices: [...ccwSquareVerts].reverse() })]),
      OPTS,
    )
    expect(signedArea(parts[0]!.polygon)).toBeGreaterThan(0)
  })

  it("labels a POLYLINE candidate with sourceEntityType POLYLINE", () => {
    const { parts } = detectParts(geometry([polyline({ kind: "POLYLINE" })]), OPTS)
    expect(parts[0]!.sourceEntityType).toBe("POLYLINE")
  })

  it("emits OPEN_LOOP (no part) for a polyline that is neither flagged nor geometrically closed", () => {
    const open = polyline({
      closed: false,
      vertices: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
    })
    const { parts, warnings } = detectParts(geometry([open]), OPTS)

    expect(parts).toEqual([])
    expect(warnings).toEqual([{ code: "OPEN_LOOP", handle: "2A" }])
  })

  it("treats a flag-clear polyline whose ring closes within tolerance as a part", () => {
    const implicit = polyline({
      closed: false,
      vertices: [...ccwSquareVerts, { x: 0, y: 0 }], // last == first
    })
    const { parts, warnings } = detectParts(geometry([implicit]), OPTS)

    expect(warnings).toEqual([])
    expect(parts).toHaveLength(1)
  })

  it("does not repeat the first vertex when the input repeats its closing vertex", () => {
    const repeated = polyline({ vertices: [...ccwSquareVerts, { x: 0, y: 0 }] })
    const { parts } = detectParts(geometry([repeated]), OPTS)
    expect(parts[0]!.polygon).toHaveLength(4)
  })

  it("emits DEGENERATE for a polyline with < 3 distinct points or zero area", () => {
    const line = polyline({
      vertices: [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
      ],
    })
    const collinear = polyline({
      handle: "3C",
      vertices: [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 100, y: 0 },
      ],
    })
    const { parts, warnings } = detectParts(geometry([line, collinear]), OPTS)

    expect(parts).toEqual([])
    expect(warnings).toEqual([
      { code: "DEGENERATE", handle: "2A" },
      { code: "DEGENERATE", handle: "3C" },
    ])
  })

  it("turns a positive-radius CIRCLE into a CCW candidate with circleSegments vertices", () => {
    const { parts } = detectParts(geometry([circle()]), OPTS)

    expect(parts).toHaveLength(1)
    expect(parts[0]!.sourceEntityType).toBe("CIRCLE")
    expect(parts[0]!.polygon).toHaveLength(8)
    expect(signedArea(parts[0]!.polygon)).toBeGreaterThan(0)
    expect(parts[0]!.boundingBox.minX).toBeCloseTo(-10)
    expect(parts[0]!.boundingBox.maxX).toBeCloseTo(10)
  })

  it("emits DEGENERATE for a non-positive-radius CIRCLE", () => {
    const { parts, warnings } = detectParts(geometry([circle({ radius: 0 })]), OPTS)
    expect(parts).toEqual([])
    expect(warnings).toEqual([{ code: "DEGENERATE", handle: "2B" }])
  })

  it("reports unsupported entities as UNSUPPORTED_ENTITY warnings, never as parts", () => {
    const { parts, warnings } = detectParts(geometry([], [{ type: "LINE", handle: "2C" }]), OPTS)
    expect(parts).toEqual([])
    expect(warnings).toEqual([{ code: "UNSUPPORTED_ENTITY", entityType: "LINE", handle: "2C" }])
  })

  it("treats an empty drawing as a success (0 parts, 0 warnings)", () => {
    expect(detectParts(geometry([]), OPTS)).toEqual({
      parts: [],
      warnings: [],
      normalizedUnit: "mm",
    })
  })

  it("orders parts by sourceEntityHandle and is deterministic across runs", () => {
    const g = geometry([
      polyline({ handle: "A" }),
      polyline({ handle: "10" }),
      polyline({ handle: "2" }),
    ])
    const first = detectParts(g, OPTS)
    const second = detectParts(g, OPTS)

    expect(first.parts.map((p) => p.sourceEntityHandle)).toEqual(["10", "2", "A"])
    expect(first).toEqual(second) // deep-equal — no Date/random, stable sort
  })

  it("is total — a fixture of every bad shape returns warnings, never throws", () => {
    const g = geometry(
      [circle({ radius: -1 }), polyline({ closed: false, vertices: [{ x: 0, y: 0 }] })],
      [{ type: "SPLINE", handle: "9F" }],
    )
    const { parts, warnings } = detectParts(g, OPTS)

    expect(parts).toEqual([])
    expect(warnings).toHaveLength(3)
  })
})

// FT-120 · R1 — curve entities.
const ellipse = (over: Partial<RawEllipse> = {}): RawEllipse => ({
  kind: "ELLIPSE",
  handle: "E1",
  center: { x: 0, y: 0 },
  majorAxis: { x: 20, y: 0 },
  axisRatio: 0.5,
  startAngle: 0,
  endAngle: 2 * Math.PI, // full ellipse
  ...over,
})

const arc = (over: Partial<RawArc> = {}): RawArc => ({
  kind: "ARC",
  handle: "A1",
  center: { x: 0, y: 0 },
  radius: 10,
  startAngle: 0,
  endAngle: Math.PI / 2,
  ...over,
})

// Degree-1 control triangle; length = n(3) + degree(1) + 1 = 5.
const spline = (over: Partial<RawSpline> = {}): RawSpline => ({
  kind: "SPLINE",
  handle: "S1",
  controlPoints: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 50, y: 100 },
  ],
  fitPoints: [],
  knots: [0, 0, 0.5, 1, 1],
  degree: 1,
  closed: true,
  periodic: false,
  rational: false,
  ...over,
})

describe("detectParts — curves (FT-120 · R1)", () => {
  it("turns a FULL ellipse into one CCW candidate labeled ELLIPSE", () => {
    const { parts, warnings } = detectParts(geometry([ellipse()]), OPTS)
    expect(warnings).toEqual([])
    expect(parts).toHaveLength(1)
    expect(parts[0]!.sourceEntityType).toBe("ELLIPSE")
    expect(signedArea(parts[0]!.polygon)).toBeGreaterThan(0)
    expect(parts[0]!.boundingBox).toMatchObject({ minX: -20, maxX: 20, minY: -10, maxY: 10 })
  })

  it("emits OPEN_LOOP (no part) for a partial elliptical arc", () => {
    const { parts, warnings } = detectParts(geometry([ellipse({ endAngle: Math.PI })]), OPTS)
    expect(parts).toEqual([])
    expect(warnings).toEqual([{ code: "OPEN_LOOP", handle: "E1" }])
  })

  it("rejects a non-positive axis ratio as DEGENERATE", () => {
    const { parts, warnings } = detectParts(geometry([ellipse({ axisRatio: 0 })]), OPTS)
    expect(parts).toEqual([])
    expect(warnings).toEqual([{ code: "DEGENERATE", handle: "E1" }])
  })

  it("emits OPEN_LOOP for a lone ARC (an open segment for the R2 stitcher)", () => {
    const { parts, warnings } = detectParts(geometry([arc()]), OPTS)
    expect(parts).toEqual([])
    expect(warnings).toEqual([{ code: "OPEN_LOOP", handle: "A1" }])
  })

  it("turns a closed non-rational SPLINE into one candidate labeled SPLINE", () => {
    const { parts, warnings } = detectParts(geometry([spline()]), OPTS)
    expect(warnings).toEqual([])
    expect(parts).toHaveLength(1)
    expect(parts[0]!.sourceEntityType).toBe("SPLINE")
    expect(signedArea(parts[0]!.polygon)).toBeGreaterThan(0)
  })

  it("emits OPEN_LOOP for an open (non-closing) evaluable spline", () => {
    const { parts, warnings } = detectParts(geometry([spline({ closed: false })]), OPTS)
    expect(parts).toEqual([])
    expect(warnings).toEqual([{ code: "OPEN_LOOP", handle: "S1" }])
  })

  it("emits SPLINE_UNSUPPORTED for a rational spline (weights unavailable), never a wrong part", () => {
    const { parts, warnings } = detectParts(geometry([spline({ rational: true })]), OPTS)
    expect(parts).toEqual([])
    expect(warnings).toEqual([{ code: "SPLINE_UNSUPPORTED", handle: "S1" }])
  })

  it("emits SPLINE_UNSUPPORTED for a periodic spline", () => {
    const { warnings } = detectParts(geometry([spline({ periodic: true })]), OPTS)
    expect(warnings).toEqual([{ code: "SPLINE_UNSUPPORTED", handle: "S1" }])
  })

  it("emits DEGENERATE for a structurally invalid spline (bad knot vector)", () => {
    const { warnings } = detectParts(geometry([spline({ knots: [0, 0, 1, 1] })]), OPTS)
    expect(warnings).toEqual([{ code: "DEGENERATE", handle: "S1" }])
  })
})

// FT-120 · R2 — loose LINE segments stitched into parts.
const seg = (handle: string, x1: number, y1: number, x2: number, y2: number): RawEntity => ({
  kind: "LINE",
  handle,
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
})

describe("detectParts — stitching (FT-120 · R2)", () => {
  it("stitches four LINEs into one STITCHED part (no warnings)", () => {
    const lines = [
      seg("1", 0, 0, 10, 0),
      seg("2", 10, 0, 10, 10),
      seg("3", 10, 10, 0, 10),
      seg("4", 0, 10, 0, 0),
    ]
    const { parts, warnings } = detectParts(geometry(lines), OPTS)
    expect(warnings).toEqual([])
    expect(parts).toHaveLength(1)
    expect(parts[0]!.sourceEntityType).toBe("STITCHED")
    expect(parts[0]!.sourceEntityHandles).toEqual(["1", "2", "3", "4"])
    expect(signedArea(parts[0]!.polygon)).toBeGreaterThan(0)
  })

  it("mixes a closed CIRCLE and a stitched LINE loop in one drawing", () => {
    const g = geometry([
      circle({ handle: "C1" }),
      seg("1", 0, 0, 10, 0),
      seg("2", 10, 0, 10, 10),
      seg("3", 10, 10, 0, 10),
      seg("4", 0, 10, 0, 0),
    ])
    const { parts } = detectParts(g, OPTS)
    expect(parts.map((p) => p.sourceEntityType).sort()).toEqual(["CIRCLE", "STITCHED"])
  })

  it("leaves a lone LINE as OPEN_LOOP (cannot form a ring)", () => {
    const { parts, warnings } = detectParts(geometry([seg("1", 0, 0, 10, 0)]), OPTS)
    expect(parts).toEqual([])
    expect(warnings).toEqual([{ code: "OPEN_LOOP", handle: "1" }])
  })
})

describe("detectParts — bulge arcs (FT-120 · R3)", () => {
  it("tessellates a 2-vertex closed polyline with bulges into a round part", () => {
    const bulged: RawPolyline = {
      kind: "LWPOLYLINE",
      handle: "B1",
      closed: true,
      vertices: [
        { x: 0, y: 0, bulge: 1 },
        { x: 10, y: 0, bulge: 1 },
      ],
    }
    const { parts, warnings } = detectParts(geometry([bulged]), OPTS)
    expect(warnings).toEqual([])
    expect(parts).toHaveLength(1)
    const bb = parts[0]!.boundingBox
    expect(bb.minY).toBeCloseTo(-5)
    expect(bb.maxY).toBeCloseTo(5)
    expect(signedArea(parts[0]!.polygon)).toBeGreaterThan(0) // CCW, non-zero area
  })
})

describe("detectParts — tessellation caps (FT-120 · R4)", () => {
  it("reports a part over the per-entity vertex ceiling as TOO_COMPLEX (no oversized polygon)", () => {
    // circleSegments 8 → an 8-vertex polygon; cap at 5 → over the per-entity ceiling.
    const opts = { ...OPTS, maxVerticesPerEntity: 5 }
    const { parts, warnings } = detectParts(geometry([circle({ handle: "C1" })]), opts)
    expect(parts).toEqual([])
    expect(warnings).toEqual([{ code: "TOO_COMPLEX", handle: "C1" }])
  })

  it("stops accepting parts once the per-drawing total is spent", () => {
    // Two 8-vertex circles; per-drawing cap 10 → first (8) fits, second (16) exceeds.
    const opts = { ...OPTS, maxVerticesPerDrawing: 10 }
    const { parts, warnings } = detectParts(
      geometry([circle({ handle: "C1" }), circle({ handle: "C2" })]),
      opts,
    )
    expect(parts).toHaveLength(1)
    expect(parts[0]!.sourceEntityHandle).toBe("C1")
    expect(warnings).toEqual([{ code: "TOO_COMPLEX", handle: "C2" }])
  })

  it("accepts everything when within the caps (no TOO_COMPLEX)", () => {
    const { parts, warnings } = detectParts(geometry([circle()]), OPTS)
    expect(parts).toHaveLength(1)
    expect(warnings.some((w) => w.code === "TOO_COMPLEX")).toBe(false)
  })
})
