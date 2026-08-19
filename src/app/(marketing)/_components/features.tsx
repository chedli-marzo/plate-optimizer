import { getTranslations } from "next-intl/server"

import { FEATURES } from "../_config/content"
import { Section, SectionHeading } from "./section"

/**
 * Features grid (FT-110, spec §5). Eight capability cards. Anchored `#features` (the header nav target).
 * Server Component driven by the {@link FEATURES} config.
 */
export async function Features() {
  const t = await getTranslations("marketing.features")

  return (
    <Section id="features">
      <div className="flex flex-col gap-12">
        <SectionHeading title={t("title")} subtitle={t("subtitle")} />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ id, icon: Icon }) => (
            <li
              key={id}
              className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
            >
              <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-5" aria-hidden />
              </span>
              <h3 className="font-semibold text-foreground">{t(`${id}.title`)}</h3>
              <p className="text-sm text-muted-foreground">{t(`${id}.desc`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}
