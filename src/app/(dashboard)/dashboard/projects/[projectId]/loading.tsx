import { Skeleton } from "@/components/ui/skeleton"

/**
 * Streaming fallback for the project overview (FT-020 · R6 / FT-040 · R6) while the Server Component
 * reads the project. Approximates the loaded layout: back link, title + badge, stepper, summary, and
 * the parts-review sections (fixed counts — 3 detected cards + 5 confirmed rows — so data landing
 * doesn't jar the layout).
 */
export default function ProjectOverviewLoading() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 p-4 py-10">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-4 w-28" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-7 w-28 rounded-full" />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="aspect-square w-full rounded-xl" />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </main>
  )
}
