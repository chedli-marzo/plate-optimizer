// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

import type { SheetLayoutView } from "@/shared/reporting/sheet-layout"
import { SheetLayout } from "./sheet-layout"
import { SIMPLE_LAYOUT } from "./__fixtures__/simple-job"

afterEach(cleanup)

const sheet = (parts: SheetLayoutView["parts"]): SheetLayoutView => ({
  index: 0,
  utilization: 0.3,
  parts,
})

const rect = (w: number, h: number) => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
]

describe("SheetLayout", () => {
  it("renders the sheet rect + one path per placed part", () => {
    const { container } = render(
      <SheetLayout
        sheet={sheet([
          { partId: "a", polygon: rect(100, 50) },
          { partId: "b", polygon: rect(20, 20) },
        ])}
        sheetWidth={1000}
        sheetHeight={500}
        edgeMargin={10}
        label="Sheet 1"
      />,
    )
    expect(screen.getByRole("img", { name: "Sheet 1" })).toBeTruthy()
    expect(container.querySelectorAll("path")).toHaveLength(2)
    expect(container.querySelectorAll("rect").length).toBeGreaterThanOrEqual(1) // sheet + margin guide
  })

  it("derives the viewBox from the sheet dimensions", () => {
    const { container } = render(
      <SheetLayout
        sheet={sheet([])}
        sheetWidth={1000}
        sheetHeight={500}
        edgeMargin={0}
        label="s"
      />,
    )
    const svg = container.querySelector("svg")!
    // pad = max(1000,500)*0.02 = 20 → "-20 -520 1040 540"
    expect(svg.getAttribute("viewBox")).toBe("-20 -520 1040 540")
  })

  it("bakes position into the path — parts carry NO transform attribute (presentation-attrs-only)", () => {
    const { container } = render(
      <SheetLayout
        sheet={sheet([{ partId: "a", polygon: rect(10, 10) }])}
        sheetWidth={100}
        sheetHeight={100}
        edgeMargin={0}
        label="s"
      />,
    )
    expect(container.querySelector("path")!.getAttribute("transform")).toBeNull()
  })

  it("skips a degenerate (empty-polygon) part rather than emitting an empty path", () => {
    const { container } = render(
      <SheetLayout
        sheet={sheet([
          { partId: "a", polygon: rect(10, 10) },
          { partId: "empty", polygon: [] },
        ])}
        sheetWidth={100}
        sheetHeight={100}
        edgeMargin={0}
        label="s"
      />,
    )
    expect(container.querySelectorAll("path")).toHaveLength(1)
  })

  it("renders a placeholder (not a broken viewBox) for a non-positive sheet", () => {
    const { container } = render(
      <SheetLayout sheet={sheet([])} sheetWidth={0} sheetHeight={500} edgeMargin={0} label="bad" />,
    )
    expect(container.querySelector("svg")).toBeNull()
    expect(screen.getByRole("img", { name: "bad" }).textContent).toBe("—")
  })

  it("golden: the simple-job layout serializes to a stable SVG", () => {
    const { container } = render(
      <SheetLayout
        sheet={SIMPLE_LAYOUT.sheets[0]!}
        sheetWidth={SIMPLE_LAYOUT.sheetWidth}
        sheetHeight={SIMPLE_LAYOUT.sheetHeight}
        edgeMargin={SIMPLE_LAYOUT.edgeMargin}
        label="Sheet 1"
      />,
    )
    expect(container.querySelector("svg")!.outerHTML).toMatchSnapshot()
  })
})
