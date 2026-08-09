import { Check } from "lucide-react"
import { getFormatter, getTranslations } from "next-intl/server"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PRO_PRICE, type PlanTier } from "@/modules/billing"
import { requireUser } from "@/server/auth/session"
import { billingService } from "@/server/di"
import { cn } from "@/lib/utils"

import { BillingActions } from "@/modules/billing/components/billing-actions"

import { openBillingPortalAction, startCheckoutAction } from "./actions"

/**
 * Plans & billing (FT-100). Server Component: reads the effective plan + period info from
 * `billingService.getSubscriptionView` (Stripe-mirrored state, never client state), shows the Free/Pro
 * comparison with the current tier marked, and renders the interactive upgrade/manage buttons
 * (`BillingActions`, a client leaf fed the Server Actions). A `?checkout=success|cancel` flash from the
 * Stripe redirect is surfaced as a banner. Access is guarded by the `(dashboard)` layout.
 */
export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>
}) {
  const { user } = await requireUser()
  const t = await getTranslations("billing")
  const format = await getFormatter()
  const { checkout } = await searchParams

  const viewResult = await billingService.getSubscriptionView(user.id)
  const view = viewResult.ok
    ? viewResult.value
    : {
        plan: "FREE" as PlanTier,
        status: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        hasCustomer: false,
      }

  const proPrice = format.number(PRO_PRICE.amount, {
    style: "currency",
    currency: PRO_PRICE.currency,
  })

  const plans: {
    tier: PlanTier
    name: string
    tagline: string
    price: string | null
    features: string[]
  }[] = [
    {
      tier: "FREE",
      name: t("free.name"),
      tagline: t("free.tagline"),
      price: null,
      features: [t("features.freeProjects"), t("features.freeRuns"), t("features.freeDxf")],
    },
    {
      tier: "PRO",
      name: t("pro.name"),
      tagline: t("pro.tagline"),
      price: proPrice,
      features: [
        t("features.proProjects"),
        t("features.proRuns"),
        t("features.proReports"),
        t("features.proPriority"),
      ],
    },
  ]

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 py-8 sm:px-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>

      {checkout === "success" && (
        <p
          role="status"
          className="rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success"
        >
          {t("checkout.success")}
        </p>
      )}
      {checkout === "cancel" && (
        <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm text-muted-foreground">
          {t("checkout.canceled")}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {plans.map((p) => {
          const isCurrent = view.plan === p.tier
          return (
            <Card key={p.tier} className={cn("gap-4 px-5", isCurrent && "ring-2 ring-primary")}>
              <CardHeader className="gap-1 px-0">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-lg">{p.name}</CardTitle>
                  {isCurrent && (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {t("current")}
                    </span>
                  )}
                </div>
                <CardDescription>{p.tagline}</CardDescription>
                <p className="pt-1 text-2xl font-semibold tracking-tight">
                  {p.price ?? t("free.name")}
                  {p.price && (
                    <span className="text-sm font-normal text-muted-foreground">
                      {" "}
                      {t("perMonth")}
                    </span>
                  )}
                </p>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 px-0">
                <ul className="flex flex-col gap-2">
                  {p.features.map((feature) => (
                    <li key={feature} className="flex items-center gap-2 text-sm">
                      <Check className="size-4 shrink-0 text-success" aria-hidden />
                      {feature}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <div className="flex flex-col gap-3">
        <BillingActions
          plan={view.plan}
          canManage={view.hasCustomer}
          checkoutAction={startCheckoutAction}
          portalAction={openBillingPortalAction}
        />
        {view.plan === "PRO" && view.currentPeriodEnd && (
          <p className="text-sm text-muted-foreground">
            {view.cancelAtPeriodEnd
              ? t("cancels", {
                  date: format.dateTime(view.currentPeriodEnd, { dateStyle: "medium" }),
                })
              : t("renews", {
                  date: format.dateTime(view.currentPeriodEnd, { dateStyle: "medium" }),
                })}
          </p>
        )}
      </div>
    </main>
  )
}
