"use client"

import { useFormatter, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"

import { nestingErrorPresentation } from "../map-nesting-error"
import type { NestingJobSummaryView } from "../nesting-job-summary"
import type { NestingErrorCode } from "../services/nesting.service"

/**
 * Latest nesting-job summary (FT-060 · R5). Display-only client island fed the lean
 * {@link NestingJobSummaryView} projection (no geometry). Three states: `null` → never nested;
 * `DONE` → the metrics grid (sheets / utilization / waste / weight / cost); `FAILED` → the localized
 * reason (the stored `error` code token → `nestingErrorPresentation` key). One `useTranslations("nesting")`;
 * numbers/percent/date via `useFormatter`. The full sheet-layout SVG is FT-070, not here.
 */

function StatusBadge({ status, label }: { status: "DONE" | "FAILED"; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium",
        status === "DONE" ? "text-success" : "text-destructive",
      )}
    >
      {label}
    </span>
  )
}

function SummaryItem({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm">{value}</dd>
    </div>
  )
}

export function NestingJobSummary({
  job,
  estimatedCost,
}: {
  job: NestingJobSummaryView | null
  /** Derived from the project's CURRENT pricing (the page computes it) — `null` = "not computed". */
  estimatedCost?: number | null
}) {
  const t = useTranslations("nesting")
  const format = useFormatter()

  if (!job) {
    return <p className="text-sm text-muted-foreground">{t("run.empty")}</p>
  }

  if (job.status === "FAILED") {
    const key =
      job.error && job.error in nestingErrorPresentation
        ? nestingErrorPresentation[job.error as NestingErrorCode].key
        : "errors.generic"
    return (
      <div className="flex flex-col gap-2">
        <StatusBadge status="FAILED" label={t("run.status.failed")} />
        <p role="alert" className="text-sm text-destructive">
          {t("run.failed.reasonLabel")}: {t(key)}
        </p>
      </div>
    )
  }

  const dash = "—"
  return (
    <div className="flex flex-col gap-3">
      <StatusBadge status="DONE" label={t("run.status.done")} />
      <dl className="grid gap-4 sm:grid-cols-3">
        <SummaryItem label={t("run.summary.sheets")} value={job.sheetsRequired ?? dash} />
        <SummaryItem
          label={t("run.summary.utilization")}
          value={
            job.utilization != null
              ? format.number(job.utilization, { style: "percent", maximumFractionDigits: 1 })
              : dash
          }
        />
        <SummaryItem
          label={t("run.summary.waste")}
          value={
            job.wastePercent != null
              ? `${format.number(job.wastePercent, { maximumFractionDigits: 1 })}%`
              : dash
          }
        />
        <SummaryItem
          label={t("run.summary.weight")}
          value={
            job.estimatedWeight != null
              ? `${format.number(job.estimatedWeight, { maximumFractionDigits: 2 })} ${t("run.units.kg")}`
              : dash
          }
        />
        <SummaryItem
          label={t("run.summary.cost")}
          value={
            estimatedCost != null
              ? format.number(estimatedCost, { maximumFractionDigits: 2 })
              : t("run.summary.costNotComputed")
          }
        />
        <SummaryItem
          label={t("run.summary.created")}
          value={format.dateTime(job.createdAt, { dateStyle: "medium", timeStyle: "short" })}
        />
      </dl>
      {estimatedCost == null ? (
        <p className="text-xs text-muted-foreground">{t("run.summary.costHint")}</p>
      ) : null}
    </div>
  )
}
