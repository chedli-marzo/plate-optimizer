import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"

import { JsonLd } from "../_components/json-ld"
import { ReportMockup } from "../_components/report-mockup"
import { Section, SectionHeading } from "../_components/section"
import { MARKETING_ROUTES } from "../_config/routes"
import { SITE_NAME } from "../_config/site"
import { breadcrumbLd } from "../_config/structured-data"

/** Sample-report page (FT-110, spec §Sample report). Static; a synthesized report preview + sign-up CTA.
 * The real report flow lives behind auth (Pro), so the CTA routes to sign-up rather than a gated route. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.meta.sampleReport")
  return {
    title: t("title"),
    description: t("description"),
    alternates: { canonical: MARKETING_ROUTES.sampleReport },
    openGraph: {
      title: t("title"),
      description: t("description"),
      url: MARKETING_ROUTES.sampleReport,
    },
    twitter: { title: t("title"), description: t("description") },
  }
}

export default async function SampleReportPage() {
  const t = await getTranslations("marketing.sampleReport")
  const meta = await getTranslations("marketing.meta.sampleReport")

  return (
    <>
      <JsonLd
        data={breadcrumbLd([
          { name: SITE_NAME, path: MARKETING_ROUTES.home },
          { name: meta("title"), path: MARKETING_ROUTES.sampleReport },
        ])}
      />
      <Section>
        <div className="flex flex-col items-center gap-10">
          <SectionHeading title={t("title")} subtitle={t("subtitle")} as="h1" />
          <ReportMockup />
          <p className="text-sm text-muted-foreground">{t("disclaimer")}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild className="h-11 px-6 text-base">
              <Link href={AUTH_ROUTES.register}>{t("ctaPrimary")}</Link>
            </Button>
            <Button asChild variant="outline" className="h-11 px-6 text-base">
              <Link href={MARKETING_ROUTES.home}>{t("ctaSecondary")}</Link>
            </Button>
          </div>
        </div>
      </Section>
    </>
  )
}
