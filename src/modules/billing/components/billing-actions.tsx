"use client"

import { useState } from "react"
import { ExternalLink, Loader2, Sparkles } from "lucide-react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
// Leaf import (client-safe): the barrel re-exports the `server-only` billing services.
import type { PlanTier } from "@/modules/billing/config/plans"

/**
 * Billing action buttons (FT-100). Client island: it invokes the injected Server Actions
 * (`startCheckoutAction` / `openBillingPortalAction` — passed as props so this module component never
 * imports the app layer / DI, ADR-012), then redirects the browser to the returned Stripe-hosted URL.
 * On failure it stays put and surfaces a toast (the `billing` namespace) — never a half-done redirect.
 */
type ActionResult = { ok: true; url: string } | { ok: false; error: string }

export function BillingActions({
  plan,
  canManage,
  checkoutAction,
  portalAction,
}: {
  plan: PlanTier
  canManage: boolean
  checkoutAction: () => Promise<ActionResult>
  portalAction: () => Promise<ActionResult>
}) {
  const t = useTranslations("billing")
  const [pending, setPending] = useState<"checkout" | "portal" | null>(null)

  const run = async (kind: "checkout" | "portal", action: () => Promise<ActionResult>) => {
    if (pending) return
    setPending(kind)
    try {
      const result = await action()
      if (!result.ok) {
        toast.error(t(result.error))
        setPending(null)
        return
      }
      // Full-page navigation to Stripe (hosted Checkout / Portal).
      window.location.assign(result.url)
    } catch {
      toast.error(t("errors.generic"))
      setPending(null)
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {plan !== "PRO" && (
        <Button onClick={() => run("checkout", checkoutAction)} disabled={pending !== null}>
          {pending === "checkout" ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <Sparkles aria-hidden />
          )}
          {t("upgrade")}
        </Button>
      )}
      {canManage && (
        <Button
          variant="outline"
          onClick={() => run("portal", portalAction)}
          disabled={pending !== null}
        >
          {pending === "portal" ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <ExternalLink aria-hidden />
          )}
          {t("manage")}
        </Button>
      )}
    </div>
  )
}
