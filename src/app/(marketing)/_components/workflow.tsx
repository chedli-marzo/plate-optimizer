import { getTranslations } from "next-intl/server"

import { WORKFLOW_STEPS } from "../_config/content"
import { Section, SectionHeading } from "./section"

/**
 * Workflow section (FT-110, spec §3). Four numbered steps, DXF → quote. An ordered list (semantic +
 * accessible); the numbering conveys sequence without decorative arrows that screen readers would read.
 * Server Component driven by {@link WORKFLOW_STEPS}.
 */
export async function Workflow() {
  const t = await getTranslations("marketing.workflow")

  return (
    <Section id="workflow">
      <div className="flex flex-col gap-12">
        <SectionHeading title={t("title")} subtitle={t("subtitle")} />
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map(({ id, icon: Icon }, index) => (
            <li
              key={id}
              className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
            >
              <div className="flex items-center justify-between">
                <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  {t("stepLabel", { step: index + 1 })}
                </span>
              </div>
              <h3 className="font-semibold text-foreground">{t(`steps.${id}.title`)}</h3>
              <p className="text-sm text-muted-foreground">{t(`steps.${id}.desc`)}</p>
            </li>
          ))}
        </ol>
      </div>
    </Section>
  )
}
