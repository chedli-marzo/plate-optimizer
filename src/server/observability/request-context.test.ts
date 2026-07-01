import { describe, expect, it } from "vitest"

import { getRequestId, runWithRequestId } from "./request-context"

describe("request context", () => {
  it("is undefined outside a request scope (no throw)", () => {
    expect(getRequestId()).toBeUndefined()
  })

  it("returns the id set for the scope", () => {
    const seen = runWithRequestId("req-abc", () => getRequestId())
    expect(seen).toBe("req-abc")
  })

  it("does not leak the id after the scope ends", () => {
    runWithRequestId("req-1", () => getRequestId())
    expect(getRequestId()).toBeUndefined()
  })

  it("nests — inner scope overrides, outer restores", () => {
    runWithRequestId("outer", () => {
      expect(getRequestId()).toBe("outer")
      runWithRequestId("inner", () => {
        expect(getRequestId()).toBe("inner")
      })
      expect(getRequestId()).toBe("outer")
    })
  })
})
