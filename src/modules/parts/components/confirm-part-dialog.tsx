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

import { PartFieldsForm } from "./part-fields-form"

/**
 * Confirm a detected part into a `ConfirmedPart` (FT-040 · R6 · §4) — a `Dialog` wrapping the shared
 * {@link PartFieldsForm}. The mutation runs through the `action` **prop** (the `confirmPartAction`
 * threaded from the page; result type declared **locally**, never imported — the app-decoupling rule).
 *
 * Defaults preload the domain defaults (`quantity: 1`, `rotation: 0`); thickness/material start empty
 * (user-supplied — no inference). On success: toast + close, and the new row appears via the action's
 * `revalidatePath`. On error: `toast.error(t(result.error))` and the dialog **stays open** so the user
 * can retry. Confirming the same part twice is allowed by design — no "already confirmed" state.
 */
export type ConfirmResult =
  { readonly ok: true; readonly id: string } | { readonly ok: false; readonly error: string }

export type ConfirmAction = (
  input: { projectId: string; detectedPartId: string } & ConfirmPartFields,
) => Promise<ConfirmResult>

export function ConfirmPartDialog({
  projectId,
  detectedPartId,
  action,
}: {
  projectId: string
  detectedPartId: string
  action: ConfirmAction
}) {
  const t = useTranslations("parts")
  const [open, setOpen] = useState(false)

  const onSubmit = async (fields: ConfirmPartFields) => {
    const result = await action({ projectId, detectedPartId, ...fields })
    if (!result.ok) {
      toast.error(t(result.error))
      return
    }
    toast.success(t("confirm.success"))
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">{t("detected.confirm")}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("confirm.title")}</DialogTitle>
          <DialogDescription>{t("confirm.description")}</DialogDescription>
        </DialogHeader>
        <PartFieldsForm
          defaultValues={{ quantity: 1, thickness: "", material: "", rotation: 0 }}
          onSubmit={onSubmit}
          submitLabel={t("confirm.submit")}
        />
      </DialogContent>
    </Dialog>
  )
}
