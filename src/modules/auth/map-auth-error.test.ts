import { describe, expect, it } from "vitest"

import { mapAuthError } from "./map-auth-error"

/**
 * Unit tests for the single status-aware auth error mapper (FT-010 · R5 + R10).
 * A 429 rate-limit rejection carries **no** `code`, so it must be matched by status.
 */
describe("mapAuthError", () => {
  it("maps a 429 to the rate-limit key regardless of code", () => {
    expect(mapAuthError({ status: 429 })).toBe("errors.tooManyRequests")
    // Status wins even if some code is also present.
    expect(mapAuthError({ status: 429, code: "USER_NOT_FOUND" })).toBe("errors.tooManyRequests")
  })

  it("maps a known code to its key when the status is not 429", () => {
    expect(mapAuthError({ status: 400, code: "INVALID_EMAIL_OR_PASSWORD" })).toBe(
      "errors.invalidCredentials",
    )
    expect(mapAuthError({ code: "USER_ALREADY_EXISTS" })).toBe("errors.emailExists")
    // Non-enumerating: unknown email and wrong password share one key.
    expect(mapAuthError({ code: "USER_NOT_FOUND" })).toBe("errors.invalidCredentials")
  })

  it("falls back to generic for unknown, absent, or null input", () => {
    expect(mapAuthError({ code: "SOMETHING_NEW" })).toBe("errors.generic")
    expect(mapAuthError({})).toBe("errors.generic")
    expect(mapAuthError(null)).toBe("errors.generic")
    expect(mapAuthError(undefined)).toBe("errors.generic")
  })
})
