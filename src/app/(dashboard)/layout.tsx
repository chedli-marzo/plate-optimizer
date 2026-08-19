import type { ReactNode } from "react"
import { headers } from "next/headers"

import { requireUser } from "@/server/auth/session"

import { DashboardShell } from "./_shell/dashboard-shell"

/**
 * Dashboard route-group guard + app shell (FT-010 · R8, shell FT-090). `requireUser` is the **sole**
 * auth gate for `(dashboard)` routes: it reads the session server-side and redirects unauthenticated
 * visitors to `/login`, preserving the intended path as a validated `?next`. Never enforced in
 * `proxy.ts` (CVE-2025-29927).
 *
 * The intended path comes from the `x-pathname` header (set by `proxy.ts`) — untrusted input that
 * `requireUser` re-validates via `toSafeInternalPath`, so a spoofed header can only ever yield a safe
 * internal fallback.
 *
 * The session user (name/email/image only) is passed into the client {@link DashboardShell}, which
 * renders the sidebar/header chrome around the still-server-rendered `children`.
 */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const next = (await headers()).get("x-pathname")
  const { user } = await requireUser({ next })

  return (
    <DashboardShell user={{ name: user.name, email: user.email, image: user.image }}>
      {children}
    </DashboardShell>
  )
}
