import { describe, expect, it } from "vitest"

import { isNavItemActive, NAV_ITEMS } from "./nav-items"

/**
 * FT-090 redesign. Active-state logic for the sidebar: exact items (Dashboard) match only their own
 * path so they don't light up on nested routes; non-exact items (Projects, Reports) match their subtree
 * so a nested page keeps the parent item highlighted. (Reports shipped as a real route in Phase 2.)
 */
const byKey = (key: string) => NAV_ITEMS.find((i) => i.labelKey === key)!

describe("isNavItemActive", () => {
  it("marks Dashboard active only on its exact path", () => {
    const dashboard = byKey("dashboard")
    expect(isNavItemActive(dashboard, "/dashboard")).toBe(true)
    expect(isNavItemActive(dashboard, "/dashboard/projects")).toBe(false)
  })

  it("marks Projects active on its path and any nested route", () => {
    const projects = byKey("projects")
    expect(isNavItemActive(projects, "/dashboard/projects")).toBe(true)
    expect(isNavItemActive(projects, "/dashboard/projects/abc123")).toBe(true)
    expect(isNavItemActive(projects, "/dashboard")).toBe(false)
  })

  it("marks Reports active on its path and any nested route", () => {
    const reports = byKey("reports")
    expect(reports.disabled).toBeUndefined()
    expect(isNavItemActive(reports, "/dashboard/reports")).toBe(true)
    expect(isNavItemActive(reports, "/dashboard/reports/abc123")).toBe(true)
    expect(isNavItemActive(reports, "/dashboard")).toBe(false)
  })
})
