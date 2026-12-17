// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"
import type { FormatCandidate } from "../domain/run-snapshot"
import { FormatComparison } from "./format-comparison"

afterEach(cleanup)

const renderComparison = (candidates: readonly FormatCandidate[] | undefined) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <FormatComparison candidates={candidates} />
    </NextIntlClientProvider>,
  )

const winner: FormatCandidate = {
  sheetStockId: "stk_win",
  label: "Small sheet",
  width: 1000,
  height: 2000,
  sheets: 3,
  utilization: 0.812,
  cost: 24,
}
const runnerUp: FormatCandidate = {
  sheetStockId: "stk_big",
  label: "Large sheet",
  width: 1500,
  height: 3000,
  sheets: 4,
  utilization: 0.61,
  cost: null,
}

describe("FormatComparison", () => {
  it("renders nothing when fewer than two formats competed", () => {
    const { container } = renderComparison([winner])
    expect(container.firstChild).toBeNull()
  })

  it("renders nothing (no crash) for a pre-FT-160 job with no candidates", () => {
    const { container } = renderComparison(undefined)
    expect(container.firstChild).toBeNull()
  })

  it("lists every candidate with sheets, utilization and cost", () => {
    renderComparison([winner, runnerUp])
    expect(screen.getByText("Sheet format comparison")).toBeTruthy()
    expect(screen.getByText("Small sheet")).toBeTruthy()
    expect(screen.getByText("Large sheet")).toBeTruthy()
    expect(screen.getByText("1,000 × 2,000 mm")).toBeTruthy()
    expect(screen.getByText("81.2%")).toBeTruthy()
    expect(screen.getByText("24")).toBeTruthy()
  })

  it("badges the first candidate as the chosen format", () => {
    renderComparison([winner, runnerUp])
    const chosenRow = screen.getByText("Small sheet").closest("tr")
    expect(chosenRow).not.toBeNull()
    expect(within(chosenRow as HTMLElement).getByText("Chosen")).toBeTruthy()
    const otherRow = screen.getByText("Large sheet").closest("tr")
    expect(within(otherRow as HTMLElement).queryByText("Chosen")).toBeNull()
  })

  it("shows a dash for an unpriced format's cost", () => {
    renderComparison([winner, runnerUp])
    const otherRow = screen.getByText("Large sheet").closest("tr")
    expect(within(otherRow as HTMLElement).getByText("—")).toBeTruthy()
  })
})
