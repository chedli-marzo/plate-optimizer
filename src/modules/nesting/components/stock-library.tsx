import { useTranslations } from "next-intl"

import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

import type { SheetStockView } from "../services/sheet-stock.service"
import { DeleteStockButton, type DeleteStockAction } from "./delete-stock-button"
import {
  StockFormDialog,
  type CreateStockAction,
  type UpdateStockAction,
} from "./stock-form-dialog"

/**
 * The user's stock-format library (FT-160 · R2) — an isomorphic, server-renderable table of
 * `SheetStockView`s with an add dialog and per-row edit/delete. Mirrors `ConfirmedPartsTable`: the list is
 * server-rendered (ordering comes from the service), and the add/edit/delete leaves are the client
 * islands, taking the R2 Server Actions as props. An empty list renders the honest first-run state.
 */
export function StockLibrary({
  stock,
  createAction,
  updateAction,
  deleteAction,
}: {
  stock: SheetStockView[]
  createAction: CreateStockAction
  updateAction: UpdateStockAction
  deleteAction: DeleteStockAction
}) {
  const t = useTranslations("stock")

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <StockFormDialog mode="create" action={createAction} />
      </div>

      {stock.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center">
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.label")}</TableHead>
                <TableHead>{t("columns.size")}</TableHead>
                <TableHead>{t("columns.thickness")}</TableHead>
                <TableHead>{t("columns.material")}</TableHead>
                <TableHead>{t("columns.price")}</TableHead>
                <TableHead>{t("columns.status")}</TableHead>
                <TableHead className="w-0">
                  <span className="sr-only">{t("columns.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stock.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">{row.label}</TableCell>
                  <TableCell className="tabular-nums whitespace-nowrap">
                    {row.width} × {row.height}
                  </TableCell>
                  <TableCell className="tabular-nums">{row.thickness}</TableCell>
                  <TableCell className="break-all">{row.material}</TableCell>
                  <TableCell className="tabular-nums">{row.pricePerSheet ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={row.isActive ? "default" : "secondary"}>
                      {t(row.isActive ? "status.active" : "status.inactive")}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <StockFormDialog mode="edit" stock={row} action={updateAction} />
                      <DeleteStockButton id={row.id} action={deleteAction} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
