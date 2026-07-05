import type { VariantProps } from "class-variance-authority"

import type { badgeVariants } from "@/components/ui/badge"
import type { FileStatus } from "@/server/db"

/**
 * Presentation for the parse-lifecycle {@link FileStatus} (FT-030 · R6) — the **single source** of
 * a file status's label + badge tone. Mirrors `statusPresentation` for projects. `labelKey` is
 * relative to the `uploads` namespace (`useTranslations("uploads")`).
 *
 * FT-030 only ever produces `UPLOADED`, but every state is presented here so FT-040 (which drives
 * `PARSING`/`PARSED`/`FAILED`) reuses the badge unchanged. A compile-time guard keeps the map
 * exhaustive: a new `FileStatus` without an entry fails to build.
 */

type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>

export interface FileStatusPresentation {
  readonly labelKey: string
  readonly variant: BadgeVariant
}

export const fileStatusPresentation = {
  UPLOADED: { labelKey: "status.uploaded", variant: "secondary" },
  PARSING: { labelKey: "status.parsing", variant: "outline" },
  PARSED: { labelKey: "status.parsed", variant: "default" },
  FAILED: { labelKey: "status.failed", variant: "destructive" },
} satisfies Record<FileStatus, FileStatusPresentation>
