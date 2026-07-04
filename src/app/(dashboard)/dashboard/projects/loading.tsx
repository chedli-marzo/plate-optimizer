import { Skeleton } from "@/components/ui/skeleton"

/**
 * Streaming fallback for the projects list (FT-020 · R5) while the Server Component reads
 * page 1. A header + a few table-row skeletons approximating the loaded layout.
 */
export default function ProjectsLoading() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 py-10">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-64" />
      </div>
      <Skeleton className="h-8 w-52" />
      <div className="flex flex-col gap-3 rounded-xl border p-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </main>
  )
}
