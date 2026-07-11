import { describe, expect, it } from "vitest"

import { DEFAULT_NESTING_PARAMETERS } from "@/modules/nesting/constants/default-nesting-parameters"
import type { NestingInput } from "@/modules/nesting/domain/nesting-plan"

import { polygonNestingStrategy } from "./polygon-nesting-strategy"

describe("polygonNestingStrategy (deferred stub)", () => {
  it("throws — ACCURATE nesting is not implemented in the MVP", () => {
    const input: NestingInput = {
      parts: [],
      parameters: DEFAULT_NESTING_PARAMETERS,
      sheet: { width: 100, height: 100 },
      algorithmVersion: "accurate-v0",
    }
    expect(() => polygonNestingStrategy.pack(input)).toThrow(/not implemented/)
  })
})
