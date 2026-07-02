import { afterEach, describe, expect, it, vi } from "vitest"

/**
 * `env.ts` validates `process.env` at import time. Each case stubs the env and resets
 * the module registry so a fresh import re-runs validation. `vi.stubEnv` auto-restores
 * after each test (no cross-test pollution).
 */
afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe("server env validation", () => {
  it("parses a valid environment", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db")
    vi.resetModules()

    const { env } = await import("./env")
    expect(env.DATABASE_URL).toBe("postgresql://u:p@localhost:5432/db")
  })

  it("throws a descriptive error when a required var is missing", async () => {
    vi.stubEnv("DATABASE_URL", "")
    vi.resetModules()

    await expect(import("./env")).rejects.toThrow(/DATABASE_URL/)
  })

  it("requires BETTER_AUTH_SECRET (FT-010)", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "")
    vi.resetModules()

    await expect(import("./env")).rejects.toThrow(/BETTER_AUTH_SECRET/)
  })

  it("requires RESEND_API_KEY (FT-010 · R4)", async () => {
    vi.stubEnv("RESEND_API_KEY", "")
    vi.resetModules()

    await expect(import("./env")).rejects.toThrow(/RESEND_API_KEY/)
  })

  it("requires EMAIL_FROM to be a valid email (FT-010 · R4)", async () => {
    vi.stubEnv("EMAIL_FROM", "not-an-email")
    vi.resetModules()

    await expect(import("./env")).rejects.toThrow(/EMAIL_FROM/)
  })
})
