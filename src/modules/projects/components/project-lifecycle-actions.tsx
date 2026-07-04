"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"

/**
 * Project lifecycle menu (FT-020 · R6): an "Actions" dropdown whose Archive/Restore/Delete
 * items each open a confirm `AlertDialog`. Availability is decided **server-side** from the
 * domain guards and passed as one `available` object — the UI never re-derives policy, and
 * new actions (Duplicate, Export, …) slot into the same shape. Each mutation runs through the
 * matching R4 action (props, so the module stays app-decoupled).
 *
 * On success: the dialog closes. Archive/Restore rely on the R4 action revalidating this
 * project's detail segment (the page re-renders in place, updating status + `available`).
 * Delete is terminal → `router.push` to the list (the project is gone from every view). A
 * rejected action is a toast and does not navigate — its `revalidatePath` never ran, so the
 * page is never refreshed into a `notFound()`.
 */
type ActionResult = { readonly ok: true } | { readonly ok: false; readonly error: string }
type LifecycleAction = (input: { id: string }) => Promise<ActionResult>

export interface AvailableActions {
  readonly archive: boolean
  readonly restore: boolean
  readonly delete: boolean
}

type Kind = "archive" | "restore" | "delete"

export function ProjectLifecycleActions({
  id,
  available,
  archiveAction,
  restoreAction,
  deleteAction,
}: {
  id: string
  available: AvailableActions
  archiveAction: LifecycleAction
  restoreAction: LifecycleAction
  deleteAction: LifecycleAction
}) {
  const t = useTranslations("projects")
  const router = useRouter()
  const [confirm, setConfirm] = useState<Kind | null>(null)
  const [pending, startTransition] = useTransition()

  const actions: Record<Kind, LifecycleAction> = {
    archive: archiveAction,
    restore: restoreAction,
    delete: deleteAction,
  }

  const onConfirm = () => {
    if (!confirm) return
    const kind = confirm
    startTransition(async () => {
      const result = await actions[kind]({ id })
      if (!result.ok) {
        toast.error(t(result.error))
        return
      }
      setConfirm(null)
      // Delete is terminal — leave for the list. Archive/Restore refresh in place (R4
      // revalidated the detail segment), so no navigation.
      if (kind === "delete") router.push(PROJECT_ROUTES.list)
    })
  }

  if (!available.archive && !available.restore && !available.delete) return null

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm">
            {t("overview.actions.trigger")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {available.archive && (
            <DropdownMenuItem onSelect={() => setConfirm("archive")}>
              {t("overview.actions.archive")}
            </DropdownMenuItem>
          )}
          {available.restore && (
            <DropdownMenuItem onSelect={() => setConfirm("restore")}>
              {t("overview.actions.restore")}
            </DropdownMenuItem>
          )}
          {available.delete && (
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirm("delete")}>
              {t("overview.actions.delete")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirm(null)
        }}
      >
        <AlertDialogContent>
          {confirm && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{t(`overview.confirm.${confirm}.title`)}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t(`overview.confirm.${confirm}.description`)}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={pending}>
                  {t("overview.confirm.cancel")}
                </AlertDialogCancel>
                <AlertDialogAction
                  variant={confirm === "delete" ? "destructive" : "default"}
                  disabled={pending}
                  onClick={(event) => {
                    event.preventDefault()
                    onConfirm()
                  }}
                >
                  {t(`overview.confirm.${confirm}.confirm`)}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
