import { AUTH_ROUTES } from "./constants/auth-routes"

/**
 * Redirect-target validator (FT-010 · R8) — the single gate for every post-auth redirect
 * (`?next` on login, the `x-pathname` header behind the dashboard guard).
 *
 * **Every redirect target is treated as untrusted input regardless of its source.** The
 * function accepts *only* a same-origin absolute path and returns it unchanged; anything that
 * could escape the origin (absolute URLs, protocol-relative `//`, backslash tricks, schemes,
 * encoded payloads) or loop back into the `(auth)` group returns `null`. Callers fall back to
 * a fixed internal default (`AUTH_ROUTES.dashboard`) — never to attacker-controlled input.
 *
 * Query string and fragment are preserved (they never leave the origin). Traversal segments
 * (`.` / `..`) are rejected rather than normalized, so the result is unambiguous.
 */

/** Auth-group paths a `next` must never point at (would bounce a just-signed-in user back). */
const AUTH_GROUP_PATHS: readonly string[] = [
  AUTH_ROUTES.login,
  AUTH_ROUTES.register,
  AUTH_ROUTES.forgotPassword,
  AUTH_ROUTES.resetPassword,
  AUTH_ROUTES.verifyEmail,
]

// Control characters (NUL..US, DEL) — reject to block header/response splitting.
const CONTROL_CHARS = /[\x00-\x1f\x7f]/

function isAuthGroupPath(pathname: string): boolean {
  return AUTH_GROUP_PATHS.some((route) => pathname === route || pathname.startsWith(`${route}/`))
}

export function toSafeInternalPath(value: unknown): string | null {
  if (typeof value !== "string") return null

  const raw = value.trim()
  if (raw.length === 0) return null

  // Must be an absolute internal path — a single leading slash, never `//` or `/\`.
  if (!raw.startsWith("/")) return null

  // Decode once so encoded payloads (%2F -> `/`, %5C -> `\`, %2E -> `.`) are inspected in the
  // clear. A malformed sequence (bare `%`) throws — reject it.
  let decoded: string
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    return null
  }

  // Re-check the structural rules against the decoded form, defeating encoded variants of
  // protocol-relative (`//`, `/\`) and backslash tricks.
  if (!decoded.startsWith("/")) return null
  if (decoded.startsWith("//") || decoded.startsWith("/\\")) return null
  if (decoded.includes("\\")) return null
  if (CONTROL_CHARS.test(decoded)) return null

  // Validate only the path portion for traversal + auth-group membership; keep query/hash.
  const pathname = decoded.split(/[?#]/, 1)[0] ?? decoded

  // Reject any `.`/`..` segment rather than collapsing it (unambiguous).
  if (pathname.split("/").some((segment) => segment === "." || segment === "..")) return null

  if (isAuthGroupPath(pathname)) return null

  return decoded
}
