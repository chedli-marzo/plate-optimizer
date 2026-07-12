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
import type { ConfirmPartFields } from "@/modules/parts/validators"

import type { ConfirmedPartView } from "../repositories/confirmed-part.repository"
import { PartFieldsForm } from "./part-fields-form"

/**
 * Edit a confirmed part's manufacturing fields (FT-040 · R6 · §5) — a `Dialog` wrapping the **same**
 * {@link PartFieldsForm} as the confirm flow, preloaded from the row. Geometry is **never** editable
 * (only quantity/thickness/material/rotation — the parent invariant); it isn't a field here.
 *
 * The mutation runs through the `action` **prop** (`updateConfirmedPartAction`; result type declared
 * locally). On success: toast + close, and the row updates via the action's `revalidatePath`. On error:
 * `toast.error(t(result.error))` and the dialog stays open.
 */
export type UpdateResult = { readonly ok: true } | { readonly ok: false; readonly error: string }

export type UpdateAction = (
  input: { projectId: string; id: string } & ConfirmPartFields,
) => Promise<UpdateResult>

export function EditConfirmedPartDialog({
  part,
  action,
}: {
  part: ConfirmedPartView
  action: UpdateAction
}) {
  const t = useTranslations("parts")
  const [open, setOpen] = useState(false)

  const onSubmit = async (fields: ConfirmPartFields) => {
    const result = await action({ projectId: part.projectId, id: part.id, ...fields })
    if (!result.ok) {
      toast.error(t(result.error))
      return
    }
    toast.success(t("edit.success"))
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {t("confirmed.edit")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("edit.title")}</DialogTitle>
          <DialogDescription>{t("edit.description")}</DialogDescription>
        </DialogHeader>
        <PartFieldsForm
          defaultValues={{
            quantity: part.quantity,
            thickness: part.thickness,
            material: part.material,
            rotation: part.rotation,
          }}
          onSubmit={onSubmit}
          submitLabel={t("edit.submit")}
        />
      </DialogContent>
    </Dialog>
  )
}
