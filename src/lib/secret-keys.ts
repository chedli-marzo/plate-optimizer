/**
 * Secret redaction (FT-000 · R8, ADR-013).
 *
 * The single redaction implementation shared by both loggers — the client/edge base
 * logger uses it directly, and the server Pino logger runs it via `formatters.log`
 * (Pino's native `redact` only matches shallow paths, which would let nested secrets
 * leak). Client-safe: no dependencies, no Node built-ins.
 */

/** Case-insensitive substring deny-list — a key containing any of these is redacted. */
export const SECRET_KEYS: readonly string[] = [
  "password",
  "token",
  "secret",
  "apikey",
  "authorization",
  "cookie",
  "connectionstring",
  "databaseurl",
  "better_auth_secret",
]

const REDACTED = "[REDACTED]"
const MAX_DEPTH = 6

const isSecretKey = (key: string): boolean => {
  const lower = key.toLowerCase()
  return SECRET_KEYS.some((secret) => lower.includes(secret))
}

/**
 * Return a redacted deep clone of `value` — any secret-keyed field becomes
 * `[REDACTED]`. Never mutates the input; depth-capped against pathological objects.
 * Non-plain values (strings, numbers, `Error`, etc.) pass through unchanged.
 */
export const redact = (value: unknown, depth = 0): unknown => {
  if (depth > MAX_DEPTH || value === null || typeof value !== "object") {
    return value
  }

  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1))
  }

  // Leave non-plain objects (Error, Date, etc.) untouched except at the field level.
  if (value instanceof Error || value instanceof Date) {
    return value
  }

  const result: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    result[key] = isSecretKey(key) ? REDACTED : redact(val, depth + 1)
  }
  return result
}
