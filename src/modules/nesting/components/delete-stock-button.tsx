"use client"

import { useState, useTransition } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"

/**
 * Per-row delete for a stock format (FT-160 · R2) — a destructive `Button` opening a confirm
 * `AlertDialog`, mirroring `DeleteConfirmedPartButton`. The mutation runs through the injected `action`
 * prop; on success the dialog closes and the table refreshes via the action's `revalidatePath`, an error
 * is a toast and leaves the row in place.
 */
export type DeleteStockResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string }
export type DeleteStockAction = (input: { id: string }) => Promise<DeleteStockResult>

export function DeleteStockButton({ id, action }: { id: string; action: DeleteStockAction }) {
  const t = useTranslations("stock")
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  const onConfirm = () => {
    startTransition(async () => {
      const result = await action({ id })
      if (!result.ok) {
        toast.error(t(result.error))
        return
      }
      setOpen(false)
    })
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        {t("delete")}
      </Button>

      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !pending) setOpen(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteConfirm.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteConfirm.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t("deleteConfirm.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault()
                onConfirm()
              }}
            >
              {t("deleteConfirm.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
