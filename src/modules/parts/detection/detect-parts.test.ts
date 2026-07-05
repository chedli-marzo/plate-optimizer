import { describe, expect, it } from "vitest"

import type {
  RawCircle,
  RawEntity,
  RawGeometry,
  RawPolyline,
  RawUnsupportedEntity,
} from "@/server/dxf"

import { signedArea } from "./geometry-ops"
import { detectParts } from "./detect-parts"

const OPTS = { circleSegments: 8 }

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
