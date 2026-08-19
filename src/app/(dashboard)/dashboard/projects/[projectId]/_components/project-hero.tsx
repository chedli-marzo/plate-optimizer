import type { ReactNode } from "react"

import { Card } from "@/components/ui/card"

/**
 * Project-detail hero (FT-090 redesign). Presentational shell for the top of the project page: the
 * editable name + status badge + lifecycle menu, a meta row (created / updated / archived), an optional
 * quick-metrics strip (shown once nested), and an optional primary-action slot.
 *
 * App-layer + slot-based on purpose: the interactive pieces (`title` = the rename field, `badge`,
 * `actions` = the lifecycle menu, `primary`) are passed in as nodes so the page keeps composing the
 * real module components (and the page tests keep mocking them by import path). This component only
 * owns layout + hierarchy.
 */
export function ProjectHero({
  title,
  badge,
  actions,
  meta,
  metrics,
  primary,
}: {
  title: ReactNode
  badge: ReactNode
  actions: ReactNode
  meta: readonly { readonly label: string; readonly value: string }[]
  metrics?: readonly { readonly label: string; readonly value: string }[]
  primary?: ReactNode
}) {
  return (
    <Card className="gap-5 px-5 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {title}
            {badge}
          </div>
          <dl className="flex flex-wrap gap-x-6 gap-y-1">
            {meta.map((item) => (
              <div key={item.label} className="flex items-center gap-1.5 text-xs">
                <dt className="text-muted-foreground">{item.label}</dt>
                <dd className="font-medium">{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex items-center gap-2">{actions}</div>
      </div>

      {metrics && metrics.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {metrics.map((metric) => (
            <div
              key={metric.label}
              className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2.5 transition-colors hover:bg-muted"
            >
              <dt className="text-xs text-muted-foreground">{metric.label}</dt>
              <dd className="font-heading text-xl font-semibold tabular-nums">{metric.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {primary && <div className="flex flex-wrap gap-2">{primary}</div>}
    </Card>
  )
}
