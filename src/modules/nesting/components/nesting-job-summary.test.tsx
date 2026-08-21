// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"
import type { NestingJobSummaryView } from "../nesting-job-summary"
import { NestingJobSummary } from "./nesting-job-summary"

afterEach(cleanup)

const renderSummary = (job: NestingJobSummaryView | null, estimatedCost?: number | null) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <NestingJobSummary job={job} estimatedCost={estimatedCost} />
    </NextIntlClientProvider>,
  )

const doneJob: NestingJobSummaryView = {
  id: "job_1",
  status: "DONE",
  utilization: 0.25,
  wastePercent: 75,
  sheetsRequired: 2,
  estimatedWeight: 1.5,
  error: null,
  createdAt: new Date("2026-07-11T10:00:00.000Z"),
}

describe("NestingJobSummary", () => {
  it("renders the empty state when there is no job", () => {
    renderSummary(null)
    expect(screen.getByText("This project hasn't been nested yet.")).toBeTruthy()
  })

  it("renders the DONE metrics (utilization as percent, weight in kg) + derived cost, no cost hint", () => {
    renderSummary(doneJob, 100)
    expect(screen.getByText("Completed")).toBeTruthy()
    expect(screen.getByText("2")).toBeTruthy() // sheets
    expect(screen.getByText("25%")).toBeTruthy() // utilization
    expect(screen.getByText("75%")).toBeTruthy() // waste
    expect(screen.getByText("1.5 kg")).toBeTruthy() // weight
    expect(screen.getByText("100")).toBeTruthy() // derived cost prop
    expect(screen.queryByText(/Set a price per sheet/)).toBeNull() // priced ⇒ no nudge
  })

  it("shows 'Not computed' + a price-setting nudge when the derived cost is null", () => {
    renderSummary(doneJob, null)
    expect(screen.getByText("Not computed")).toBeTruthy()
    expect(screen.getByText(/Set a price per sheet or per kg in Sheet settings/)).toBeTruthy()
  })

  it("renders the localized reason for a FAILED job (no metrics)", () => {
    renderSummary({
      ...doneJob,
      status: "FAILED",
      utilization: null,
      wastePercent: null,
      sheetsRequired: null,
      estimatedWeight: null,
      error: "PART_TOO_LARGE",
    })
    expect(screen.getByText("Failed")).toBeTruthy()
    expect(screen.getByRole("alert").textContent).toContain(
      "A part is larger than the usable sheet.",
    )
  })
})
