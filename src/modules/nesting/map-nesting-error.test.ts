import { describe, expect, it } from "vitest"

import { nestingErrorPresentation } from "./map-nesting-error"
import type { NestingErrorCode } from "./services/nesting.service"

/** Every {@link NestingErrorCode} has a `{ status, key }`; NOT_FOUND stays non-enumerating (404). */
describe("nestingErrorPresentation", () => {
  const codes: NestingErrorCode[] = [
    "NOT_FOUND",
    "NOT_READY",
    "MIXED_MATERIAL_THICKNESS",
    "PART_TOO_LARGE",
    "TOO_COMPLEX",
    "QUOTA_EXCEEDED",
    "INTERNAL",
  ]

  it("maps every code to a status + i18n key", () => {
    for (const code of codes) {
      expect(nestingErrorPresentation[code].status).toBeTypeOf("number")
      expect(nestingErrorPresentation[code].key).toMatch(/^errors\./)
    }
  })

  it("uses the documented status codes", () => {
    expect(nestingErrorPresentation.NOT_FOUND.status).toBe(404)
    expect(nestingErrorPresentation.NOT_READY.status).toBe(409)
    expect(nestingErrorPresentation.MIXED_MATERIAL_THICKNESS.status).toBe(422)
    expect(nestingErrorPresentation.PART_TOO_LARGE.status).toBe(422)
    expect(nestingErrorPresentation.TOO_COMPLEX.status).toBe(413)
    expect(nestingErrorPresentation.INTERNAL.status).toBe(500)
  })
})
