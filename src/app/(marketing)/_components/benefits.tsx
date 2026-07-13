import { getTranslations } from "next-intl/server"

import { BENEFITS } from "../_config/content"
import { Section, SectionHeading } from "./section"

/**
 * Benefits section (FT-110, spec §8). Outcome-oriented cards (what the tool changes, not what it does).
 * Server Component driven by the {@link BENEFITS} config.
 */
export async function Benefits() {
  const t = await getTranslations("marketing.benefits")

  return (
    <Section className="bg-muted/30">
      <div className="flex flex-col gap-12">
        <SectionHeading title={t("title")} subtitle={t("subtitle")} />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BENEFITS.map(({ id, icon: Icon }) => (
            <li key={id} className="flex gap-4 rounded-xl border border-border bg-card p-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-5" aria-hidden />
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="font-semibold text-foreground">{t(`${id}.title`)}</h3>
                <p className="text-sm text-muted-foreground">{t(`${id}.desc`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}
