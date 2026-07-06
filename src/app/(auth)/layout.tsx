import type { ReactNode } from "react"
import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { AUTH_QUERY, AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { toSafeInternalPath } from "@/modules/auth/safe-redirect"
import { getServerSession } from "@/server/auth/session"

/**
 * Auth route-group layout (FT-010 · R5, extended in R8). Server-side guard: an
 * already-authenticated user has no business on register/login, so redirect them away — to a
 * validated `?next` when present, otherwise the dashboard.
 *
 * Layouts don't receive `searchParams`, so `next` is read from the `x-pathname` header set by
 * `proxy.ts` (untrusted — re-validated via `toSafeInternalPath`).
 */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession()
  if (session) {
    const search = (await headers()).get("x-pathname")?.split("?")[1] ?? ""
    const next = toSafeInternalPath(new URLSearchParams(search).get(AUTH_QUERY.next))
    redirect(next ?? AUTH_ROUTES.dashboard)
  }

  return <main className="flex min-h-svh items-center justify-center p-4">{children}</main>
}
