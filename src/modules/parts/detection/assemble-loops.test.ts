import { describe, expect, it } from "vitest"

import { signedArea } from "./geometry-ops"
import { assembleLoops, type OpenSegment } from "./assemble-loops"

const OPTS = { loopTolerance: 0.01 }

/** A straight segment as an OpenSegment (two-point chain). */
const line = (handle: string, x1: number, y1: number, x2: number, y2: number): OpenSegment => ({
  handle,
  points: [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ],
})

/** Four lines tracing a square (corner → corner), sharing endpoints. */
const square = (o = 0, tag = ""): OpenSegment[] => [
  line(`${tag}1`, o + 0, o + 0, o + 10, o + 0),
  line(`${tag}2`, o + 10, o + 0, o + 10, o + 10),
  line(`${tag}3`, o + 10, o + 10, o + 0, o + 10),
  line(`${tag}4`, o + 0, o + 10, o + 0, o + 0),
]

describe("assembleLoops", () => {
  it("stitches four LINEs into one CCW STITCHED part with full provenance", () => {
    const { parts, warnings } = assembleLoops(square(), OPTS)
    expect(warnings).toEqual([])
    expect(parts).toHaveLength(1)
    const [p] = parts
    expect(p!.sourceEntityType).toBe("STITCHED")
    expect(signedArea(p!.polygon)).toBeGreaterThan(0)
    expect(p!.boundingBox).toEqual({ minX: 0, minY: 0, maxX: 10, maxY: 10 })
    // Provenance: every contributing handle, sorted; the primary handle is their min.
    expect(p!.sourceEntityHandles).toEqual(["1", "2", "3", "4"])
    expect(p!.sourceEntityHandle).toBe("1")
  })

  it("stitches two disjoint squares into two separate parts", () => {
    const { parts } = assembleLoops([...square(0, "a"), ...square(100, "b")], OPTS)
    expect(parts).toHaveLength(2)
  })

  it("normalizes a clockwise loop to CCW", () => {
    // Same square, edges listed in reverse (CW) orientation.
    const cw = [
      line("1", 0, 0, 0, 10),
      line("2", 0, 10, 10, 10),
      line("3", 10, 10, 10, 0),
      line("4", 10, 0, 0, 0),
    ]
    const { parts } = assembleLoops(cw, OPTS)
    expect(parts).toHaveLength(1)
    expect(signedArea(parts[0]!.polygon)).toBeGreaterThan(0)
  })

  it("closes a sub-tolerance endpoint gap (0.005 mm < 0.01 mm)", () => {
    const withGap = [
      line("1", 0, 0, 10, 0),
      line("2", 10, 0, 10, 10),
      line("3", 10, 10, 0, 10),
      line("4", 0, 10, 0, 0.005), // ends 0.005 mm short of the start
    ]
    expect(assembleLoops(withGap, OPTS).parts).toHaveLength(1)
  })

  it("does NOT close a super-tolerance gap — leaves OPEN_LOOP, no part", () => {
    const withGap = [
      line("1", 0, 0, 10, 0),
      line("2", 10, 0, 10, 10),
      line("3", 10, 10, 0, 10),
      line("4", 0, 10, 0, 0.5), // 0.5 mm gap ≫ tolerance
    ]
    const { parts, warnings } = assembleLoops(withGap, OPTS)
    expect(parts).toEqual([])
    expect(warnings.every((w) => w.code === "OPEN_LOOP")).toBe(true)
    expect(warnings.length).toBeGreaterThan(0)
  })

  it("flags a junction where > 2 segments meet as AMBIGUOUS_JUNCTION, never guessing", () => {
    const spur = [...square(), line("9", 0, 0, 0, -5)] // extra edge at corner (0,0) → degree 3
    const { parts, warnings } = assembleLoops(spur, OPTS)
    expect(parts).toEqual([])
    expect(warnings.some((w) => w.code === "AMBIGUOUS_JUNCTION")).toBe(true)
  })

  it("rejects a self-intersecting (bowtie) ring as DEGENERATE", () => {
    // A→B→C→D→A where edges B-C and D-A cross at (5,5); all four corners stay degree 2.
    const bowtie = [
      line("1", 0, 0, 10, 0), // A→B
      line("2", 10, 0, 0, 10), // B→C
      line("3", 0, 10, 10, 10), // C→D
      line("4", 10, 10, 0, 0), // D→A
    ]
    const { parts, warnings } = assembleLoops(bowtie, OPTS)
    expect(parts).toEqual([])
    expect(warnings).toEqual([{ code: "DEGENERATE", handle: "1" }])
  })

  it("classifies a ring inside another as INNER_LOOP_UNSUPPORTED; the outer ring is the part", () => {
    const big = [
      line("o1", 0, 0, 30, 0),
      line("o2", 30, 0, 30, 30),
      line("o3", 30, 30, 0, 30),
      line("o4", 0, 30, 0, 0),
    ]
    const inner = square(10, "i") // 10..20, fully inside the 0..30 outer
    const { parts, warnings } = assembleLoops([...big, ...inner], OPTS)
    expect(parts).toHaveLength(1)
    expect(parts[0]!.boundingBox).toEqual({ minX: 0, minY: 0, maxX: 30, maxY: 30 })
    expect(warnings).toEqual([{ code: "INNER_LOOP_UNSUPPORTED", handle: "i1" }])
  })

  it("returns an empty result for no segments (a success, not a failure)", () => {
    expect(assembleLoops([], OPTS)).toEqual({ parts: [], warnings: [] })
  })

  it("keeps two endpoints in the same grid cell but > tolerance apart as distinct nodes", () => {
    // Both endpoints fall in grid cell (0,0) at tol=0.01, but their diagonal distance ≈ 0.0113 > tol,
    // so a naive bucket-equality would wrongly merge them; Euclidean distance keeps them apart.
    const a = line("1", 0.001, 0.001, 5, 5)
    const b = line("2", 0.009, 0.009, 5, 5) // shares far end (5,5), near ends must NOT merge
    const { parts, warnings } = assembleLoops([a, b], OPTS)
    // Near ends distinct ⇒ (0.001,0.001) and (0.009,0.009) are degree-1 ⇒ open, never a part.
    expect(parts).toEqual([])
    expect(warnings.every((w) => w.code === "OPEN_LOOP")).toBe(true)
  })
})
