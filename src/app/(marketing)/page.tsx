import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"

import { PRO_PRICE } from "@/modules/billing/config/plans"

import { Benefits } from "./_components/benefits"
import { FaqSection } from "./_components/faq-section"
import { Features } from "./_components/features"
import { FinalCta } from "./_components/final-cta"
import { Hero } from "./_components/hero"
import { JsonLd } from "./_components/json-ld"
import { PricingSection } from "./_components/pricing-section"
import { ProblemSolution } from "./_components/problem-solution"
import { TrustedBy } from "./_components/trusted-by"
import { Workflow } from "./_components/workflow"
import { SEO_KEYWORDS } from "./_config/site"
import { organizationLd, softwareApplicationLd } from "./_config/structured-data"

/**
 * Landing page (FT-110). Composes the marketing sections in narrative order and carries the SEO payload
 * (absolute-title metadata + SoftwareApplication/Organization JSON-LD). Pricing + FAQ are inserted in
 * chunk 4. Static (SSG): no auth, no DB.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.meta.landing")
  return {
    // Absolute so the home page shows the full SEO title, not "… · Plate Optimizer".
    title: { absolute: t("title") },
    description: t("description"),
    keywords: [...SEO_KEYWORDS],
    alternates: { canonical: "/" },
    openGraph: { title: t("title"), description: t("description"), url: "/", type: "website" },
    twitter: { title: t("title"), description: t("description") },
  }
}

export default async function LandingPage() {
  const meta = await getTranslations("marketing.meta.landing")

  return (
    <>
      <JsonLd
        data={[
          softwareApplicationLd({
            name: "Plate Optimizer",
            description: meta("description"),
            proPrice: PRO_PRICE.amount,
            currency: PRO_PRICE.currency,
          }),
          organizationLd(),
        ]}
      />
      <Hero />
      <TrustedBy />
      <Workflow />
      <ProblemSolution />
      <Features />
      <Benefits />
      <PricingSection id="pricing" />
      <FaqSection id="faq" />
      <FinalCta />
    </>
  )
}
