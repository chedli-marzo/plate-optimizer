import { describe, expect, it } from "vitest"

import { authValidators } from "./auth-validators"
import { normalizeEmail } from "./normalize-email"

const validRegister = {
  email: "user@example.com",
  password: "correct horse battery",
  name: "Ada Lovelace",
}

describe("normalizeEmail", () => {
  it("collapses whitespace/case/unicode variants to one canonical form", () => {
    expect(normalizeEmail(" John@X.com ")).toBe("john@x.com")
    expect(normalizeEmail("JOHN@X.COM")).toBe("john@x.com")
    expect(normalizeEmail("john@x.com")).toBe("john@x.com")
    // NFKC folds compatibility characters (e.g. fullwidth) to their canonical form.
    expect(normalizeEmail("ａＤＭＩＮ@x.com")).toBe("admin@x.com")
  })
})

describe("authValidators.register", () => {
  it("accepts valid input and normalizes the email", () => {
    const parsed = authValidators.register.parse({ ...validRegister, email: " User@Example.com " })
    expect(parsed.email).toBe("user@example.com")
  })

  it("rejects an invalid email", () => {
    expect(
      authValidators.register.safeParse({ ...validRegister, email: "not-an-email" }).success,
    ).toBe(false)
  })

  it("rejects a password shorter than 12", () => {
    expect(authValidators.register.safeParse({ ...validRegister, password: "short" }).success).toBe(
      false,
    )
  })

  it("rejects a password longer than 128", () => {
    expect(
      authValidators.register.safeParse({ ...validRegister, password: "a".repeat(129) }).success,
    ).toBe(false)
  })

  it("preserves password whitespace (never trims)", () => {
    const pw = "  spaced password  "
    const parsed = authValidators.register.parse({ ...validRegister, password: pw })
    expect(parsed.password).toBe(pw)
  })

  it("requires a name and trims it", () => {
    expect(authValidators.register.safeParse({ ...validRegister, name: "   " }).success).toBe(false)
    expect(authValidators.register.parse({ ...validRegister, name: "  Ada  " }).name).toBe("Ada")
    expect(
      authValidators.register.safeParse({ ...validRegister, name: "a".repeat(101) }).success,
    ).toBe(false)
  })
})

describe("authValidators.login", () => {
  it("accepts any non-empty password (policy is enforced at registration)", () => {
    expect(authValidators.login.safeParse({ email: "u@x.com", password: "x" }).success).toBe(true)
  })

  it("rejects an empty password", () => {
    expect(authValidators.login.safeParse({ email: "u@x.com", password: "" }).success).toBe(false)
  })
})
