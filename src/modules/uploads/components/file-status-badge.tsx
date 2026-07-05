import { useTranslations } from "next-intl"

import { Badge } from "@/components/ui/badge"
import type { FileStatus } from "@/server/db"

import { fileStatusPresentation } from "../file-status-presentation"

/**
 * Renders an `UploadedFile`'s parse-lifecycle status as a `Badge` (FT-030 · R6). A trivial lookup —
 * all label/tone logic lives in {@link fileStatusPresentation}. Isomorphic (`useTranslations` works
 * in Server + Client Components), so it renders in the RSC file list and any future client view.
 */
export function FileStatusBadge({ status }: { status: FileStatus }) {
  const t = useTranslations("uploads")
  const { labelKey, variant } = fileStatusPresentation[status]
  return <Badge variant={variant}>{t(labelKey)}</Badge>
}
