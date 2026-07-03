import { describe, expect, it } from "vitest"

import { toSafeInternalPath } from "./safe-redirect"

describe("toSafeInternalPath", () => {
  it("accepts plain internal paths, preserving query and hash", () => {
    expect(toSafeInternalPath("/dashboard")).toBe("/dashboard")
    expect(toSafeInternalPath("/a/b?x=1#tab")).toBe("/a/b?x=1#tab")
    expect(toSafeInternalPath("/dashboard/settings")).toBe("/dashboard/settings")
    expect(toSafeInternalPath("  /dashboard  ")).toBe("/dashboard")
  })

  it("rejects absolute URLs and schemes", () => {
    expect(toSafeInternalPath("https://evil.com")).toBeNull()
    expect(toSafeInternalPath("http:evil")).toBeNull()
    expect(toSafeInternalPath("javascript:alert(1)")).toBeNull()
    expect(toSafeInternalPath("data:text/html,x")).toBeNull()
  })

  it("rejects protocol-relative and backslash tricks", () => {
    expect(toSafeInternalPath("//evil.com")).toBeNull()
    expect(toSafeInternalPath("/\\evil.com")).toBeNull()
    expect(toSafeInternalPath("\\\\evil")).toBeNull()
    expect(toSafeInternalPath("/a\\b")).toBeNull()
  })

  it("decodes once and rejects encoded slash/backslash payloads", () => {
    // Leading real slash + encoded slash → decodes to protocol-relative `//`.
    expect(toSafeInternalPath("/%2Fevil.com")).toBeNull()
    // Encoded backslash (Windows-style trick).
    expect(toSafeInternalPath("/%5Cevil")).toBeNull()
    // A fully-encoded `//evil.com` never had a leading real slash → rejected up front.
    expect(toSafeInternalPath("%2F%2Fevil.com")).toBeNull()
    // Malformed percent-encoding.
    expect(toSafeInternalPath("/%")).toBeNull()
  })

  it("rejects traversal segments rather than normalizing them", () => {
    expect(toSafeInternalPath("/dashboard/../login")).toBeNull()
    expect(toSafeInternalPath("/./dashboard")).toBeNull()
    expect(toSafeInternalPath("/a/%2e%2e/b")).toBeNull()
  })

  it("rejects control characters", () => {
    expect(toSafeInternalPath("/a\nb")).toBeNull()
    expect(toSafeInternalPath("/a%00b")).toBeNull()
  })

  it("rejects paths that loop back into the (auth) group", () => {
    expect(toSafeInternalPath("/login")).toBeNull()
    expect(toSafeInternalPath("/register")).toBeNull()
    expect(toSafeInternalPath("/reset-password?token=x")).toBeNull()
    expect(toSafeInternalPath("/login/anything")).toBeNull()
  })

  it("rejects empty and non-string input", () => {
    expect(toSafeInternalPath("")).toBeNull()
    expect(toSafeInternalPath("   ")).toBeNull()
    expect(toSafeInternalPath(null)).toBeNull()
    expect(toSafeInternalPath(undefined)).toBeNull()
    expect(toSafeInternalPath(42)).toBeNull()
    expect(toSafeInternalPath("relative/path")).toBeNull()
  })
})
