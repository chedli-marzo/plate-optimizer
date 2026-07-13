import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"

import { JsonLd } from "../_components/json-ld"
import { Section, SectionHeading } from "../_components/section"
import { BLOG_POSTS } from "../_config/content"
import { MARKETING_ROUTES } from "../_config/routes"
import { SITE_NAME } from "../_config/site"
import { breadcrumbLd } from "../_config/structured-data"

/**
 * Blog index scaffold (FT-110, spec §Blog). Static. Article content is out of scope; this lists the
 * planned posts as "coming soon" cards (no dead links) and is ready for future per-slug pages — the
 * slugs already live in {@link BLOG_POSTS}.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.meta.blog")
  return {
    title: t("title"),
    description: t("description"),
    alternates: { canonical: MARKETING_ROUTES.blog },
    openGraph: { title: t("title"), description: t("description"), url: MARKETING_ROUTES.blog },
    twitter: { title: t("title"), description: t("description") },
  }
}

export default async function BlogPage() {
  const meta = await getTranslations("marketing.meta.blog")
  const t = await getTranslations("marketing.blog")

  return (
    <>
      <JsonLd
        data={breadcrumbLd([
          { name: SITE_NAME, path: MARKETING_ROUTES.home },
          { name: meta("title"), path: MARKETING_ROUTES.blog },
        ])}
      />
      <Section>
        <div className="flex flex-col gap-12">
          <SectionHeading title={t("title")} subtitle={t("subtitle")} as="h1" />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BLOG_POSTS.map((post) => (
              <li
                key={post.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
              >
                <span className="w-fit rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {t("comingSoon")}
                </span>
                <h2 className="font-semibold text-foreground">{t(`posts.${post.id}.title`)}</h2>
                <p className="text-sm text-muted-foreground">{t(`posts.${post.id}.excerpt`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </Section>
    </>
  )
}
