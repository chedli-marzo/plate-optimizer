import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import type { ProjectStatus } from "@/server/db"

import { STATUS_PRESENTATION, statusPresentation } from "../status-presentation"

/**
 * The 5-state workflow stepper (FT-020 · R6). Purely presentational: reads the ordered
 * {@link STATUS_PRESENTATION} and marks a state **complete** when its `order` is at or before
 * the current status's (`step.order <= current.order`) — forward-only, so "complete" is the
 * prefix up to the current step. No `indexOf`; ordering lives in the presentation source.
 * Isomorphic (`useTranslations` works in Server or Client Components), like the badge.
 */
export function StatusStepper({ status }: { status: ProjectStatus }) {
  const t = useTranslations("projects")
  const current = statusPresentation[status]

  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label={t("overview.stepper.label")}>
      {STATUS_PRESENTATION.map((step) => {
        const complete = step.order <= current.order
        const isCurrent = step.order === current.order
        return (
          <li key={step.status} data-status={step.status} data-complete={complete}>
            <span
              aria-current={isCurrent ? "step" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                complete
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border bg-muted text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded-full text-[0.625rem] font-semibold",
                  complete
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted-foreground/20 text-muted-foreground",
                )}
              >
                {step.order + 1}
              </span>
              {t(step.labelKey)}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
