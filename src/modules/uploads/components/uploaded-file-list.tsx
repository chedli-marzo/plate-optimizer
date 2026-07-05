import { useFormatter, useLocale, useTranslations } from "next-intl"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

import { formatBytes } from "../format-bytes"
import type { UploadedFileView } from "../uploaded-file-view"
import { FileStatusBadge } from "./file-status-badge"

/**
 * The project's uploaded-file list (FT-030 · R6 · C1) — a presentational, server-renderable table
 * of `UploadedFileView`s (name, size, status, uploaded-at). It renders the **view model only**, so
 * `storageKey`/`parseError` never enter the client. Newest-first ordering comes from the service
 * (the RSC passes rows through unchanged). An empty list renders the empty state instead of a bare
 * table. Isomorphic (`useTranslations`/`useFormatter`), so it renders in the RSC page.
 *
 * The per-file delete action is added in C2 (a client button in an extra cell); C1 is read-only.
 */
export function UploadedFileList({ files }: { files: UploadedFileView[] }) {
  const t = useTranslations("uploads")
  const format = useFormatter()
  const locale = useLocale()

  if (files.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-8 text-center">
        <p className="text-sm font-medium">{t("list.empty.title")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t("list.empty.description")}</p>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("list.columns.name")}</TableHead>
            <TableHead>{t("list.columns.size")}</TableHead>
            <TableHead>{t("list.columns.status")}</TableHead>
            <TableHead>{t("list.columns.uploaded")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {files.map((file) => (
            <TableRow key={file.id}>
              <TableCell className="font-medium break-all">{file.name}</TableCell>
              <TableCell className="text-muted-foreground">
                {formatBytes(file.sizeBytes, locale)}
              </TableCell>
              <TableCell>
                <FileStatusBadge status={file.status} />
              </TableCell>
              <TableCell className="text-muted-foreground">
                {format.dateTime(new Date(file.createdAt), { dateStyle: "medium" })}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
