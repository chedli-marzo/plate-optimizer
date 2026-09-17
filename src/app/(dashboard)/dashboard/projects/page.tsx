import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"

import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import type { ProjectFilter } from "@/modules/projects/domain/project.types"
import { projectErrorPresentation } from "@/modules/projects/map-project-error"
import { NewProjectDialog } from "@/modules/projects/components/new-project-dialog"
import { ProjectFilterTabs } from "@/modules/projects/components/project-filter-tabs"
import { ProjectList } from "@/modules/projects/components/project-list"
import { ProjectsEmptyState } from "@/modules/projects/components/projects-empty-state"
import { projectValidators } from "@/modules/projects/validators"
import { requireUser } from "@/server/auth/session"
import { projectService } from "@/server/di"

import { createProjectAction, loadMoreProjectsAction } from "./actions"

/**
 * Projects list (FT-020 · R5). Server Component: guard → validate the `filter` from the URL
 * → **canonicalize** (redirect a dirty/invalid URL to its clean form — no silent repair) →
 * read page 1 from `projectService.list` directly (no HTTP hop). The filter is the only URL
 * state; `limit`/`cursor` belong to the load-more action.
 */
export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { user } = await requireUser()
  const sp = await searchParams

  // Only `filter` is read from the URL; an array or unknown value fails the enum → active.
  const parsed = projectValidators.listQuery.safeParse({ filter: sp.filter })
  const filter: ProjectFilter = parsed.success ? parsed.data.filter : "active"

  // Canonical URL: default `active` is paramless; other filters carry exactly `?filter=`.
  // Anything else (invalid filter, redundant `?filter=active`, stray params) 302s to it.
  const canonical =
    filter === "active" ? PROJECT_ROUTES.list : `${PROJECT_ROUTES.list}?filter=${filter}`
  const keys = Object.keys(sp)
  const isCanonical =
    parsed.success &&
    (filter === "active" ? keys.length === 0 : keys.length === 1 && sp.filter === filter)
  if (!isCanonical) redirect(canonical)

  const t = await getTranslations("projects")
  const result = await projectService.list(user.id, parsed.data)

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 py-10">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("list.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("list.description")}</p>
        </div>
        <NewProjectDialog action={createProjectAction} />
      </div>

      <ProjectFilterTabs current={filter} />

      {!result.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {t(projectErrorPresentation[result.error.code].key)}
        </p>
      ) : result.value.items.length === 0 ? (
        <ProjectsEmptyState
          filter={filter}
          action={
            <NewProjectDialog action={createProjectAction} triggerLabel={t("list.empty.cta")} />
          }
        />
      ) : (
        <ProjectList
          // Remount on filter change: ProjectList seeds useState from initialItems, and a
          // same-route navigation (?filter=) would otherwise keep the previous tab's rows.
          key={filter}
          initialItems={result.value.items}
          initialCursor={result.value.nextCursor}
          filter={filter}
          loadMore={loadMoreProjectsAction}
        />
      )}
    </main>
  )
}
