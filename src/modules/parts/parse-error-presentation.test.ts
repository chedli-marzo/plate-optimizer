import { describe, expect, it } from "vitest"

import { parseErrorPresentation, type ParseErrorToken } from "./parse-error-presentation"

const ALL_TOKENS: ParseErrorToken[] = ["UNREADABLE", "TOO_COMPLEX", "PARSER_ERROR"]

describe("parseErrorPresentation", () => {
  it("has a presentation for every parse-error token", () => {
    for (const token of ALL_TOKENS) {
      expect(parseErrorPresentation[token]).toBeDefined()
      expect(typeof parseErrorPresentation[token].key).toBe("string")
    }
  })

  it("maps every token to a fully-qualified parts.parseError.* key", () => {
    for (const token of ALL_TOKENS) {
      expect(parseErrorPresentation[token].key).toMatch(/^parts\.parseError\./)
    }
  })
})
