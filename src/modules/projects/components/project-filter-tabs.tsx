"use client"

import { usePathname, useRouter } from "next/navigation"
import { useTranslations } from "next-intl"

import { Button } from "@/components/ui/button"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import type { ProjectFilter } from "@/modules/projects/domain/project.types"

/**
 * All / Active / Archived tabs for the projects list (FT-020 · R5). Writes the scope to the
 * URL (`?filter=`) — `active` is the default and stays paramless, matching the page's
 * canonical URL. The page re-renders server-side from the new URL (accumulation resets).
 */
const FILTERS: readonly ProjectFilter[] = ["active", "archived", "all"]

export function ProjectFilterTabs({ current }: { current: ProjectFilter }) {
  const t = useTranslations("projects")
  const router = useRouter()
  const pathname = usePathname()

  const select = (filter: ProjectFilter) => {
    router.push(filter === "active" ? pathname : `${PROJECT_ROUTES.list}?filter=${filter}`)
  }

  return (
    <div role="tablist" className="flex items-center gap-1">
      {FILTERS.map((filter) => (
        <Button
          key={filter}
          type="button"
          role="tab"
          aria-selected={filter === current}
          variant={filter === current ? "secondary" : "ghost"}
          size="sm"
          onClick={() => select(filter)}
        >
          {t(`list.filters.${filter}`)}
        </Button>
      ))}
    </div>
  )
}
