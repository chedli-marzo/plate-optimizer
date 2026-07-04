import type { VariantProps } from "class-variance-authority"

import type { badgeVariants } from "@/components/ui/badge"
import type { ProjectStatus } from "@/server/db"

/**
 * Presentation for each {@link ProjectStatus} (FT-020 · R5) — a pure `Record` mirroring R4's
 * `projectErrorPresentation`. Keeps the label key + badge tone out of the component (which
 * becomes a trivial lookup) and gives compile-time exhaustiveness: a new status fails to
 * compile until it has an entry. `labelKey` is relative to the `projects` namespace,
 * resolved via `useTranslations("projects")`.
 */

type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>

export interface StatusPresentation {
  readonly labelKey: string
  readonly variant: BadgeVariant
}

export const statusPresentation: Record<ProjectStatus, StatusPresentation> = {
  DRAFT: { labelKey: "status.draft", variant: "outline" },
  FILES_UPLOADED: { labelKey: "status.filesUploaded", variant: "secondary" },
  PARTS_READY: { labelKey: "status.partsReady", variant: "secondary" },
  NESTED: { labelKey: "status.nested", variant: "secondary" },
  REPORT_READY: { labelKey: "status.reportReady", variant: "default" },
}
