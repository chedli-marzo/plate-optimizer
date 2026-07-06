"use client"

import { useState } from "react"
import { Loader2, LogOut } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { signOut } from "@/lib/auth-client"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"

/**
 * Sign-out control (FT-010 · R5).
 *
 * Awaits `signOut()` before navigating. On success: `router.refresh()` then
 * `router.replace("/login")`. On failure the session may still be valid, so we **stay
 * put** (never claim "signed out") and surface a retryable toast. Pending state disables
 * the button and ignores repeat clicks.
 */
export function LogoutButton() {
  const t = useTranslations("auth")
  const router = useRouter()
  const [pending, setPending] = useState(false)

  const onClick = async () => {
    if (pending) return
    setPending(true)
    try {
      const { error } = await signOut()
      if (error) {
        toast.error(t("errors.logoutFailed"))
        setPending(false)
        return
      }
      router.refresh()
      router.replace(AUTH_ROUTES.login)
    } catch {
      toast.error(t("errors.logoutFailed"))
      setPending(false)
    }
  }

  return (
    <Button variant="outline" onClick={onClick} disabled={pending} aria-busy={pending}>
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <LogOut aria-hidden />}
      {t("actions.logout")}
    </Button>
  )
}
