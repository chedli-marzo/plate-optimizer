import { isDevelopment } from "@/config/env.client"

import { parseLogArgs } from "./log-args"
import type { Logger, LogFields, LogLevel } from "./logger-types"
import { redact } from "./secret-keys"

/**
 * Client + Edge base logger (FT-000 · R8, ADR-013).
 *
 * Dependency-free and runtime-agnostic (browser, Edge middleware, and the base
 * concept on the server). Structured records with secret redaction; pretty output in
 * development, single-line JSON in production. Node server code uses the Pino-backed
 * logger in `src/server/observability/logger.ts` instead — same `Logger` interface.
 *
 * Keeps the R6 seam: `logger.error(err)` / `logger.info("msg", { fields })` all work.
 */

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
}

// Suppress `debug` in production; everything else always emits.
const MIN_LEVEL = isDevelopment ? LEVEL_ORDER.debug : LEVEL_ORDER.info

interface LogRecord extends LogFields {
  level: LogLevel
  time: string
  msg: string
}

const emit = (level: LogLevel, record: LogRecord): void => {
  const line = isDevelopment ? prettyLine(record) : JSON.stringify(record)
  if (level === "error") console.error(line)
  else if (level === "warn") console.warn(line)
  else if (level === "debug") console.debug(line)
  else console.info(line)
}

const prettyLine = (record: LogRecord): string => {
  const { level, time, msg, ...rest } = record
  const head = `${time} ${level.toUpperCase().padEnd(5)} ${msg}`.trimEnd()
  return Object.keys(rest).length > 0 ? `${head} ${JSON.stringify(rest)}` : head
}

const createLogger = (bound: LogFields = {}): Logger => {
  const write = (level: LogLevel, args: readonly unknown[]): void => {
    if (LEVEL_ORDER[level] < MIN_LEVEL) return

    const { msg, fields, err } = parseLogArgs(args, bound)
    const record: LogRecord = {
      level,
      time: new Date().toISOString(),
      msg,
      ...(redact(fields) as LogFields),
      ...(err ? { err: redact(err) } : {}),
    }
    emit(level, record)
  }

  return {
    debug: (...args) => write("debug", args),
    info: (...args) => write("info", args),
    warn: (...args) => write("warn", args),
    error: (...args) => write("error", args),
    child: (fields) => createLogger({ ...bound, ...fields }),
  }
}

export const logger: Logger = createLogger()
