import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"

import { PRO_PRICE } from "@/modules/billing/config/plans"

import { Container } from "./_components/container"
import { JsonLd } from "./_components/json-ld"
import { SEO_KEYWORDS } from "./_config/site"
import { organizationLd, softwareApplicationLd } from "./_config/structured-data"

/**
 * Landing page (FT-110) — placeholder scaffold. Section composition (Hero, TrustedBy, Workflow,
 * ProblemSolution, Features, Benefits, Pricing, FAQ, FinalCta) lands in the next chunk; this already
 * carries the SEO payload (absolute-title metadata + SoftwareApplication/Organization JSON-LD) so the
 * page is fully indexable. Static (SSG): no auth, no DB.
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
  const t = await getTranslations("marketing")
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
      <Container className="py-24">
        <h1 className="text-4xl font-semibold tracking-tight">{t("hero.headline")}</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">{t("hero.subheadline")}</p>
      </Container>
    </>
  )
}
