// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

import { SheetLayoutViewer } from "./sheet-layout-viewer"

afterEach(cleanup)

const LABELS = {
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  reset: "Reset view",
  sheetTablist: "Sheets",
}

const renderViewer = (count: number) =>
  render(
    <SheetLayoutViewer
      sheets={Array.from({ length: count }, (_, i) => ({ index: i, label: `Sheet ${i + 1}` }))}
      renderedSheets={Array.from({ length: count }, (_, i) => (
        <span key={i}>sheet-{i}</span>
      ))}
      labels={LABELS}
    />,
  )

const transformDiv = (container: HTMLElement) =>
  container.querySelector<HTMLElement>(".origin-top-left")!

describe("SheetLayoutViewer", () => {
  it("starts at 100% (scale 1, no pan)", () => {
    const { container } = renderViewer(1)
    expect(transformDiv(container).style.transform).toBe("translate(0px, 0px) scale(1)")
    expect(screen.getByText("100%")).toBeTruthy()
  })

  it("zoom-in button raises the scale; reset restores it", () => {
    const { container } = renderViewer(1)
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }))
    expect(transformDiv(container).style.transform).toContain("scale(1.2)")
    fireEvent.click(screen.getByRole("button", { name: "Reset view" }))
    expect(transformDiv(container).style.transform).toBe("translate(0px, 0px) scale(1)")
  })

  it("zoom-out button lowers the scale", () => {
    const { container } = renderViewer(1)
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }))
    expect(transformDiv(container).style.transform).toContain("scale(0.8333")
  })

  it("wheel up zooms in", () => {
    const { container } = renderViewer(1)
    fireEvent.wheel(screen.getByRole("group"), { deltaY: -100 })
    expect(transformDiv(container).style.transform).toContain("scale(1.2)")
  })

  it("pointer drag pans", () => {
    const { container } = renderViewer(1)
    const group = screen.getByRole("group")
    fireEvent.pointerDown(group, { clientX: 0, clientY: 0, pointerId: 1 })
    fireEvent.pointerMove(group, { clientX: 50, clientY: 30, pointerId: 1 })
    fireEvent.pointerUp(group, { pointerId: 1 })
    expect(transformDiv(container).style.transform).toContain("translate(50px, 30px)")
  })

  it("keyboard: + zooms, 0 resets", () => {
    const { container } = renderViewer(1)
    const group = screen.getByRole("group")
    fireEvent.keyDown(group, { key: "+" })
    expect(transformDiv(container).style.transform).toContain("scale(1.2)")
    fireEvent.keyDown(group, { key: "0" })
    expect(transformDiv(container).style.transform).toBe("translate(0px, 0px) scale(1)")
  })

  it("single sheet: no tablist", () => {
    renderViewer(1)
    expect(screen.queryByRole("tablist")).toBeNull()
  })

  it("multi-sheet: tablist switches the visible sheet + resets the viewport", () => {
    const { container } = renderViewer(2)
    expect(screen.getByRole("tablist", { name: "Sheets" })).toBeTruthy()

    // zoom first so we can prove the reset on tab switch
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }))
    expect(transformDiv(container).style.transform).toContain("scale(1.2)")

    fireEvent.click(screen.getByRole("tab", { name: "Sheet 2" }))
    const wrappers = transformDiv(container).children
    expect(wrappers[0]!.className).toContain("hidden")
    expect(wrappers[1]!.className).toContain("block")
    expect(transformDiv(container).style.transform).toBe("translate(0px, 0px) scale(1)")
    expect(screen.getByRole("tab", { name: "Sheet 2" }).getAttribute("aria-selected")).toBe("true")
  })
})
