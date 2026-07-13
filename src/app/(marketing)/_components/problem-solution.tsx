import { Check, X } from "lucide-react"
import { getTranslations } from "next-intl/server"

import { PROBLEM_IDS, SOLUTION_IDS } from "../_config/content"
import { Section, SectionHeading } from "./section"

/**
 * Problem / solution section (FT-110, spec §4). Two columns contrasting the manual workflow with
 * Plate Optimizer. Server Component driven by the {@link PROBLEM_IDS}/{@link SOLUTION_IDS} config.
 */
export async function ProblemSolution() {
  const t = await getTranslations("marketing.problemSolution")

  return (
    <Section className="bg-muted/30">
      <div className="flex flex-col gap-12">
        <SectionHeading title={t("title")} />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6">
            <h3 className="font-semibold text-foreground">{t("problemTitle")}</h3>
            <ul className="flex flex-col gap-3">
              {PROBLEM_IDS.map((id) => (
                <li key={id} className="flex items-start gap-3 text-sm text-muted-foreground">
                  <X className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                  {t(`problems.${id}`)}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-4 rounded-2xl border border-primary/30 bg-card p-6 ring-1 ring-primary/10">
            <h3 className="font-semibold text-foreground">{t("solutionTitle")}</h3>
            <ul className="flex flex-col gap-3">
              {SOLUTION_IDS.map((id) => (
                <li key={id} className="flex items-start gap-3 text-sm text-foreground">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  {t(`solutions.${id}`)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </Section>
  )
}
