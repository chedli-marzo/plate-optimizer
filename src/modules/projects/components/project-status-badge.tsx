import { useTranslations } from "next-intl"

import { Badge } from "@/components/ui/badge"
import type { ProjectStatus } from "@/server/db"

import { statusPresentation } from "../status-presentation"

/**
 * Renders a project's workflow status as a shadcn `Badge` (FT-020 · R5). A trivial lookup:
 * all the label/tone logic lives in {@link statusPresentation}. Isomorphic — `useTranslations`
 * works in both Server and Client Components, so this renders in either.
 */
export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const t = useTranslations("projects")
  const { labelKey, variant } = statusPresentation[status]
  return <Badge variant={variant}>{t(labelKey)}</Badge>
}
