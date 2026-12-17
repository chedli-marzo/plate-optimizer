// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

// Echo translation keys (assert wiring, not copy) and pin the current path.
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/projects/abc123" }))

import { Sidebar } from "./sidebar"

/**
 * FT-090 redesign. The sidebar renders every enabled nav item as a link and marks the one matching the
 * current route with `aria-current="page"` (a nested project route keeps "Projects" active). Reports is a
 * real route since Phase 2 — a link like the others, active only on its own subtree.
 */
afterEach(cleanup)

describe("Sidebar", () => {
  it("marks the active section with aria-current and renders every item as a link", () => {
    render(<Sidebar />)

    // Projects is active on a nested project route.
    const current = screen.getByText("projects").closest("[aria-current]")
    expect(current?.getAttribute("aria-current")).toBe("page")

    // Dashboard is a link but not current on this route.
    const dashboard = screen.getByText("dashboard").closest("a")
    expect(dashboard).not.toBeNull()
    expect(dashboard?.getAttribute("aria-current")).toBeNull()

    // Reports is now a real link (not current on a projects route).
    const reports = screen.getByText("reports").closest("a")
    expect(reports).not.toBeNull()
    expect(reports?.getAttribute("aria-current")).toBeNull()
  })
})
