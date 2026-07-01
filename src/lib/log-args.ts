import type { LogFields } from "./logger-types"

/**
 * Shared log-argument parser (FT-000 · R8, ADR-013).
 *
 * Both loggers accept the R6-style `(...args)`: a message string, an `Error`, and/or a
 * fields object, mixed freely. This turns them into a normalized `{ msg, fields, err }`
 * — the single parsing implementation. Redaction is applied later (the base logger
 * redacts on emit; the server Pino logger redacts via `formatters.log`).
 */
export interface ParsedLog {
  msg: string
  fields: LogFields
  err?: LogFields
}

const serializeError = (error: Error): LogFields => ({
  name: error.name,
  message: error.message,
  stack: error.stack,
})

export const parseLogArgs = (args: readonly unknown[], bound: LogFields = {}): ParsedLog => {
  const msgParts: string[] = []
  let fields: LogFields = { ...bound }
  let err: LogFields | undefined

  for (const arg of args) {
    if (typeof arg === "string") msgParts.push(arg)
    else if (arg instanceof Error) {
      err = serializeError(arg)
      msgParts.push(arg.message)
    } else if (arg !== null && typeof arg === "object") {
      fields = { ...fields, ...(arg as LogFields) }
    } else {
      msgParts.push(String(arg))
    }
  }

  return { msg: msgParts.join(" "), fields, err }
}
