import { describe, expect, it } from "vitest"

import type { ProjectStatus } from "@/server/db"

import { statusPresentation } from "./status-presentation"

/**
 * Unit tests for {@link statusPresentation} (FT-020 · R5). `STATUS_PRESENCE` is a
 * compile-time drift guard: a new `ProjectStatus` breaks this file until it is listed here
 * and given a presentation entry.
 */
const STATUS_PRESENCE: Record<ProjectStatus, true> = {
  DRAFT: true,
  FILES_UPLOADED: true,
  PARTS_READY: true,
  NESTED: true,
  REPORT_READY: true,
}
const ALL_STATUSES = Object.keys(STATUS_PRESENCE) as ProjectStatus[]

describe("statusPresentation", () => {
  it("covers every ProjectStatus with a projects.status.* labelKey + a variant", () => {
    for (const status of ALL_STATUSES) {
      const presentation = statusPresentation[status]
      expect(presentation.labelKey.startsWith("status.")).toBe(true)
      expect(presentation.variant).toBeTruthy()
    }
  })
})
