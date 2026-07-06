"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"

import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"

/**
 * Transient "email verified" banner (FT-010 · R7). Rendered once when the login page has
 * `?verified`; on mount it strips the query (`router.replace`) so a refresh or bookmark
 * doesn't keep showing it. Informational only — never affects auth state.
 */
export function VerifiedBanner() {
  const t = useTranslations("auth")
  const router = useRouter()

  useEffect(() => {
    router.replace(AUTH_ROUTES.login)
  }, [router])

  return (
    <p
      role="status"
      className="border-primary/20 bg-primary/10 text-primary mb-4 rounded-md border p-3 text-center text-sm"
    >
      {t("login.verifiedBanner")}
    </p>
  )
}
