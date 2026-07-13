import { getTranslations } from "next-intl/server"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"

import { MARKETING_ROUTES } from "../_config/routes"
import { Section } from "./section"

/**
 * Final call-to-action (FT-110, spec §11). Primary → sign-up; secondary → the sample report (the spec's
 * "View Demo" maps here — the interactive demo is deferred, decision 2). Server Component.
 */
export async function FinalCta() {
  const t = await getTranslations("marketing.finalCta")

  return (
    <Section>
      <div className="flex flex-col items-center gap-6 rounded-3xl border border-border bg-gradient-to-br from-primary/10 to-background p-10 text-center sm:p-16">
        <h2 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {t("title")}
        </h2>
        <p className="max-w-xl text-lg text-muted-foreground text-pretty">{t("subtitle")}</p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button asChild className="h-11 px-6 text-base">
            <Link href={AUTH_ROUTES.register}>{t("ctaPrimary")}</Link>
          </Button>
          <Button asChild variant="outline" className="h-11 px-6 text-base">
            <Link href={MARKETING_ROUTES.sampleReport}>{t("ctaSecondary")}</Link>
          </Button>
        </div>
      </div>
    </Section>
  )
}
