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

describe("authValidators.forgotPassword", () => {
  it("validates and normalizes the email", () => {
    const parsed = authValidators.forgotPassword.parse({ email: " User@Example.com " })
    expect(parsed.email).toBe("user@example.com")
  })

  it("rejects an invalid email", () => {
    expect(authValidators.forgotPassword.safeParse({ email: "nope" }).success).toBe(false)
  })
})

describe("authValidators.resetPassword", () => {
  const pw = "correct horse battery"

  it("accepts matching valid passwords", () => {
    expect(
      authValidators.resetPassword.safeParse({ password: pw, confirmPassword: pw }).success,
    ).toBe(true)
  })

  it("rejects mismatched passwords on confirmPassword", () => {
    const result = authValidators.resetPassword.safeParse({
      password: pw,
      confirmPassword: "different one entirely",
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === "confirmPassword")).toBe(true)
    }
  })

  it("rejects a sub-policy password even when both match", () => {
    expect(
      authValidators.resetPassword.safeParse({ password: "short", confirmPassword: "short" })
        .success,
    ).toBe(false)
  })
})

describe("authValidators.changePassword", () => {
  const current = "old horse battery staple"
  const next = "new correct battery horse"

  it("accepts a valid change (current present, new policy-compliant, confirm matches)", () => {
    expect(
      authValidators.changePassword.safeParse({
        currentPassword: current,
        newPassword: next,
        confirmPassword: next,
      }).success,
    ).toBe(true)
  })

  it("rejects a missing current password", () => {
    expect(
      authValidators.changePassword.safeParse({
        currentPassword: "",
        newPassword: next,
        confirmPassword: next,
      }).success,
    ).toBe(false)
  })

  it("rejects a mismatched confirmation on confirmPassword", () => {
    const result = authValidators.changePassword.safeParse({
      currentPassword: current,
      newPassword: next,
      confirmPassword: "something else entirely",
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === "confirmPassword")).toBe(true)
    }
  })

  it("rejects a new password identical to the current one, flagged on newPassword", () => {
    const result = authValidators.changePassword.safeParse({
      currentPassword: current,
      newPassword: current,
      confirmPassword: current,
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === "newPassword")).toBe(true)
    }
  })

  it("rejects a sub-policy new password", () => {
    expect(
      authValidators.changePassword.safeParse({
        currentPassword: current,
        newPassword: "short",
        confirmPassword: "short",
      }).success,
    ).toBe(false)
  })
})

describe("authValidators.changeEmail", () => {
  const schema = authValidators.changeEmail("user@example.com")

  it("accepts a valid, different (normalized) email", () => {
    const parsed = schema.safeParse({ newEmail: " New@Example.com " })
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data.newEmail).toBe("new@example.com")
  })

  it("rejects the current email even in a different case/whitespace form", () => {
    const result = schema.safeParse({ newEmail: " USER@example.com " })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === "newEmail")).toBe(true)
    }
  })

  it("rejects an invalid email", () => {
    expect(schema.safeParse({ newEmail: "not-an-email" }).success).toBe(false)
  })
})
