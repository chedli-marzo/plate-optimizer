"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useFormatter, useTranslations } from "next-intl"

import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import type { ProjectFilter } from "@/modules/projects/domain/project.types"
import type { Project } from "@/server/db"

import { ProjectStatusBadge } from "./project-status-badge"

/**
 * The projects table + "Load more" (FT-020 · R5). Seeded with the server's page 1; each
 * "Load more" appends the next keyset page via the `loadMore` Server Action (passed as a
 * prop, so this component stays decoupled from the app layer — the prop type is declared
 * locally, not imported from `actions.ts`).
 */
type LoadMore = (input: {
  filter: ProjectFilter
  cursor: string
}) => Promise<
  { ok: true; items: Project[]; nextCursor: string | null } | { ok: false; error: string }
>

export function ProjectList({
  initialItems,
  initialCursor,
  filter,
  loadMore,
}: {
  initialItems: Project[]
  initialCursor: string | null
  filter: ProjectFilter
  loadMore: LoadMore
}) {
  const t = useTranslations("projects")
  const format = useFormatter()
  const [items, setItems] = useState(initialItems)
  const [cursor, setCursor] = useState(initialCursor)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const onLoadMore = () => {
    if (!cursor) return
    startTransition(async () => {
      const result = await loadMore({ filter, cursor })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setItems((prev) => [...prev, ...result.items])
      setCursor(result.nextCursor)
      setError(null)
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("list.columns.name")}</TableHead>
              <TableHead>{t("list.columns.status")}</TableHead>
              <TableHead>{t("list.columns.updated")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((project) => (
              <TableRow key={project.id}>
                <TableCell className="font-medium">
                  <Link href={PROJECT_ROUTES.detail(project.id)} className="hover:underline">
                    {project.name}
                  </Link>
                </TableCell>
                <TableCell>
                  <ProjectStatusBadge status={project.status} />
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {format.dateTime(project.updatedAt, { dateStyle: "medium" })}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      )}

      {cursor && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="sm" onClick={onLoadMore} disabled={pending}>
            {t("list.loadMore")}
          </Button>
        </div>
      )}
    </div>
  )
}
