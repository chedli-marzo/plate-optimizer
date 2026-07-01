import { describe, expect, it } from "vitest"

import { redact } from "./secret-keys"

describe("redact", () => {
  it("redacts secret-keyed fields (case-insensitive)", () => {
    expect(redact({ password: "x", Token: "y", ok: 1 })).toEqual({
      password: "[REDACTED]",
      Token: "[REDACTED]",
      ok: 1,
    })
  })

  it("redacts nested secrets and preserves non-secret fields", () => {
    expect(redact({ user: "alice", nested: { authorization: "Bearer z", ok: true } })).toEqual({
      user: "alice",
      nested: { authorization: "[REDACTED]", ok: true },
    })
  })

  it("redacts inside arrays", () => {
    expect(redact([{ secret: "s" }, { ok: 1 }])).toEqual([{ secret: "[REDACTED]" }, { ok: 1 }])
  })

  it("does not mutate the input", () => {
    const input = { password: "keepme" }
    redact(input)
    expect(input.password).toBe("keepme")
  })

  it("passes non-plain values through unchanged", () => {
    const error = new Error("boom")
    expect(redact(error)).toBe(error)
    expect(redact("plain")).toBe("plain")
    expect(redact(42)).toBe(42)
    expect(redact(null)).toBeNull()
  })

  it("stops recursing past the depth cap", () => {
    // 8 levels deep — beyond MAX_DEPTH (6); should not throw and returns a value.
    let deep: Record<string, unknown> = { password: "x" }
    for (let i = 0; i < 8; i += 1) deep = { child: deep }
    expect(() => redact(deep)).not.toThrow()
  })
})
