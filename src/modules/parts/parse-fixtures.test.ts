import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

import { createDxfParser } from "@/server/dxf"

import { detectParts } from "./detection/detect-parts"
import { polygonToSvgPath } from "./svg/polygon-to-svg-path"

/**
 * FT-040 · R7 — acceptance sweep over the canonical DXF fixtures (`__fixtures__/*.dxf`), exercising the
 * real parse → detect pipeline end-to-end (adapter + detection, no mocks). These lock the two
 * successful outcomes the whole feature turns on:
 *   - `sample-parts.dxf` — the happy path (a closed polyline + a circle + an ignored line).
 *   - `north-arrow-2.dxf` — a real all-SPLINE AutoCAD export → **success with zero parts** (proves
 *     "no parts detected" ≠ "parse failed"; the entire drawing is outside the supported entity set).
 * See `__fixtures__/README.md`.
 */
const CAPS = { maxEntities: 20000, maxVertices: 10000 }
const SEGMENTS = { circleSegments: 64 }

const read = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url))))

const parseAndDetect = (name: string) => {
  const raw = createDxfParser(CAPS).parse(read(name))
  if (!raw.ok) throw new Error(`fixture ${name} failed to parse: ${raw.error.code}`)
  return detectParts(raw.value, SEGMENTS)
}

describe("parse fixtures — sample-parts.dxf (happy path)", () => {
  it("detects the closed polyline + the circle, ordered by handle", () => {
    const drawing = parseAndDetect("sample-parts.dxf")

    expect(drawing.parts).toHaveLength(2)
    expect(drawing.parts.map((p) => p.sourceEntityType)).toEqual(["LWPOLYLINE", "CIRCLE"])
    // Stable order = ascending source-entity handle.
    expect(drawing.parts.map((p) => p.sourceEntityHandle)).toEqual(["2A", "2B"])
  })

  it("computes the bounding boxes in mm (100×50 rectangle, 40×40 circle)", () => {
    const [rect, circle] = parseAndDetect("sample-parts.dxf").parts
    expect(rect!.boundingBox.maxX - rect!.boundingBox.minX).toBeCloseTo(100)
    expect(rect!.boundingBox.maxY - rect!.boundingBox.minY).toBeCloseTo(50)
    expect(circle!.boundingBox.maxX - circle!.boundingBox.minX).toBeCloseTo(40)
    expect(circle!.boundingBox.maxY - circle!.boundingBox.minY).toBeCloseTo(40)
  })

  it("emits exactly one UNSUPPORTED_ENTITY warning for the LINE", () => {
    const { warnings } = parseAndDetect("sample-parts.dxf")
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatchObject({ code: "UNSUPPORTED_ENTITY", entityType: "LINE" })
  })

  it("renders a non-empty SVG path for every detected part", () => {
    for (const part of parseAndDetect("sample-parts.dxf").parts) {
      expect(polygonToSvgPath(part.polygon).startsWith("M")).toBe(true)
    }
  })
})

describe("parse fixtures — north-arrow-2.dxf (success, zero parts)", () => {
  it("parses successfully but detects no parts (all SPLINE → unsupported)", () => {
    const drawing = parseAndDetect("north-arrow-2.dxf")

    expect(drawing.parts).toHaveLength(0)
    expect(drawing.warnings.length).toBeGreaterThan(0)
    expect(drawing.warnings.every((w) => w.code === "UNSUPPORTED_ENTITY")).toBe(true)
    expect(drawing.warnings.some((w) => w.entityType === "SPLINE")).toBe(true)
  })

  it("is deterministic — parsing the same bytes twice yields an identical result", () => {
    const a = parseAndDetect("north-arrow-2.dxf")
    const b = parseAndDetect("north-arrow-2.dxf")
    expect(JSON.stringify(b)).toEqual(JSON.stringify(a))
  })
})
