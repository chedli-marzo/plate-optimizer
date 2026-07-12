import { describe, expect, it } from "vitest"

import type { Polygon } from "@/shared/utils/geometry"
import { polygonToSvgPath } from "./polygon-to-svg-path"

describe("polygonToSvgPath", () => {
  it("serializes a ring as M…L…Z with a trailing closepath", () => {
    const square: Polygon = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
    ]
    expect(polygonToSvgPath(square)).toBe("M0 0L100 0L100 50Z")
  })

  it("rounds coordinates to 3 decimals (no float tails)", () => {
    const p: Polygon = [
      { x: 0.1 + 0.2, y: 0 },
      { x: 1, y: 1 },
    ]
    expect(polygonToSvgPath(p)).toBe("M0.3 0L1 1Z")
  })

  it("emits coordinates untouched — no Y-flip (orientation is the component's concern)", () => {
    const p: Polygon = [
      { x: 0, y: 0 },
      { x: 10, y: 20 },
    ]
    expect(polygonToSvgPath(p)).toBe("M0 0L10 20Z")
  })

  it("returns an empty string for an empty polygon", () => {
    expect(polygonToSvgPath([])).toBe("")
  })
})
