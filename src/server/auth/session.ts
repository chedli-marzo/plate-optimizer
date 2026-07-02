import "server-only"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { auth } from "@/server/auth/auth"

/**
 * Server-only session helpers (FT-010 · R3).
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

export async function requireUser(): Promise<NonNullable<ServerSession>["user"]> {
  const session = await getServerSession()
  if (!session) redirect("/login")
  return session.user
}
