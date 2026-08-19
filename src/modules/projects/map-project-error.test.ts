import { describe, expect, it } from "vitest"

import type { ProjectErrorCode } from "./services/project.service"
import { projectErrorPresentation } from "./map-project-error"

/**
 * Unit tests for {@link projectErrorPresentation} (FT-020 · R4). `CODE_PRESENCE` is a
 * compile-time drift guard: a new `ProjectErrorCode` breaks this file until it is both
 * listed here and given a presentation entry.
 */
const CODE_PRESENCE: Record<ProjectErrorCode, true> = {
  NOT_FOUND: true,
  INVALID_CURSOR: true,
  INVALID_TRANSITION: true,
  INVALID_LIFECYCLE: true,
  CONFLICT: true,
  QUOTA_EXCEEDED: true,
  INTERNAL: true,
}
const ALL_CODES = Object.keys(CODE_PRESENCE) as ProjectErrorCode[]

describe("projectErrorPresentation", () => {
  it("has a status + projects.errors.* key for every ProjectErrorCode", () => {
    for (const code of ALL_CODES) {
      const p = projectErrorPresentation[code]
      expect(typeof p.status).toBe("number")
      expect(p.key.startsWith("errors.")).toBe(true)
    }
  })

  it("maps the documented HTTP statuses", () => {
    expect(projectErrorPresentation.NOT_FOUND.status).toBe(404)
    expect(projectErrorPresentation.INVALID_CURSOR.status).toBe(400)
    expect(projectErrorPresentation.INVALID_TRANSITION.status).toBe(409)
    expect(projectErrorPresentation.INVALID_LIFECYCLE.status).toBe(409)
    expect(projectErrorPresentation.CONFLICT.status).toBe(409)
    expect(projectErrorPresentation.INTERNAL.status).toBe(500)
  })
})
