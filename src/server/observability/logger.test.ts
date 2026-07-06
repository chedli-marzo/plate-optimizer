import { Writable } from "node:stream"

import { describe, expect, it } from "vitest"

import { createServerLogger } from "./logger"
import { runWithRequestId } from "./request-context"

/** A server logger writing JSON records into an in-memory buffer for assertions. */
const makeCapturingLogger = () => {
  const lines: string[] = []
  const destination = new Writable({
    write(chunk, _enc, cb) {
      lines.push(chunk.toString())
      cb()
    },
  })
  return { logger: createServerLogger(destination), lines }
}

describe("server logger", () => {
  it("stamps records with the active requestId", () => {
    const { logger, lines } = makeCapturingLogger()

    runWithRequestId("req-xyz", () => logger.info("hello", { a: 1 }))

    const record = JSON.parse(lines[0] as string)
    expect(record).toMatchObject({ requestId: "req-xyz", msg: "hello", a: 1 })
  })

  it("omits requestId outside a request context", () => {
    const { logger, lines } = makeCapturingLogger()

    logger.info("standalone")

    const record = JSON.parse(lines[0] as string)
    expect(record.requestId).toBeUndefined()
  })

  it("redacts secrets via the shared redactor", () => {
    const { logger, lines } = makeCapturingLogger()

    logger.info("x", { password: "hunter2" })

    const record = JSON.parse(lines[0] as string)
    expect(record.password).toBe("[REDACTED]")
  })
})
