import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"

import { FaqSection } from "../_components/faq-section"
import { JsonLd } from "../_components/json-ld"
import { FAQ_ITEMS } from "../_config/content"
import { MARKETING_ROUTES } from "../_config/routes"
import { SITE_NAME } from "../_config/site"
import { breadcrumbLd, faqPageLd } from "../_config/structured-data"

/** FAQ page (FT-110). Static; emits FAQPage + Breadcrumb JSON-LD for the FAQ rich result. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.meta.faq")
  return {
    title: t("title"),
    description: t("description"),
    alternates: { canonical: MARKETING_ROUTES.faq },
    openGraph: { title: t("title"), description: t("description"), url: MARKETING_ROUTES.faq },
    twitter: { title: t("title"), description: t("description") },
  }
}

export default async function FaqPage() {
  const meta = await getTranslations("marketing.meta.faq")
  const t = await getTranslations("marketing.faq")

  const items = FAQ_ITEMS.map((id) => ({
    question: t(`items.${id}.q`),
    answer: t(`items.${id}.a`),
  }))

  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd([
            { name: SITE_NAME, path: MARKETING_ROUTES.home },
            { name: meta("title"), path: MARKETING_ROUTES.faq },
          ]),
          faqPageLd(items),
        ]}
      />
      <FaqSection headingAs="h1" />
    </>
  )
}
