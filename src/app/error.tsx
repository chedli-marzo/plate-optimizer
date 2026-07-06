"use client"

import { useEffect } from "react"
import { useTranslations } from "next-intl"

import { Button } from "@/components/ui/button"
import { logger } from "@/lib/logger"

/**
 * Root error boundary (FT-000 · R6).
 *
 * Catches errors in the page tree below the root layout. Localized + themed. The
 * caught error is logged (never shown to the user — no message/stack in the UI).
 * No `metadata` export (unsupported on error boundaries).
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const t = useTranslations("error")

  useEffect(() => {
    logger.error(error)
  }, [error])

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-6 text-center">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground max-w-md text-sm">{t("description")}</p>
      </div>
      <Button onClick={reset}>{t("tryAgain")}</Button>
    </main>
  )
}
