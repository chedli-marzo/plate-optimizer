/**
 * Shared logging contract (FT-000 · R8, ADR-013).
 *
 * Both loggers implement this so call sites are runtime-agnostic:
 * - `src/lib/logger.ts` — client + Edge + base (dependency-free).
 * - `src/server/observability/logger.ts` — Node only, Pino-backed.
 *
 * The `(...args: unknown[])` signatures preserve the R6 seam so existing callers
 * (`error.tsx`, `global-error.tsx`, `/api/health`) are untouched. Args may be a
 * message string, an `Error`, and/or a fields object — mixed freely.
 */
export type LogLevel = "debug" | "info" | "warn" | "error"

export type LogFields = Record<string, unknown>

export interface Logger {
  debug(...args: unknown[]): void
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
  /** Return a logger with `fields` bound onto every subsequent record. */
  child(fields: LogFields): Logger
}
