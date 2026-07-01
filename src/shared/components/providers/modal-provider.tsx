"use client"

import { useTranslations } from "next-intl"
import { createContext, type ReactNode, useCallback, useMemo, useRef, useState } from "react"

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
import { buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

export type ConfirmOptions = {
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
}

export type DialogOptions = {
  title: string
  description?: string
  content?: ReactNode
}

export type ModalContextValue = {
  /** Open a confirm dialog; resolves `true` on confirm, `false` on cancel/dismiss. */
  showConfirm: (options: ConfirmOptions) => Promise<boolean>
  /** Open a generic dialog with arbitrary content. */
  showDialog: (options: DialogOptions) => void
  closeDialog: () => void
}

export const ModalContext = createContext<ModalContextValue | null>(null)

export function ModalProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("common")
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null)
  const [dialog, setDialog] = useState<DialogOptions | null>(null)
  const resolver = useRef<((value: boolean) => void) | null>(null)

  const resolveConfirm = useCallback((result: boolean) => {
    resolver.current?.(result)
    resolver.current = null
    setConfirm(null)
  }, [])

  const showConfirm = useCallback((options: ConfirmOptions) => {
    setConfirm(options)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  const showDialog = useCallback((options: DialogOptions) => setDialog(options), [])
  const closeDialog = useCallback(() => setDialog(null), [])

  const value = useMemo(
    () => ({ showConfirm, showDialog, closeDialog }),
    [showConfirm, showDialog, closeDialog],
  )

  return (
    <ModalContext.Provider value={value}>
      {children}

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) resolveConfirm(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            {confirm?.description ? (
              <AlertDialogDescription>{confirm.description}</AlertDialogDescription>
            ) : null}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => resolveConfirm(false)}>
              {confirm?.cancelLabel ?? t("cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className={cn(confirm?.destructive && buttonVariants({ variant: "destructive" }))}
              onClick={() => resolveConfirm(true)}
            >
              {confirm?.confirmLabel ?? t("confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) closeDialog()
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog?.title}</DialogTitle>
            {dialog?.description ? (
              <DialogDescription>{dialog.description}</DialogDescription>
            ) : null}
          </DialogHeader>
          {dialog?.content}
        </DialogContent>
      </Dialog>
    </ModalContext.Provider>
  )
}
