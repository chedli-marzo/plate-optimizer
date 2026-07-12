// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

import { polygonToSvgPath } from "../svg/polygon-to-svg-path"
import { PartPreview } from "./part-preview"

/**
 * FT-040 · R6 · C2. `PartPreview` turns a polygon + bbox into an `<svg>`: the `d` is the R3 helper's
 * output verbatim, the `viewBox` is Y-flipped (geometry Y-up → SVG Y-down), and a degenerate input
 * renders a placeholder rather than a broken `viewBox`.
 */
const polygon = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 5 },
]
const bbox = { minX: 0, minY: 0, maxX: 10, maxY: 5 }

afterEach(cleanup)

describe("PartPreview", () => {
  it("renders the R3 path and a Y-flipped viewBox", () => {
    const { container } = render(<PartPreview polygon={polygon} boundingBox={bbox} label="part" />)

    const svg = container.querySelector("svg")
    expect(svg).not.toBeNull()

    const path = container.querySelector("path")
    expect(path?.getAttribute("d")).toBe(polygonToSvgPath(polygon))

    // Y-flip lives on the group; the viewBox minY is derived from -maxY (never NaN).
    expect(container.querySelector("g")?.getAttribute("transform")).toBe("scale(1,-1)")
    const viewBox = svg?.getAttribute("viewBox") ?? ""
    expect(viewBox).not.toContain("NaN")
    expect(viewBox).toBe("-0.5 -5.5 11 6")
  })

  it("exposes the accessible label", () => {
    render(<PartPreview polygon={polygon} boundingBox={bbox} label="10 × 5 mm" />)
    expect(screen.getByRole("img", { name: "10 × 5 mm" })).toBeTruthy()
  })

  it("renders a placeholder for an empty polygon (no broken viewBox)", () => {
    const { container } = render(<PartPreview polygon={[]} boundingBox={bbox} label="empty" />)
    expect(container.querySelector("svg")).toBeNull()
    expect(container.innerHTML).not.toContain("NaN")
    expect(screen.getByRole("img", { name: "empty" }).textContent).toBe("—")
  })

  it("renders a placeholder for a zero-area bounding box", () => {
    const { container } = render(
      <PartPreview
        polygon={polygon}
        boundingBox={{ minX: 0, minY: 0, maxX: 0, maxY: 0 }}
        label="flat"
      />,
    )
    expect(container.querySelector("svg")).toBeNull()
    expect(screen.getByRole("img", { name: "flat" })).toBeTruthy()
  })
})
