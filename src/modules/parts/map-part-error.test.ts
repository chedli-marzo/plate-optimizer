import { describe, expect, it } from "vitest"

import { partErrorPresentation } from "./map-part-error"
import type { PartErrorCode } from "./services/parse.service"

const ALL_CODES: PartErrorCode[] = [
  "NOT_FOUND",
  "ALREADY_PARSING",
  "PARSE_FAILED",
  "TOO_COMPLEX",
  "INVALID_FIELDS",
  "INTERNAL",
]

describe("partErrorPresentation", () => {
  it("has a presentation for every PartErrorCode", () => {
    for (const code of ALL_CODES) {
      expect(partErrorPresentation[code]).toBeDefined()
      expect(typeof partErrorPresentation[code].status).toBe("number")
      expect(typeof partErrorPresentation[code].key).toBe("string")
    }
  })

  it("maps the security-relevant status codes as designed", () => {
    expect(partErrorPresentation.NOT_FOUND.status).toBe(404)
    expect(partErrorPresentation.ALREADY_PARSING.status).toBe(409)
    expect(partErrorPresentation.PARSE_FAILED.status).toBe(422)
    expect(partErrorPresentation.TOO_COMPLEX.status).toBe(413)
    expect(partErrorPresentation.INVALID_FIELDS.status).toBe(400)
    expect(partErrorPresentation.INTERNAL.status).toBe(500)
  })

  it("never carries a cause (presentation is transport-safe)", () => {
    for (const code of ALL_CODES) {
      expect("cause" in partErrorPresentation[code]).toBe(false)
    }
  })
})
