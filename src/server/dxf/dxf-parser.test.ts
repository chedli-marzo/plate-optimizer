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
const line = (handle = "2C") => `0\nLINE\n5\n${handle}\n10\n0\n20\n0\n11\n5\n21\n5\n`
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

  it("routes unsupported kinds (LINE) to `unsupported`, never `entities`", () => {
    const res = parser.parse(buildDxf({ entities: closedLwpolyline() + line() }))

    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.value.entities).toHaveLength(1) // the polyline only
    expect(res.value.unsupported).toEqual([{ type: "LINE", handle: "2C" }])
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
