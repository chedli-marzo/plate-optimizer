import type { ReactNode } from "react"
import { redirect } from "next/navigation"

import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { getServerSession } from "@/server/auth/session"

/**
 * Auth route-group layout (FT-010 · R5). Server-side guard: an already-authenticated
 * user has no business on register/login, so redirect them away. The dashboard target
 * lands in R8/FT-020; for now `/`.
 */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession()
  if (session) redirect(AUTH_ROUTES.home)

  return <main className="flex min-h-svh items-center justify-center p-4">{children}</main>
}
