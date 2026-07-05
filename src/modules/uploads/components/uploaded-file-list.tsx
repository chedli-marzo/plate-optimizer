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
import { DeleteFileButton } from "./delete-file-button"
import { FileStatusBadge } from "./file-status-badge"

/**
 * The project's uploaded-file list (FT-030 · R6) — a presentational, server-renderable table of
 * `UploadedFileView`s (name, size, status, uploaded-at) plus a per-row delete (C2). It renders the
 * **view model only**, so `storageKey`/`parseError` never enter the client. Newest-first ordering
 * comes from the service (the RSC passes rows through unchanged). An empty list renders the empty
 * state instead of a bare table. Isomorphic (`useTranslations`/`useFormatter`), so it renders in the
 * RSC page; the delete button is the one client leaf, taking the R5 action as a prop.
 */
type DeleteResult = { readonly ok: true } | { readonly ok: false; readonly error: string }

export function UploadedFileList({
  files,
  projectId,
  deleteAction,
}: {
  files: UploadedFileView[]
  projectId: string
  deleteAction: (projectId: string, fileId: string) => Promise<DeleteResult>
}) {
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
            <TableHead className="w-0">
              <span className="sr-only">{t("list.columns.actions")}</span>
            </TableHead>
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
              <TableCell className="text-right">
                <DeleteFileButton
                  projectId={projectId}
                  fileId={file.id}
                  fileName={file.name}
                  action={deleteAction}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
