import { describe, expect, it } from "vitest"

import type { ParseWarning } from "./domain/parsed-drawing"
import { warningPresentation } from "./warning-presentation"

const ALL_CODES: ParseWarning["code"][] = [
  "UNSUPPORTED_ENTITY",
  "OPEN_LOOP",
  "DEGENERATE",
  "SPLINE_UNSUPPORTED",
  "AMBIGUOUS_JUNCTION",
  "INNER_LOOP_UNSUPPORTED",
  "TOO_COMPLEX",
]

describe("warningPresentation", () => {
  it("has a presentation for every warning code", () => {
    for (const code of ALL_CODES) {
      expect(warningPresentation[code]).toBeDefined()
      expect(warningPresentation[code].key).toMatch(/^parts\.warning\./)
    }
  })
})
