import "server-only"

import pino, { type DestinationStream, type Logger as PinoLogger } from "pino"
import pretty from "pino-pretty"

import { isDevelopment } from "@/config/env.client"
import { parseLogArgs } from "@/lib/log-args"
import type { Logger, LogFields } from "@/lib/logger-types"
import { redact } from "@/lib/secret-keys"

import { getRequestId } from "./request-context"

/**
 * Server logger (FT-000 · R8, ADR-013) — Node only.
 *
 * Wraps Pino (levels, serializers, performance, transport ecosystem) behind the
 * shared `Logger` interface, so server call sites match client/edge ones. Secret
 * redaction reuses the single `redact()` via `formatters.log` (Pino's native `redact`
 * only matches shallow paths). Dev uses a synchronous pretty destination — never a
 * `transport` worker, which breaks under Next's server bundling.
 */
const options = {
  level: isDevelopment ? "debug" : "info",
  // Stamp every record with the active request id (undefined outside a request).
  mixin: () => {
    const requestId = getRequestId()
    return requestId ? { requestId } : {}
  },
  formatters: {
    log: (object: Record<string, unknown>) => redact(object) as Record<string, unknown>,
  },
} as const

const emit = (
  pinoLogger: PinoLogger,
  level: "debug" | "info" | "warn" | "error",
  args: readonly unknown[],
): void => {
  const { msg, fields, err } = parseLogArgs(args)
  const merged: LogFields = err ? { ...fields, err } : fields
  pinoLogger[level](merged, msg)
}

const wrap = (pinoLogger: PinoLogger): Logger => ({
  debug: (...args) => emit(pinoLogger, "debug", args),
  info: (...args) => emit(pinoLogger, "info", args),
  warn: (...args) => emit(pinoLogger, "warn", args),
  error: (...args) => emit(pinoLogger, "error", args),
  child: (fields) => wrap(pinoLogger.child(fields)),
})

/**
 * Build a server logger. `destination` is a testability seam: when omitted, dev uses
 * the synchronous pino-pretty destination and prod writes JSON to stdout; tests pass
 * an in-memory stream to assert on the emitted records.
 */
export const createServerLogger = (destination?: DestinationStream): Logger =>
  wrap(pino(options, destination ?? (isDevelopment ? pretty({ sync: true }) : undefined)))

export const logger: Logger = createServerLogger()
