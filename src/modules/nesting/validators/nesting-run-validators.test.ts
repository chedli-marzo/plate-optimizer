import { describe, expect, it } from "vitest"

import { jobIdSchema, runNestingSchema } from "./nesting-run-validators"

const CUID = "clh1234567890abcdefghijkl"

describe("runNestingSchema", () => {
  it("accepts a cuid projectId, defaults mode to FAST, and strips extra fields", () => {
    const parsed = runNestingSchema.safeParse({ projectId: CUID, userId: "spoofed", parts: [] })
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data).toEqual({ projectId: CUID, mode: "FAST" })
  })

  it("accepts an explicit ACCURATE mode (FT-170) and rejects an unknown mode", () => {
    const accurate = runNestingSchema.safeParse({ projectId: CUID, mode: "ACCURATE" })
    expect(accurate.success).toBe(true)
    if (accurate.success) expect(accurate.data.mode).toBe("ACCURATE")
    expect(runNestingSchema.safeParse({ projectId: CUID, mode: "MAGIC" }).success).toBe(false)
  })

  it("rejects a missing/empty/malformed projectId", () => {
    expect(runNestingSchema.safeParse({}).success).toBe(false)
    expect(runNestingSchema.safeParse({ projectId: "" }).success).toBe(false)
    expect(runNestingSchema.safeParse({ projectId: "not a cuid" }).success).toBe(false)
  })
})

describe("jobIdSchema", () => {
  it("accepts a cuid id", () => {
    expect(jobIdSchema.safeParse({ id: CUID }).success).toBe(true)
  })

  it("rejects a malformed id", () => {
    expect(jobIdSchema.safeParse({ id: "123" }).success).toBe(false)
  })
})
