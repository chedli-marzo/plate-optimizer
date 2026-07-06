import type { ReactNode } from "react"
import { headers } from "next/headers"

import { requireUser } from "@/server/auth/session"

/**
 * Dashboard route-group guard (FT-010 · R8). The **sole** auth gate for `(dashboard)` routes:
 * `requireUser` reads the session server-side and redirects unauthenticated visitors to
 * `/login`, preserving the intended path as a validated `?next`. Never enforced in `proxy.ts`
 * (CVE-2025-29927).
 *
 * The intended path comes from the `x-pathname` header (set by `proxy.ts`) — untrusted input
 * that `requireUser` re-validates via `toSafeInternalPath`, so a spoofed header can only ever
 * yield a safe internal fallback.
 */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const next = (await headers()).get("x-pathname")
  await requireUser({ next })

  return <>{children}</>
}
