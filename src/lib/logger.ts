type LogFn = (...args: unknown[]) => void

interface Logger {
  error: LogFn
  warn: LogFn
  info: LogFn
}

/**
 * Logger seam (FT-000 · R6).
 *
 * A thin, typed wrapper over `console` so callers depend on a stable interface
 * rather than `console.*` directly. R8 (Logging) replaces the implementation with
 * structured logging — request-ID correlation and secret redaction — behind this
 * same interface, with no changes required at any call site.
 */
export const logger: Logger = {
  error: console.error,
  warn: console.warn,
  info: console.info,
}
