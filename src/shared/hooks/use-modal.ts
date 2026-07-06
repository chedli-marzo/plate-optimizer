"use client"

import { useContext } from "react"

import { ModalContext, type ModalContextValue } from "@/components/providers/modal-provider"

/**
 * Access the global modal host. Use `showConfirm` / `showDialog` instead of mounting
 * dialogs locally. Must be called under `<ModalProvider>` (wired in the root layout).
 */
export function useModal(): ModalContextValue {
  const context = useContext(ModalContext)
  if (context === null) {
    throw new Error("useModal must be used within <ModalProvider>")
  }
  return context
}
