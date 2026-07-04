import { useTranslations } from "next-intl"

import type { ProjectFilter } from "@/modules/projects/domain/project.types"

/**
 * Empty list for the projects page (FT-020 · R5). Two variants: the first-run "create your
 * first" message (active/all) and a distinct "nothing archived" message. The create CTA is
 * wired by the page (R5 · C3 `NewProjectDialog`), so this stays presentational. Local to the
 * feature — a shared `EmptyState` can be extracted once a second feature needs one.
 */
export function ProjectsEmptyState({
  filter,
  action,
}: {
  filter: ProjectFilter
  action?: React.ReactNode
}) {
  const t = useTranslations("projects")
  const archived = filter === "archived"

  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
      <h2 className="font-heading text-base font-medium">
        {t(archived ? "list.empty.archivedTitle" : "list.empty.title")}
      </h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        {t(archived ? "list.empty.archivedDescription" : "list.empty.description")}
      </p>
      {!archived && action}
    </div>
  )
}
