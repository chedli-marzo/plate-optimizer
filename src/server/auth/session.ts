import "server-only"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { AUTH_QUERY, AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { toSafeInternalPath } from "@/modules/auth/safe-redirect"
import { auth } from "@/server/auth/auth"

/**
 * Server-only session helpers (FT-010 · R3, extended in R8).
 *
 * For Server Components, Server Actions, and Route Handlers **only** — never a shared or
 * client module. Route protection is always server-side, never in `proxy.ts`
 * (CVE-2025-29927).
 *
 * `getServerSession` is a pure lookup (session or `null`); `requireUser` is the canonical
 * guard that redirects to `/login` when unauthenticated. Auth-infrastructure errors are
 * **never** swallowed — a throw means "auth is broken", `null` means "no session".
 */

/** The value returned by Better Auth's server session read (session or `null`). */
export type ServerSession = Awaited<ReturnType<typeof auth.api.getSession>>

export async function getServerSession(): Promise<ServerSession> {
  return auth.api.getSession({ headers: await headers() })
}

/**
 * Require an authenticated session or redirect to `/login`.
 *
 * Returns the **full** session (not just `user`), so callers that need the session record
 * (`session.session.id`, `expiresAt`, …) don't re-query — destructure `{ user }` for the
 * common case. When `options.next` is a **valid internal path** it is preserved as
 * `/login?next=…` so the user returns after signing in; an invalid/external `next` is dropped
 * (defense in depth — `next` is re-validated here regardless of upstream validation).
 */
export async function requireUser(options?: {
  next?: string | null
}): Promise<NonNullable<ServerSession>> {
  const session = await getServerSession()
  if (!session) {
    const safeNext = toSafeInternalPath(options?.next)
    const target = safeNext
      ? `${AUTH_ROUTES.login}?${AUTH_QUERY.next}=${encodeURIComponent(safeNext)}`
      : AUTH_ROUTES.login
    redirect(target)
  }
  return session
}
