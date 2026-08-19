import { getTranslations } from "next-intl/server"

import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"

import { SCREENSHOTS } from "../_config/media"
import { MARKETING_ROUTES } from "../_config/routes"
import { HeroVisual } from "./hero-visual"
import { MediaSlot } from "./media-slot"
import { Section } from "./section"
import { TrackedCta } from "./tracked-cta"

/**
 * Hero section (FT-110, spec §1). The page's single `<h1>`. Two-column on `lg` (copy + synthesized
 * product visual), stacked on mobile. Primary CTA → sign-up; secondary → the sample report. Server
 * Component; the visual is a swappable {@link MediaSlot}.
 */
export async function Hero() {
  const t = await getTranslations("marketing.hero")

  return (
    <Section className="pt-12 sm:pt-16">
      <div className="grid items-center gap-10 lg:grid-cols-2">
        <div className="flex flex-col items-start gap-6">
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-border bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
            {t("badge")}
          </span>
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
            {t("headline")}
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground text-pretty">{t("subheadline")}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <TrackedCta
              href={AUTH_ROUTES.register}
              event="hero_start"
              className="h-11 px-6 text-base"
            >
              {t("ctaPrimary")}
            </TrackedCta>
            <TrackedCta
              href={MARKETING_ROUTES.sampleReport}
              event="hero_sample_report"
              variant="outline"
              className="h-11 px-6 text-base"
            >
              {t("ctaSecondary")}
            </TrackedCta>
          </div>
        </div>

        <MediaSlot
          src={SCREENSHOTS.hero}
          alt={t("headline")}
          width={640}
          height={520}
          className="w-full"
          fallback={<HeroVisual />}
        />
      </div>
    </Section>
  )
}
