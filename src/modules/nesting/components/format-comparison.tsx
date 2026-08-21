"use client"

import { useFormatter, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"

import type { FormatCandidate } from "../domain/run-snapshot"

/**
 * Sheet-format comparison (FT-160 · R4). Display-only client island fed the run's evaluated
 * `candidates` (from `RunSnapshot.candidates`) — every stock format the engine considered, with its
 * sheets / utilization / material cost. The list is already sorted best-first by the service (winner =
 * `candidates[0]`), so the first row is the chosen format and is badged as such. Rendered only when more
 * than one format competed (a single candidate — the project-params fallback, or the only matching
 * format — has nothing to compare against). One `useTranslations("nesting")`; numbers via `useFormatter`.
 */
export function FormatComparison({
  candidates,
}: {
  // `undefined` for pre-FT-160 jobs whose snapshot (v1/v2) predates the field.
  candidates: readonly FormatCandidate[] | undefined
}) {
  const t = useTranslations("nesting")
  const format = useFormatter()

  // Pre-FT-160 jobs (snapshot v1/v2) predate `candidates`; a lone/absent set has nothing to compare.
  if (!candidates || candidates.length < 2) return null

  const dash = "—"
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-sm font-semibold">{t("comparison.title")}</h4>
      <p className="text-xs text-muted-foreground">{t("comparison.description")}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-3 font-medium">
                {t("comparison.columns.format")}
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                {t("comparison.columns.size")}
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                {t("comparison.columns.sheets")}
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                {t("comparison.columns.utilization")}
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                {t("comparison.columns.cost")}
              </th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((candidate, index) => {
              const chosen = index === 0
              return (
                <tr
                  key={candidate.sheetStockId ?? candidate.label}
                  className={cn("border-b border-border/50", chosen && "font-medium")}
                >
                  <td className="py-2 pr-3">
                    <span className="flex items-center gap-2">
                      {candidate.label}
                      {chosen ? (
                        <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-success">
                          {t("comparison.chosen")}
                        </span>
                      ) : null}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-muted-foreground">
                    {t("comparison.size", {
                      width: format.number(candidate.width),
                      height: format.number(candidate.height),
                    })}
                  </td>
                  <td className="py-2 pr-3 text-right">{candidate.sheets}</td>
                  <td className="py-2 pr-3 text-right">
                    {format.number(candidate.utilization, {
                      style: "percent",
                      maximumFractionDigits: 1,
                    })}
                  </td>
                  <td className="py-2 text-right">
                    {candidate.cost != null
                      ? format.number(candidate.cost, { maximumFractionDigits: 2 })
                      : dash}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
