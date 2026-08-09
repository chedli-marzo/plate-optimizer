import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"

import { FaqSection } from "../_components/faq-section"
import { JsonLd } from "../_components/json-ld"
import { PricingSection } from "../_components/pricing-section"
import { MARKETING_ROUTES } from "../_config/routes"
import { SITE_NAME } from "../_config/site"
import { breadcrumbLd } from "../_config/structured-data"

/** Pricing page (FT-110). Static; the Free/Pro comparison from the billing config + a short FAQ. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.meta.pricing")
  return {
    title: t("title"),
    description: t("description"),
    alternates: { canonical: MARKETING_ROUTES.pricing },
    openGraph: { title: t("title"), description: t("description"), url: MARKETING_ROUTES.pricing },
    twitter: { title: t("title"), description: t("description") },
  }
}

export default async function PricingPage() {
  const t = await getTranslations("marketing.meta.pricing")
  return (
    <>
      <JsonLd
        data={breadcrumbLd([
          { name: SITE_NAME, path: MARKETING_ROUTES.home },
          { name: t("title"), path: MARKETING_ROUTES.pricing },
        ])}
      />
      <PricingSection headingAs="h1" />
      <FaqSection />
    </>
  )
}
