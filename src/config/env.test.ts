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

  it("defaults to the fs storage driver when STORAGE_DRIVER is unset (FT-030 · R2)", async () => {
    vi.resetModules()

    const { env } = await import("./env")
    expect(env.STORAGE_DRIVER).toBe("fs")
    expect(env.LOCAL_STORAGE_DIR).toBe(".storage/objects")
  })

  it("requires the R2_* vars when STORAGE_DRIVER=r2 (FT-030 · R2)", async () => {
    vi.stubEnv("STORAGE_DRIVER", "r2")
    vi.resetModules()

    await expect(import("./env")).rejects.toThrow(/R2_ENDPOINT/)
  })

  it("accepts STORAGE_DRIVER=r2 when all R2_* vars are present (FT-030 · R2)", async () => {
    vi.stubEnv("STORAGE_DRIVER", "r2")
    vi.stubEnv("R2_ENDPOINT", "https://acc.r2.cloudflarestorage.com")
    vi.stubEnv("R2_ACCESS_KEY_ID", "key")
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret")
    vi.stubEnv("R2_BUCKET", "bucket")
    vi.resetModules()

    const { env } = await import("./env")
    expect(env.STORAGE_DRIVER).toBe("r2")
    expect(env.R2_BUCKET).toBe("bucket")
  })

  it("defaults the upload limits when unset (FT-030 · R3)", async () => {
    vi.resetModules()

    const { env } = await import("./env")
    expect(env.MAX_UPLOAD_BYTES).toBe(26_214_400)
    expect(env.MAX_UPLOAD_FILES).toBe(20)
  })

  it("coerces upload limits from strings (FT-030 · R3)", async () => {
    vi.stubEnv("MAX_UPLOAD_FILES", "5")
    vi.stubEnv("MAX_UPLOAD_BYTES", "1048576")
    vi.resetModules()

    const { env } = await import("./env")
    expect(env.MAX_UPLOAD_FILES).toBe(5)
    expect(env.MAX_UPLOAD_BYTES).toBe(1_048_576)
  })

  it("rejects a non-positive or non-integer upload limit (FT-030 · R3)", async () => {
    vi.stubEnv("MAX_UPLOAD_FILES", "0")
    vi.resetModules()
    await expect(import("./env")).rejects.toThrow(/MAX_UPLOAD_FILES/)

    vi.unstubAllEnvs()
    vi.stubEnv("MAX_UPLOAD_BYTES", "1.5")
    vi.resetModules()
    await expect(import("./env")).rejects.toThrow(/MAX_UPLOAD_BYTES/)
  })
})
