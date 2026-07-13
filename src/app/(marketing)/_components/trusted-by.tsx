import { getTranslations } from "next-intl/server"

import { INDUSTRIES } from "../_config/content"
import { Section, SectionHeading } from "./section"

/**
 * "Trusted by / built for" section (FT-110, spec §2). A monochrome industry grid — no fabricated logos
 * or customer names (that would be dishonest for a new product); it states who the tool is for. Server
 * Component driven by the {@link INDUSTRIES} config.
 */
export async function TrustedBy() {
  const t = await getTranslations("marketing.trustedBy")

  return (
    <Section className="py-12 sm:py-16">
      <div className="flex flex-col items-center gap-8">
        <SectionHeading eyebrow={t("subtitle")} title={t("title")} />
        <ul className="grid w-full grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {INDUSTRIES.map(({ id, icon: Icon }) => (
            <li
              key={id}
              className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-4 text-center"
            >
              <Icon className="size-6 text-muted-foreground" aria-hidden />
              <span className="text-sm font-medium text-foreground">{t(`industries.${id}`)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}
