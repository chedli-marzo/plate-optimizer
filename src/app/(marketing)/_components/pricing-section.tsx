import { Check } from "lucide-react"
import { getFormatter, getTranslations } from "next-intl/server"

import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { PLAN_LIMITS, PRO_PRICE } from "@/modules/billing/config/plans"
import { cn } from "@/lib/utils"

import { Section, SectionHeading } from "./section"
import { TrackedCta } from "./tracked-cta"

/**
 * Pricing section (FT-110, spec §9). The Free/Pro comparison. Limits + price come from the billing config
 * ({@link PLAN_LIMITS}, {@link PRO_PRICE}) — the single source of truth, so the marketing price can never
 * drift from what Stripe actually charges (decision 3: €24, not the spec's stale €29). Both CTAs route to
 * sign-up (you must have an account before upgrading). Server Component.
 */
export async function PricingSection({
  id,
  headingAs = "h2",
}: {
  id?: string
  headingAs?: "h1" | "h2"
}) {
  const t = await getTranslations("marketing.pricing")
  const format = await getFormatter()

  const proPrice = format.number(PRO_PRICE.amount, {
    style: "currency",
    currency: PRO_PRICE.currency,
    maximumFractionDigits: 0,
  })

  const freeFeatures = [
    t("free.projects", { count: PLAN_LIMITS.FREE.maxProjects ?? 0 }),
    t("free.runs", { count: PLAN_LIMITS.FREE.maxRunsPerMonth ?? 0 }),
    t("free.viewer"),
    t("free.dxf"),
    t("free.reports"),
  ]
  const proFeatures = [
    t("pro.projects"),
    t("pro.nesting"),
    t("pro.reports"),
    t("pro.cost"),
    t("pro.weight"),
    t("pro.priority"),
    t("pro.ai"),
  ]

  return (
    <Section id={id}>
      <div className="flex flex-col gap-12">
        <SectionHeading title={t("title")} subtitle={t("subtitle")} as={headingAs} />
        <div className="mx-auto grid w-full max-w-4xl gap-4 sm:grid-cols-2">
          <PlanCard
            name={t("free.name")}
            tagline={t("free.tagline")}
            price={t("freePrice")}
            features={freeFeatures}
            cta={t("free.cta")}
            ctaEvent="pricing_free"
            ctaVariant="outline"
          />
          <PlanCard
            name={t("pro.name")}
            tagline={t("pro.tagline")}
            price={proPrice}
            perMonth={t("perMonth")}
            badge={t("mostPopular")}
            features={proFeatures}
            cta={t("pro.cta")}
            ctaEvent="pricing_pro"
            highlighted
          />
        </div>
        <p className="text-center text-sm text-muted-foreground">{t("note")}</p>
      </div>
    </Section>
  )
}

function PlanCard({
  name,
  tagline,
  price,
  perMonth,
  badge,
  features,
  cta,
  ctaEvent,
  ctaVariant = "default",
  highlighted = false,
}: {
  name: string
  tagline: string
  price: string
  perMonth?: string
  badge?: string
  features: string[]
  cta: string
  ctaEvent: string
  ctaVariant?: "default" | "outline"
  highlighted?: boolean
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-5 rounded-2xl border bg-card p-6",
        highlighted ? "border-primary/50 ring-2 ring-primary/20" : "border-border",
      )}
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-foreground">{name}</h3>
          {badge && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {badge}
            </span>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{tagline}</p>
        <p className="pt-2 text-3xl font-semibold tracking-tight text-foreground">
          {price}
          {perMonth && (
            <span className="text-sm font-normal text-muted-foreground"> {perMonth}</span>
          )}
        </p>
      </div>
      <ul className="flex flex-1 flex-col gap-2">
        {features.map((feature) => (
          <li key={feature} className="flex items-center gap-2 text-sm text-foreground">
            <Check className="size-4 shrink-0 text-success" aria-hidden />
            {feature}
          </li>
        ))}
      </ul>
      <TrackedCta
        href={AUTH_ROUTES.register}
        event={ctaEvent}
        variant={ctaVariant}
        className="h-10"
      >
        {cta}
      </TrackedCta>
    </div>
  )
}
