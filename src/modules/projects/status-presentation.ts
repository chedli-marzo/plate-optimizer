import type { VariantProps } from "class-variance-authority"

import type { badgeVariants } from "@/components/ui/badge"
import type { ProjectStatus } from "@/server/db"

/**
 * Presentation for the workflow statuses (FT-020 · R5, promoted in R6) — the **single
 * source** of status label + tone + order. The badge (R5) and the status stepper (R6), and
 * any future timeline, all read from here so there is one definition. `labelKey` is relative
 * to the `projects` namespace (`useTranslations("projects")`); `order` mirrors the forward-
 * only workflow (`DRAFT → REPORT_READY`) so the stepper never recomputes an index.
 *
 * The ordered array is the source; {@link statusPresentation} is an O(1) lookup derived from
 * it for single-status views (the badge). A compile-time guard keeps the array exhaustive:
 * a new `ProjectStatus` without an entry fails to build.
 */

type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>

export interface StatusPresentation {
  readonly status: ProjectStatus
  readonly labelKey: string
  readonly variant: BadgeVariant
  readonly order: number
}

export const STATUS_PRESENTATION = [
  { status: "DRAFT", labelKey: "status.draft", variant: "outline", order: 0 },
  { status: "FILES_UPLOADED", labelKey: "status.filesUploaded", variant: "secondary", order: 1 },
  { status: "PARTS_READY", labelKey: "status.partsReady", variant: "secondary", order: 2 },
  { status: "NESTED", labelKey: "status.nested", variant: "secondary", order: 3 },
  { status: "REPORT_READY", labelKey: "status.reportReady", variant: "default", order: 4 },
] as const satisfies readonly StatusPresentation[]

/**
 * Compile-time exhaustiveness: if a `ProjectStatus` is added without an entry above, the
 * `Exclude` is non-`never` and this alias fails to satisfy `AssertNever` — a build error.
 */
type AssertNever<T extends never> = T
export type _AllStatusesPresented = AssertNever<
  Exclude<ProjectStatus, (typeof STATUS_PRESENTATION)[number]["status"]>
>

/** O(1) lookup derived from the ordered source — the badge's trivial `status → presentation`. */
export const statusPresentation = Object.fromEntries(
  STATUS_PRESENTATION.map((entry) => [entry.status, entry]),
) as Record<ProjectStatus, StatusPresentation>
