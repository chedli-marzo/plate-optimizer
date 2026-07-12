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
 * Per-row delete for a confirmed part (FT-040 · R6 · §5) — a direct clone of `DeleteFileButton`: a
 * destructive `Button` opening a confirm `AlertDialog`. The mutation runs through the `action` **prop**
 * (`deleteConfirmedPartAction`; result type declared locally). On success the dialog closes and the
 * table refreshes via the action's `revalidatePath`; an error is a toast and leaves the row in place.
 */
export type DeleteResult = { readonly ok: true } | { readonly ok: false; readonly error: string }

export type DeleteAction = (input: { projectId: string; id: string }) => Promise<DeleteResult>

export function DeleteConfirmedPartButton({
  projectId,
  id,
  action,
}: {
  projectId: string
  id: string
  action: DeleteAction
}) {
  const t = useTranslations("parts")
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  const onConfirm = () => {
    startTransition(async () => {
      const result = await action({ projectId, id })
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
        {t("confirmed.delete")}
      </Button>

      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !pending) setOpen(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirmed.deleteConfirm.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("confirmed.deleteConfirm.description")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>
              {t("confirmed.deleteConfirm.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault()
                onConfirm()
              }}
            >
              {t("confirmed.deleteConfirm.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
