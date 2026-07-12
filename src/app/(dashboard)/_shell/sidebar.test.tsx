// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

// Echo translation keys (assert wiring, not copy) and pin the current path.
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/projects/abc123" }))

import { Sidebar } from "./sidebar"

/**
 * FT-090 redesign. The sidebar renders every enabled nav item as a link and marks the one matching the
 * current route with `aria-current="page"` (a nested project route keeps "Projects" active). The
 * disabled Reports item is a non-link and never current.
 */
afterEach(cleanup)

describe("Sidebar", () => {
  it("marks the active section with aria-current and leaves disabled items as non-links", () => {
    render(<Sidebar />)

    // Projects is active on a nested project route.
    const current = screen.getByText("projects").closest("[aria-current]")
    expect(current?.getAttribute("aria-current")).toBe("page")

    // Dashboard is a link but not current on this route.
    const dashboard = screen.getByText("dashboard").closest("a")
    expect(dashboard).not.toBeNull()
    expect(dashboard?.getAttribute("aria-current")).toBeNull()

    // Reports is disabled — rendered, but not a link.
    const reports = screen.getByText("reports")
    expect(reports.closest("a")).toBeNull()
  })
})
