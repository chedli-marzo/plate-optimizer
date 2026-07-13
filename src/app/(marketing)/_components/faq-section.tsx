import { ChevronDown } from "lucide-react"
import { getTranslations } from "next-intl/server"

import { FAQ_ITEMS } from "../_config/content"
import { Section, SectionHeading } from "./section"

/**
 * FAQ section (FT-110, spec §10). Native `<details>`/`<summary>` disclosures — zero client JS, fully
 * accessible and keyboard-operable, SSG-friendly (repo precedent: `section-card`). The default marker is
 * hidden in favor of a rotating chevron. Server Component driven by {@link FAQ_ITEMS}.
 */
export async function FaqSection({
  id,
  withHeading = true,
  headingAs = "h2",
}: {
  id?: string
  withHeading?: boolean
  headingAs?: "h1" | "h2"
}) {
  const t = await getTranslations("marketing.faq")

  return (
    <Section id={id}>
      <div className="mx-auto flex max-w-3xl flex-col gap-8">
        {withHeading && (
          <SectionHeading title={t("title")} subtitle={t("subtitle")} as={headingAs} />
        )}
        <div className="flex flex-col gap-3">
          {FAQ_ITEMS.map((item) => (
            <details
              key={item}
              className="group rounded-xl border border-border bg-card px-1 open:shadow-sm"
            >
              <summary className="flex list-none items-center justify-between gap-4 rounded-lg px-4 py-3 text-sm font-medium text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
                {t(`items.${item}.q`)}
                <ChevronDown
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <div className="px-4 pt-1 pb-4 text-sm text-muted-foreground">
                {t(`items.${item}.a`)}
              </div>
            </details>
          ))}
        </div>
      </div>
    </Section>
  )
}
