import { useTranslations } from "next-intl"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

import type { ConfirmedPartView } from "../repositories/confirmed-part.repository"
import { DeleteConfirmedPartButton, type DeleteAction } from "./delete-confirmed-part-button"
import { EditConfirmedPartDialog, type UpdateAction } from "./edit-confirmed-part-dialog"
import { PartPreview } from "./part-preview"

/**
 * The project's confirmed-parts table (FT-040 · R6 · §5) — an **isomorphic**, server-renderable table
 * of `ConfirmedPartView`s (preview thumb, quantity, thickness, material, rotation) plus per-row edit +
 * delete. Mirrors `UploadedFileList`. Newest-first ordering comes from the service (R4 `listByProject`,
 * `createdAt` DESC); rows pass through unchanged. An empty list renders the honest pre-confirm state.
 * The edit/delete leaves are the client islands, taking the R5 actions as props.
 */
const round = (n: number): number => Math.round(n * 10) / 10

export function ConfirmedPartsTable({
  parts,
  projectId,
  updateAction,
  deleteAction,
}: {
  parts: ConfirmedPartView[]
  projectId: string
  updateAction: UpdateAction
  deleteAction: DeleteAction
}) {
  const t = useTranslations("parts")

  if (parts.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-8 text-center">
        <p className="text-sm text-muted-foreground">{t("confirmed.empty")}</p>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-16">
              <span className="sr-only">{t("confirmed.columns.preview")}</span>
            </TableHead>
            <TableHead>{t("confirmed.columns.quantity")}</TableHead>
            <TableHead>{t("confirmed.columns.thickness")}</TableHead>
            <TableHead>{t("confirmed.columns.material")}</TableHead>
            <TableHead>{t("confirmed.columns.rotation")}</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">{t("confirmed.columns.actions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {parts.map((part) => {
            const w = round(part.boundingBox.maxX - part.boundingBox.minX)
            const h = round(part.boundingBox.maxY - part.boundingBox.minY)
            return (
              <TableRow key={part.id}>
                <TableCell>
                  <div className="flex size-12 items-center justify-center rounded-md border bg-muted/30 p-1">
                    <PartPreview
                      polygon={part.polygon}
                      boundingBox={part.boundingBox}
                      label={t("detected.dimensions", { w, h })}
                      className="size-full"
                    />
                  </div>
                </TableCell>
                <TableCell className="tabular-nums">{part.quantity}</TableCell>
                <TableCell className="tabular-nums">{part.thickness}</TableCell>
                <TableCell className="break-all">{part.material}</TableCell>
                <TableCell className="tabular-nums">{part.rotation}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <EditConfirmedPartDialog part={part} action={updateAction} />
                    <DeleteConfirmedPartButton
                      projectId={projectId}
                      id={part.id}
                      action={deleteAction}
                    />
                  </div>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
