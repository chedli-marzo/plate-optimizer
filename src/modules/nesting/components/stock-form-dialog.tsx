"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import type { SheetStockFields } from "@/modules/nesting/validators/sheet-stock-validators"

import type { SheetStockView } from "../services/sheet-stock.service"
import { StockFieldsForm } from "./stock-fields-form"

/**
 * Add or edit a stock format (FT-160 · R2) — a `Dialog` wrapping the shared {@link StockFieldsForm}. One
 * component serves both flows: no `stock` prop ⇒ **add** (blank form, `create` action); a `stock` prop ⇒
 * **edit** (preloaded, `update` action). The mutation runs through the injected Server Action prop, so
 * this module component never imports the app layer / `@/server/di`. On success: toast + close, and the
 * table refreshes via the action's `revalidatePath`; on error the toast shows and the dialog stays open.
 */
export type CreateStockResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string }
export type UpdateStockResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string }

export type CreateStockAction = (input: SheetStockFields) => Promise<CreateStockResult>
export type UpdateStockAction = (
  input: { id: string } & SheetStockFields,
) => Promise<UpdateStockResult>

const blank = {
  label: "",
  width: "",
  height: "",
  thickness: "",
  material: "",
  pricePerSheet: "",
  isActive: true,
}

export function StockFormDialog(
  props:
    | { mode: "create"; action: CreateStockAction }
    | { mode: "edit"; stock: SheetStockView; action: UpdateStockAction },
) {
  const t = useTranslations("stock")
  const [open, setOpen] = useState(false)
  const isEdit = props.mode === "edit"

  const onSubmit = async (fields: SheetStockFields) => {
    const result = isEdit
      ? await props.action({ id: props.stock.id, ...fields })
      : await props.action(fields)
    if (!result.ok) {
      toast.error(t(result.error))
      return
    }
    toast.success(t(isEdit ? "form.editSuccess" : "form.createSuccess"))
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={isEdit ? "outline" : "default"} size="sm">
          {t(isEdit ? "edit" : "add")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(isEdit ? "form.editTitle" : "form.createTitle")}</DialogTitle>
          <DialogDescription>{t("form.description")}</DialogDescription>
        </DialogHeader>
        <StockFieldsForm
          defaultValues={
            isEdit
              ? {
                  label: props.stock.label,
                  width: props.stock.width,
                  height: props.stock.height,
                  thickness: props.stock.thickness,
                  material: props.stock.material,
                  pricePerSheet: props.stock.pricePerSheet ?? "",
                  isActive: props.stock.isActive,
                }
              : blank
          }
          onSubmit={onSubmit}
          submitLabel={t(isEdit ? "form.saveEdit" : "form.saveCreate")}
        />
      </DialogContent>
    </Dialog>
  )
}
