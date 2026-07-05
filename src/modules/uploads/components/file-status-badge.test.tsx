// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render } from "@testing-library/react"

// Isomorphic component: stub the translator to echo keys (asserts label wiring, not copy).
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))

import { FileStatusBadge } from "./file-status-badge"
import { fileStatusPresentation } from "../file-status-presentation"
import type { FileStatus } from "@/server/db"

afterEach(cleanup)

const statuses = Object.keys(fileStatusPresentation) as FileStatus[]

describe("FileStatusBadge", () => {
  it.each(statuses)("renders the label key and variant for %s", (status) => {
    const { container } = render(<FileStatusBadge status={status} />)
    const badge = container.querySelector('[data-slot="badge"]')

    expect(badge?.textContent).toBe(fileStatusPresentation[status].labelKey)
    expect(badge?.getAttribute("data-variant")).toBe(fileStatusPresentation[status].variant)
  })
})
