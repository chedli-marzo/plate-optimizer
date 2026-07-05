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
 * Per-file delete (FT-030 · R6 · C2) — a destructive `Button` opening a confirm `AlertDialog`,
 * mirroring `ProjectLifecycleActions`. The mutation runs through the `deleteUploadedFileAction`
 * passed as a **prop** (the component stays app-decoupled — the result type is declared locally,
 * not imported from the app layer). On success the dialog closes and the RSC file list refreshes
 * via the action's `revalidatePath`; an error is a toast and leaves the row in place. `fileName`
 * is shown in the confirm copy so the user knows exactly what they're removing.
 */
type DeleteResult = { readonly ok: true } | { readonly ok: false; readonly error: string }
type DeleteAction = (projectId: string, fileId: string) => Promise<DeleteResult>

export function DeleteFileButton({
  projectId,
  fileId,
  fileName,
  action,
}: {
  projectId: string
  fileId: string
  fileName: string
  action: DeleteAction
}) {
  const t = useTranslations("uploads")
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  const onConfirm = () => {
    startTransition(async () => {
      const result = await action(projectId, fileId)
      if (!result.ok) {
        toast.error(t(result.error))
        return
      }
      setOpen(false)
    })
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        aria-label={t("delete.trigger", { name: fileName })}
      >
        {t("delete.label")}
      </Button>

      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !pending) setOpen(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("delete.confirm.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("delete.confirm.description", { name: fileName })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t("delete.confirm.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault()
                onConfirm()
              }}
            >
              {t("delete.confirm.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
