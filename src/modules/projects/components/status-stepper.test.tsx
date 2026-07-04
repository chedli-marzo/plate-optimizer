// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render } from "@testing-library/react"

// Isomorphic component: stub the translator to echo keys (asserts label wiring, not copy).
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))

import { StatusStepper } from "./status-stepper"
import { STATUS_PRESENTATION, statusPresentation } from "../status-presentation"

/**
 * FT-020 · R6 · C1. The stepper is the read model of the workflow: for every `ProjectStatus`
 * exactly the states with `order <= current.order` are complete — the forward-only prefix.
 * Driven off `STATUS_PRESENTATION` so a new status is covered automatically.
 */
afterEach(cleanup)

describe("StatusStepper", () => {
  const statuses = STATUS_PRESENTATION.map((s) => s.status)

  it.each(statuses)("marks exactly the states ≤ current complete for %s", (status) => {
    const { container } = render(<StatusStepper status={status} />)
    const currentOrder = statusPresentation[status].order

    for (const step of STATUS_PRESENTATION) {
      const el = container.querySelector(`[data-status="${step.status}"]`)
      expect(el, `missing step ${step.status}`).not.toBeNull()
      expect(el?.getAttribute("data-complete")).toBe(String(step.order <= currentOrder))
    }
  })

  it("renders every status label from the projects.status.* keys", () => {
    const { container } = render(<StatusStepper status="DRAFT" />)
    for (const step of STATUS_PRESENTATION) {
      expect(container.textContent).toContain(step.labelKey)
    }
  })
})
