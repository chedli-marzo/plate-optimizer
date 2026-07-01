import { getTranslations } from "next-intl/server"

import { Skeleton } from "@/components/ui/skeleton"

/**
 * Route-level loading fallback (FT-000 · R6).
 *
 * Layout-neutral on purpose: it does not center or box its content, so it composes
 * with whatever page layout renders next (dashboard, table, form) rather than
 * assuming a centered splash. Approximates a generic content area — a heading, a
 * secondary line, and a list of rows.
 */
export default async function Loading() {
  const t = await getTranslations("common")

  return (
    <div role="status" aria-busy="true" aria-live="polite" className="w-full space-y-6 p-6">
      <span className="sr-only">{t("loading")}</span>

      {/* Heading + secondary line */}
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>

      {/* Content rows */}
      <div className="space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  )
}
