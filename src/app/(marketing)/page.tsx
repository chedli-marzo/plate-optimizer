import { getTranslations } from "next-intl/server"

import { Container } from "./_components/container"

/**
 * Landing page (FT-110) — placeholder scaffold. The full section composition (Hero, TrustedBy, Workflow,
 * ProblemSolution, Features, Benefits, Pricing, FAQ, FinalCta) lands in later chunks; this renders the
 * headline so the `(marketing)` route group is verifiable end-to-end. Static (SSG): no auth, no DB.
 */
export default async function LandingPage() {
  const t = await getTranslations("marketing")

  return (
    <Container className="py-24">
      <h1 className="text-4xl font-semibold tracking-tight">{t("hero.headline")}</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground">{t("hero.subheadline")}</p>
    </Container>
  )
}
