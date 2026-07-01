import { afterEach, describe, expect, it, vi } from "vitest"

import type { Logger } from "./logger-types"

/**
 * Load a fresh logger with a given NODE_ENV. The logger reads `isDevelopment` at
 * import time, so we stub the env and reset the module registry before importing.
 */
const loadLogger = async (nodeEnv: "development" | "production"): Promise<Logger> => {
  vi.stubEnv("NODE_ENV", nodeEnv)
  vi.resetModules()
  const mod = await import("./logger")
  return mod.logger
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe("base logger (production / JSON)", () => {
  it("emits a structured JSON record with level, time, msg and fields", async () => {
    const logger = await loadLogger("production")
    const spy = vi.spyOn(console, "info").mockImplementation(() => {})

    logger.info("hello", { projectId: "p1", count: 2 })

    const record = JSON.parse(spy.mock.calls[0]?.[0] as string)
    expect(record).toMatchObject({
      level: "info",
      msg: "hello",
      projectId: "p1",
      count: 2,
    })
    expect(typeof record.time).toBe("string")
  })

  it("redacts secret fields", async () => {
    const logger = await loadLogger("production")
    const spy = vi.spyOn(console, "info").mockImplementation(() => {})

    logger.info("x", { password: "hunter2", nested: { token: "t", ok: 1 } })

    const record = JSON.parse(spy.mock.calls[0]?.[0] as string)
    expect(record.password).toBe("[REDACTED]")
    expect(record.nested).toEqual({ token: "[REDACTED]", ok: 1 })
  })

  it("serializes an Error onto err and into msg", async () => {
    const logger = await loadLogger("production")
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})

    logger.error(new Error("boom"))

    const record = JSON.parse(spy.mock.calls[0]?.[0] as string)
    expect(record.msg).toContain("boom")
    expect(record.err).toMatchObject({ name: "Error", message: "boom" })
  })

  it("merges child-bound fields with call-site fields", async () => {
    const logger = await loadLogger("production")
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {})

    logger.child({ module: "nesting" }).warn("slow", { ms: 10 })

    const record = JSON.parse(spy.mock.calls[0]?.[0] as string)
    expect(record).toMatchObject({ module: "nesting", ms: 10, level: "warn" })
  })

  it("suppresses debug in production", async () => {
    const logger = await loadLogger("production")
    const spy = vi.spyOn(console, "debug").mockImplementation(() => {})

    logger.debug("nope")

    expect(spy).not.toHaveBeenCalled()
  })
})

describe("base logger (development)", () => {
  it("emits debug in development", async () => {
    const logger = await loadLogger("development")
    const spy = vi.spyOn(console, "debug").mockImplementation(() => {})

    logger.debug("yes")

    expect(spy).toHaveBeenCalledOnce()
  })
})
