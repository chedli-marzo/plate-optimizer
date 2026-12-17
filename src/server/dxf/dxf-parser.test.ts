import { describe, expect, it } from "vitest"

import { createDxfParser } from "./dxf-parser"
import type { RawCircle, RawPolyline } from "./types"

// ── Fixture builders — tiny DXF text snippets (code/value line pairs), kept inline. ──────────────
// A DXF is newline-separated (groupCode, value) pairs. HEADER carries $INSUNITS; ENTITIES the shapes.

const buildDxf = ({ insunits, entities }: { insunits?: number; entities: string }): Uint8Array => {
  const header = insunits === undefined ? "" : `9\n$INSUNITS\n70\n${insunits}\n`
  const text = `0\nSECTION\n2\nHEADER\n${header}0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${entities}0\nENDSEC\n0\nEOF\n`
  return new TextEncoder().encode(text)
}

// A unit square (4 vertices), closed via group 70 bit 1.
const closedLwpolyline = (handle = "2A") =>
  `0\nLWPOLYLINE\n5\n${handle}\n90\n4\n70\n1\n10\n0\n20\n0\n10\n100\n20\n0\n10\n100\n20\n50\n10\n0\n20\n50\n`
// Same shape but group 70 = 0 → open (closed flag clear).
const openLwpolyline = (handle = "2A") =>
  `0\nLWPOLYLINE\n5\n${handle}\n90\n2\n70\n0\n10\n0\n20\n0\n10\n10\n20\n10\n`
const circle = (handle = "2B") => `0\nCIRCLE\n5\n${handle}\n10\n25\n20\n25\n40\n10\n`
// POLYLINE with separate VERTEX children, terminated by SEQEND — closed via group 70 bit 1.
const closedPolyline = `0\nPOLYLINE\n5\n2D\n70\n1\n0\nVERTEX\n5\n2E\n10\n0\n20\n0\n0\nVERTEX\n5\n2F\n10\n50\n20\n0\n0\nSEQEND\n5\n30\n`

const parser = createDxfParser({ maxEntities: 1000, maxVertices: 1000 })

describe("DxfParser adapter", () => {
  it("extracts a closed LWPOLYLINE as one RawPolyline (mm, closed, order preserved)", () => {
    const res = parser.parse(buildDxf({ insunits: 4, entities: closedLwpolyline() }))

    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.value.normalizedUnit).toBe("mm")
    expect(res.value.entities).toHaveLength(1)
    const p = res.value.entities[0] as RawPolyline
    expect(p.kind).toBe("LWPOLYLINE")
    expect(p.handle).toBe("2A")
    expect(p.closed).toBe(true)
    expect(p.vertices).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ])
  })

  it("reports the closed flag as-is for an open polyline (closed: false)", () => {
    const res = parser.parse(buildDxf({ entities: openLwpolyline() }))

    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect((res.value.entities[0] as RawPolyline).closed).toBe(false)
  })

  it("collects POLYLINE vertices from its VERTEX children", () => {
    const res = parser.parse(buildDxf({ insunits: 4, entities: closedPolyline }))

    expect(res.ok).toBe(true)
    if (!res.ok) return
    const p = res.value.entities[0] as RawPolyline
    expect(p.kind).toBe("POLYLINE")
    expect(p.closed).toBe(true)
    expect(p.vertices).toEqual([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
    ])
  })

  it("extracts a CIRCLE with center + radius", () => {
    const res = parser.parse(buildDxf({ insunits: 4, entities: circle() }))

    expect(res.ok).toBe(true)
    if (!res.ok) return
    const c = res.value.entities[0] as RawCircle
    expect(c.kind).toBe("CIRCLE")
    expect(c.center).toEqual({ x: 25, y: 25 })
    expect(c.radius).toBe(10)
  })

  it("routes unsupported kinds (TEXT) to `unsupported`, never `entities`", () => {
    // TEXT is a non-geometric kind detection never turns into a part (LINE is now supported → R2).
    const text = `0\nTEXT\n5\n2C\n10\n0\n20\n0\n40\n2.5\n1\nhi\n`
    const res = parser.parse(buildDxf({ entities: closedLwpolyline() + text }))

    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.value.entities).toHaveLength(1) // the polyline only
    expect(res.value.unsupported).toEqual([{ type: "TEXT", handle: "2C" }])
  })

  it("scales coordinates to mm when $INSUNITS = inch (×25.4)", () => {
    const res = parser.parse(buildDxf({ insunits: 1, entities: circle() }))

    expect(res.ok).toBe(true)
    if (!res.ok) return
    const c = res.value.entities[0] as RawCircle
    expect(c.center.x).toBeCloseTo(635) // 25 × 25.4
    expect(c.radius).toBeCloseTo(254) // 10 × 25.4
  })

  it("assumes mm (no scaling) when $INSUNITS is absent", () => {
    const res = parser.parse(buildDxf({ entities: circle() }))

    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect((res.value.entities[0] as RawCircle).radius).toBe(10)
  })

  it("coerces a missing handle to a string (numeric fallback)", () => {
    // No group-5 handle → dxf-parser assigns a numeric fallback; the adapter must String() it.
    const noHandle = `0\nLWPOLYLINE\n90\n2\n70\n1\n10\n0\n20\n0\n10\n10\n20\n10\n`
    const res = parser.parse(buildDxf({ entities: noHandle }))

    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(typeof res.value.entities[0]?.handle).toBe("string")
  })

  it("rejects over the entity cap → TOO_COMPLEX", () => {
    const tiny = createDxfParser({ maxEntities: 1, maxVertices: 1000 })

    const res = tiny.parse(buildDxf({ entities: closedLwpolyline("2A") + circle("2B") }))

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("TOO_COMPLEX")
  })

  it("rejects a polyline over the vertex cap → TOO_COMPLEX", () => {
    const tiny = createDxfParser({ maxEntities: 1000, maxVertices: 3 })

    const res = tiny.parse(buildDxf({ entities: closedLwpolyline() })) // 4 vertices > 3

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("TOO_COMPLEX")
  })

  it("maps unreadable / non-DXF bytes → UNREADABLE", () => {
    const res = parser.parse(new TextEncoder().encode("this is not a dxf file"))

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("UNREADABLE")
  })
})

// ── FT-120 · R1 — curve entities ─────────────────────────────────────────────────────────────────
// ARC: center (25,25), r10, 0° → 90°. The library converts group 50/51 degrees to radians.
const arcDxf = (handle = "A1") => `0\nARC\n5\n${handle}\n10\n25\n20\n25\n40\n10\n50\n0\n51\n90\n`
// ELLIPSE: center (0,0), major axis endpoint (20,0), ratio 0.5, full sweep 0 → 2π (native radians).
const ellipseDxf = (handle = "E1") =>
  `0\nELLIPSE\n5\n${handle}\n10\n0\n20\n0\n11\n20\n21\n0\n40\n0.5\n41\n0\n42\n6.283185307179586\n`
// SPLINE: degree-1, 3 control points, 5 knots. Group 70 flag bits: 1=closed, 2=periodic, 4=rational.
const splineDxf = (handle = "S1", flags = 0) =>
  `0\nSPLINE\n5\n${handle}\n70\n${flags}\n71\n1\n72\n5\n73\n3\n` +
  `40\n0\n40\n0\n40\n0.5\n40\n1\n40\n1\n` +
  `10\n0\n20\n0\n10\n100\n20\n0\n10\n50\n20\n100\n`

describe("DxfParser adapter — curves (FT-120 · R1)", () => {
  it("extracts an ARC with radian angles (library pre-converts degrees) and mm-scaled center", () => {
    const res = parser.parse(buildDxf({ insunits: 4, entities: arcDxf() }))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const a = res.value.entities[0]
    expect(a).toMatchObject({
      kind: "ARC",
      handle: "A1",
      center: { x: 25, y: 25 },
      radius: 10,
      startAngle: 0,
    })
    if (a?.kind === "ARC") expect(a.endAngle).toBeCloseTo(Math.PI / 2)
  })

  it("extracts a full ELLIPSE with a relative major axis and native-radian params", () => {
    const res = parser.parse(buildDxf({ insunits: 4, entities: ellipseDxf() }))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const e = res.value.entities[0]
    expect(e).toMatchObject({
      kind: "ELLIPSE",
      handle: "E1",
      center: { x: 0, y: 0 },
      majorAxis: { x: 20, y: 0 },
      axisRatio: 0.5,
      startAngle: 0,
    })
    if (e?.kind === "ELLIPSE") expect(e.endAngle).toBeCloseTo(2 * Math.PI)
  })

  it("extracts a SPLINE preserving control points, knots, degree, and the flags", () => {
    const res = parser.parse(buildDxf({ insunits: 4, entities: splineDxf() }))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const s = res.value.entities[0]
    expect(s).toMatchObject({
      kind: "SPLINE",
      handle: "S1",
      degree: 1,
      closed: false,
      periodic: false,
      rational: false,
      controlPoints: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 50, y: 100 },
      ],
      knots: [0, 0, 0.5, 1, 1],
    })
  })

  it("preserves the rational flag (group 70 bit 4) — the caller rejects it downstream", () => {
    const res = parser.parse(buildDxf({ insunits: 4, entities: splineDxf("S2", 4) }))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const s = res.value.entities[0]
    if (s?.kind === "SPLINE") expect(s.rational).toBe(true)
  })

  it("scales curve coordinates by $INSUNITS like every other entity (inch → mm)", () => {
    const res = parser.parse(buildDxf({ insunits: 1, entities: arcDxf() })) // 1 = inch → ×25.4
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const a = res.value.entities[0]
    if (a?.kind === "ARC") {
      expect(a.radius).toBeCloseTo(254)
      expect(a.center.x).toBeCloseTo(635)
    }
  })
})

describe("DxfParser adapter — LINE (FT-120 · R2)", () => {
  const lineDxf = (handle = "L1") => `0\nLINE\n5\n${handle}\n10\n0\n20\n0\n11\n5\n21\n7\n`

  it("extracts a LINE as a two-endpoint RawLine, mm-scaled", () => {
    const res = parser.parse(buildDxf({ insunits: 4, entities: lineDxf() }))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const l = res.value.entities[0]
    expect(l).toEqual({
      kind: "LINE",
      handle: "L1",
      start: { x: 0, y: 0 },
      end: { x: 5, y: 7 },
    })
    // A LINE is no longer an unsupported entity (it feeds the R2 stitcher).
    expect(res.value.unsupported).toEqual([])
  })

  it("scales LINE endpoints by $INSUNITS (inch → mm)", () => {
    const res = parser.parse(buildDxf({ insunits: 1, entities: lineDxf() }))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const l = res.value.entities[0]
    if (l?.kind === "LINE") {
      expect(l.end.x).toBeCloseTo(127) // 5 in × 25.4
      expect(l.end.y).toBeCloseTo(177.8) // 7 in × 25.4
    }
  })
})

describe("DxfParser adapter — polyline bulge (FT-120 · R3)", () => {
  it("carries a vertex bulge (group 42) through, unscaled", () => {
    // Closed 2-vertex LWPOLYLINE; first vertex has bulge 1 (semicircle).
    const dxf = `0\nLWPOLYLINE\n5\nB1\n90\n2\n70\n1\n10\n0\n20\n0\n42\n1\n10\n10\n20\n0\n`
    const res = parser.parse(buildDxf({ insunits: 4, entities: dxf }))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const p = res.value.entities[0]
    if (p?.kind === "LWPOLYLINE" || p?.kind === "POLYLINE") {
      expect(p.vertices[0]).toEqual({ x: 0, y: 0, bulge: 1 })
      expect(p.vertices[1]).toEqual({ x: 10, y: 0 }) // no bulge → plain point
    }
  })
})
